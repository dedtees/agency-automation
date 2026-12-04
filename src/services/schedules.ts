// Lead schedules: standing orders on the Leads page, such as "every other
// Monday, find 15 hair salons with no website in Somerville and Bridgewater,
// and build designs for the best ones."
//
// Each run searches Google (through the Places API, as a LeadSearch per town)
// until it has enough new leads, then, depending on `action`:
//   find  : leaves them in the review list for Eric
//   build : approves the best `count` (each becomes a client) and builds
//           their three designs, which wait for Eric's approval as usual
//   ready : also approves the designs, so each client is ready to contact:
//           an invite is drafted in the Outbox when there's an email, and
//           otherwise the Leads page lists them to call or text
// Nothing is ever sent from here. Marketing email always waits in the Outbox.
//
// Runs are jobs (RUN_LEAD_SCHEDULE) picked up by the every-minute cron, at
// `hour` o'clock Eastern time. Each run queues the next one.
import type { Db } from "../core/db";
import { LeadCriteriaSchema, type LeadCriteria } from "../intake/leadCriteria";
import { approveLead, runLeadSearch } from "./leads";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export const SCHEDULE_TZ = "America/New_York";
export const SCHEDULE_ACTIONS = ["find", "build", "ready"] as const;
export type ScheduleAction = (typeof SCHEDULE_ACTIONS)[number];
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MAX_PER_RUN = 50;

export type RunSummary = {
  /** New businesses Google returned on this run, across all towns. */
  added: number;
  /** Businesses approved and sent to design (build / ready). */
  approved: { leadId: string; clientId: string; name: string }[];
  /** Fewer leads available than asked for. */
  short: number;
  towns: { town: string; scanned: number; found: number; added: number; error?: string }[];
  errors: string[];
  manual?: boolean;
};

// ---- time ---------------------------------------------------------------------

function zoned(d: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SCHEDULE_TZ, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute") };
}

/** The moment it is `hour`:00 on that calendar day in Eastern time (handles daylight saving). */
export function easternTime(y: number, m: number, d: number, hour: number) {
  let t = Date.UTC(y, m - 1, d, hour);
  for (let i = 0; i < 2; i++) {
    const p = zoned(new Date(t));
    const shownAsUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
    t += Date.UTC(y, m - 1, d, hour) - shownAsUtc;
  }
  return new Date(t);
}

const addDays = (y: number, m: number, d: number, n: number) => {
  const u = new Date(Date.UTC(y, m - 1, d + n));
  return { y: u.getUTCFullYear(), m: u.getUTCMonth() + 1, d: u.getUTCDate(), wd: u.getUTCDay() };
};

/** The first run: the next `weekday` at `hour` Eastern, on or after `startDate` (YYYY-MM-DD) and after `now`. */
export function firstRunAt(s: { weekday: number; hour: number }, now = new Date(), startDate?: string) {
  const start = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)
    ? (([y, m, d]) => ({ y, m, d }))(startDate.split("-").map(Number))
    : zoned(now);
  for (let i = 0; i < 400; i++) {
    const day = addDays(start.y, start.m, start.d, i);
    if (day.wd !== s.weekday) continue;
    const at = easternTime(day.y, day.m, day.d, s.hour);
    if (at > now) return at;
  }
  throw new Error("Couldn't work out the first run date");
}

/** The run after `prev`, every `everyWeeks` weeks, skipping any that are already past (if the app was down). */
export function nextRunAfter(s: { hour: number; everyWeeks: number }, prev: Date, now = new Date()) {
  const p = zoned(prev);
  for (let k = 1; k < 1000; k++) {
    const day = addDays(p.y, p.m, p.d, 7 * s.everyWeeks * k);
    const at = easternTime(day.y, day.m, day.d, s.hour);
    if (at > now) return at;
  }
  throw new Error("Couldn't work out the next run date");
}

/** "Every other Monday at 9 AM" */
export function describeSchedule(s: { weekday: number; hour: number; everyWeeks: number }) {
  const every = s.everyWeeks === 1 ? "Every" : s.everyWeeks === 2 ? "Every other" : `Every ${s.everyWeeks} weeks on`;
  const h = s.hour % 12 || 12;
  return `${every} ${WEEKDAYS[s.weekday]} at ${h} ${s.hour < 12 ? "AM" : "PM"}`;
}

// ---- create / pause / delete ---------------------------------------------------

export type ScheduleInput = {
  industry: string; towns: string | string[]; count?: number; weekday: number; hour?: number;
  everyWeeks?: number; action?: string; startDate?: string; criteria?: LeadCriteria;
};

export async function createSchedule(db: Db, input: ScheduleInput, now = new Date()) {
  const industry = input.industry.trim();
  const towns = (Array.isArray(input.towns) ? input.towns : input.towns.split(/[\n;]+/)).map((t) => t.trim()).filter(Boolean);
  if (!industry) throw new Error("Enter a type of business");
  if (!towns.length) throw new Error("Enter at least one town");
  const count = Math.round(Number(input.count ?? 15));
  if (!(count >= 1 && count <= MAX_PER_RUN)) throw new Error(`Choose between 1 and ${MAX_PER_RUN} businesses per run`);
  const weekday = Number(input.weekday), hour = Number(input.hour ?? 9), everyWeeks = Number(input.everyWeeks ?? 1);
  if (!(weekday >= 0 && weekday <= 6)) throw new Error("Choose a day of the week");
  if (!(hour >= 0 && hour <= 23)) throw new Error("Choose a time of day");
  if (![1, 2, 3, 4].includes(everyWeeks)) throw new Error("Choose how often it runs");
  const action = (SCHEDULE_ACTIONS as readonly string[]).includes(input.action ?? "") ? (input.action as ScheduleAction) : "build";
  const nextRunAt = firstRunAt({ weekday, hour }, now, input.startDate);
  const criteria = LeadCriteriaSchema.parse(input.criteria ?? {});
  const s = await db.leadSchedule.create({ data: { industry, towns, count, weekday, hour, everyWeeks, action, nextRunAt, criteria } });
  await queueRun(db, s.id, nextRunAt);
  return s;
}

async function queueRun(db: Db, scheduleId: string, at: Date) {
  await db.job.create({ data: { type: "RUN_LEAD_SCHEDULE", payload: { scheduleId, at: at.toISOString() }, runAt: at, maxAttempts: 1 } });
}

async function dropQueuedRuns(db: Db, scheduleId: string) {
  const jobs = await db.job.findMany({ where: { type: "RUN_LEAD_SCHEDULE", status: "QUEUED" } });
  for (const j of jobs) if ((j.payload as any)?.scheduleId === scheduleId) await db.job.delete({ where: { id: j.id } });
}

export async function pauseSchedule(db: Db, id: string) {
  await db.leadSchedule.update({ where: { id }, data: { active: false, nextRunAt: null } });
  await dropQueuedRuns(db, id);
}

export async function resumeSchedule(db: Db, id: string, now = new Date()) {
  const s = await db.leadSchedule.findUniqueOrThrow({ where: { id } });
  if (s.active && s.nextRunAt) return s;
  const nextRunAt = firstRunAt(s, now);
  await dropQueuedRuns(db, id);
  const updated = await db.leadSchedule.update({ where: { id }, data: { active: true, nextRunAt } });
  await queueRun(db, id, nextRunAt);
  return updated;
}

export async function deleteSchedule(db: Db, id: string) {
  await dropQueuedRuns(db, id);
  await db.leadSchedule.delete({ where: { id } }); // its searches and leads stay, unlinked
}

// ---- running ----------------------------------------------------------------------

/** The job: runs the schedule if this is still its next run, then queues the one after. */
export async function runScheduledJob(db: Db, payload: { scheduleId: string; at: string }, opts: { key?: string; fetch?: FetchLike; now?: Date } = {}) {
  const s = await db.leadSchedule.findUnique({ where: { id: payload.scheduleId } });
  // Paused, deleted, or replaced by a newer run time: nothing to do.
  if (!s || !s.active || !s.nextRunAt || s.nextRunAt.toISOString() !== payload.at) return null;
  const now = opts.now ?? new Date();
  const nextRunAt = nextRunAfter(s, s.nextRunAt, now);
  // Book the next run first, so a failure below never stops the schedule.
  await db.leadSchedule.update({ where: { id: s.id }, data: { nextRunAt } });
  await queueRun(db, s.id, nextRunAt);
  return runSchedule(db, s.id, opts);
}

/** One run of a schedule, now (also the "Run now" button). Never throws: problems are saved on the schedule. */
export async function runSchedule(db: Db, id: string, opts: { key?: string; fetch?: FetchLike; now?: Date; manual?: boolean } = {}): Promise<RunSummary> {
  const s = await db.leadSchedule.findUniqueOrThrow({ where: { id } });
  const now = opts.now ?? new Date();
  const sum: RunSummary = { added: 0, approved: [], short: 0, towns: [], errors: [], manual: opts.manual || undefined };
  const waiting = () => db.lead.count({ where: { status: "NEW", search: { scheduleId: s.id } } });

  for (const town of s.towns) {
    let search = await db.leadSearch.findFirst({ where: { scheduleId: s.id, town } });
    const criteria = (s.criteria ?? {}) as any;
    if (!search || search.industry !== s.industry) search = await db.leadSearch.create({ data: { industry: s.industry, town, scheduleId: s.id, criteria } });
    else if (JSON.stringify(search.criteria) !== JSON.stringify(criteria)) search = await db.leadSearch.update({ where: { id: search.id }, data: { criteria } });
    try {
      const r = await runLeadSearch(db, search.id, opts);
      const after = await db.leadSearch.findUniqueOrThrow({ where: { id: search.id } });
      sum.towns.push({ town, ...r, ...(after.lastError ? { error: after.lastError } : {}) });
      sum.added += r.added;
      if (after.lastError) sum.errors.push(after.lastError);
    } catch (e: any) {
      const msg = String(e?.message ?? e).slice(0, 300);
      sum.towns.push({ town, scanned: 0, found: 0, added: 0, error: msg });
      sum.errors.push(`${town}: ${msg}`);
    }
    // A missing API key fails every town the same way; stop there.
    if (sum.errors.some((e) => /GOOGLE_PLACES_API_KEY/.test(e))) break;
    if ((s.action === "find" ? sum.added : await waiting()) >= s.count) break;
  }

  if (s.action !== "find") {
    const best = await db.lead.findMany({
      where: { status: "NEW", search: { scheduleId: s.id } },
      orderBy: [{ score: "desc" }, { createdAt: "asc" }], take: s.count,
    });
    for (const lead of best) {
      try {
        const client = await approveLead(db, lead.id, { actor: "schedule", approveDesigns: s.action === "ready" });
        sum.approved.push({ leadId: lead.id, clientId: client.id, name: lead.businessName });
      } catch (e: any) {
        sum.errors.push(`${lead.businessName}: ${String(e?.message ?? e).slice(0, 200)}`);
      }
    }
    sum.short = Math.max(0, s.count - sum.approved.length);
  } else {
    sum.short = Math.max(0, s.count - sum.added);
  }

  await db.leadSchedule.update({
    where: { id: s.id },
    data: { lastRunAt: now, lastResult: sum as any, lastError: sum.errors.length ? sum.errors.slice(0, 3).join(" · ").slice(0, 500) : null },
  });
  return sum;
}

/** One line on what the last run did, for the Leads page. */
export function describeRun(s: { action: string; count: number; lastResult: unknown }) {
  const r = s.lastResult as RunSummary | null;
  if (!r) return null;
  const did = s.action === "find"
    ? `${r.added} new business${r.added === 1 ? "" : "es"} added to your review list`
    : `${r.approved.length} business${r.approved.length === 1 ? "" : "es"} approved, designs ${s.action === "ready" ? "built and approved" : "building for your review"}`;
  const short = r.short ? `. Only found ${s.count - r.short} of ${s.count}: add more towns to find more` : "";
  return did + short;
}
