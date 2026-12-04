// Pure helpers for the admin dashboard: the progress track, whose move it is,
// the plain-English activity feed and small trend lines. No database access here.
import type { PipelineStage } from "@/core/types";

/** The stages a client moves through, in order, for the progress track. */
export const TRACK: PipelineStage[] = [
  "NEW", "CONCEPTS_QUEUED", "CONCEPTS_IN_REVIEW", "READY_TO_INVITE", "INVITED",
  "REVIEWING", "FAVORITE_SELECTED", "CHECKOUT_STARTED", "PAID", "FULFILLING", "DELIVERED",
];

/** How far along a client is: the index of their stage on the track, or -1 when on hold or lost. */
export const trackIndex = (stage: string) => TRACK.indexOf(stage as PipelineStage);

export type Mover = "you" | "client" | "auto" | "done" | "off";

/** Whose move it is, and the short next step shown in the client list. */
const MOVES: Record<PipelineStage, { who: Mover; short: string }> = {
  NEW: { who: "you", short: "generate designs" },
  CONCEPTS_QUEUED: { who: "auto", short: "building designs" },
  CONCEPTS_IN_REVIEW: { who: "you", short: "approve designs" },
  READY_TO_INVITE: { who: "you", short: "send the invite" },
  INVITED: { who: "client", short: "open their link" },
  REVIEWING: { who: "client", short: "reviewing designs" },
  FAVORITE_SELECTED: { who: "client", short: "picked a favorite; a call often closes it" },
  CHECKOUT_STARTED: { who: "client", short: "finish checkout; worth a nudge" },
  PAID: { who: "auto", short: "starting delivery" },
  FULFILLING: { who: "auto", short: "delivering" },
  DELIVERED: { who: "done", short: "delivered" },
  ON_HOLD: { who: "off", short: "on hold" },
  LOST: { who: "off", short: "lost" },
};
export const move = (stage: string) => MOVES[stage as PipelineStage] ?? { who: "off" as Mover, short: stage.toLowerCase() };
export const MOVER_LABEL: Record<Mover, string> = { you: "You", client: "Them", auto: "PAWA", done: "Done", off: "Paused" };

export type Tone = "you" | "client" | "money" | "warn" | "plain";
export type Activity = { at: Date; clientId: string; clientName: string; text: string; quote?: string; tone: Tone };

/** Event types that are noise on the dashboard (they're still in each client's history). */
const QUIET = new Set(["JOB_QUEUED", "CASE_STUDY_RESET", "PROFILE_UPDATED", "WEBSITE_SET", "EMAIL_SUPPRESSED", "INVITE_SKIPPED_UNSUBSCRIBED"]);

const EVENTS: Record<string, [string, Tone]> = {
  IMPORTED: ["was added", "plain"],
  LEAD_APPROVED: ["was added from Leads", "plain"],
  REQUEST_CONCEPTS: ["designs requested", "plain"],
  CONCEPTS_GENERATED: ["designs finished building, ready for you to approve", "you"],
  CONCEPTS_APPROVED: ["designs approved", "plain"],
  INVITE_SENT: ["invited", "plain"],
  INVITE_NEEDS_EMAIL: ["needs an email address before the invite can go out", "you"],
  PORTAL_LINK_SHARED: ["link made to text them", "plain"],
  PORTAL_LINK_EXTENDED: ["link given more days", "plain"],
  PORTAL_LINKS_REVOKED: ["links turned off", "plain"],
  PORTAL_FIRST_VIEW: ["opened their link for the first time", "client"],
  PORTAL_ACTIVITY: ["started reviewing the designs", "client"],
  FAVORITE_CHOSEN: ["picked a favorite design", "client"],
  CHECKOUT_CREATED: ["started checkout", "client"],
  PAYMENT_CONFIRMED: ["paid", "money"],
  FULFILLMENT_STARTED: ["delivery started", "money"],
  FULFILLMENT_COMPLETE: ["delivered", "money"],
  ORDER_FULFILLED: ["order fulfilled", "money"],
  CUSTOM_BUILD_STARTED: ["custom build started", "money"],
  TWEAKS_STARTED: ["paid for the theme with minor tweaks: make their changes, then send it", "you"],
  QUOTE_REQUESTED: ["asked for a quote on major changes", "you"],
  EMAIL_SENT: ["email sent", "plain"],
  FOLLOW_UP_DRAFTED: ["follow-up drafted and waiting in the Outbox", "you"],
  UNSUBSCRIBED: ["unsubscribed from emails", "warn"],
  HOLD: ["put on hold", "plain"],
  MARK_LOST: ["marked lost", "plain"],
  REOPEN: ["reopened", "plain"],
  SITE_AUDITED: ["current site audited", "plain"],
  SITE_RESEARCHED: ["current site read", "plain"],
  RESEARCH_FAILED: ["couldn't read their current site", "warn"],
  RESEARCH_BLOCKED: ["current site blocked our reader", "warn"],
  SITE_AUDIT_FAILED: ["couldn't audit their current site", "warn"],
  ARCHIVE_EMPTY: ["no saved copy of their site in the Internet Archive", "warn"],
  GOOGLE_PLACES_FAILED: ["Google lookup failed", "warn"],
};

type EventRow = { type: string; createdAt: Date; clientId: string; client: { businessName: string }; data?: unknown };
type FeedbackRow = {
  updatedAt: Date; clientId: string; verdict: string | null; comment: string | null; targetLabel: string | null; rating: number | null;
  client: { businessName: string }; concept: { name: string }; section: { title: string } | null;
};

export function eventActivity(e: EventRow): Activity | null {
  if (QUIET.has(e.type)) return null;
  const [text, tone] = EVENTS[e.type] ?? [e.type.replaceAll("_", " ").toLowerCase(), "plain" as Tone];
  const note = (e.data as { note?: unknown } | null | undefined)?.note;
  const quote = typeof note === "string" && note.trim() ? (note.trim().length > 90 ? `${note.trim().slice(0, 88)}…` : note.trim()) : undefined;
  return { at: e.createdAt, clientId: e.clientId, clientName: e.client.businessName, text, quote, tone };
}

export function feedbackActivity(f: FeedbackRow): Activity {
  const where = f.targetLabel ?? f.section?.title ?? "the design overall";
  const on = `${where} on ${f.concept.name}`;
  const text = f.verdict === "APPROVED" ? `approved ${on}`
    : f.verdict === "CHANGES" ? `asked for changes to ${on}`
    : f.comment ? `left a note on ${on}`
    : `rated ${on}${f.rating ? ` ${f.rating}/5` : ""}`;
  const quote = f.comment?.trim() ? (f.comment.trim().length > 90 ? `${f.comment.trim().slice(0, 88)}…` : f.comment.trim()) : undefined;
  return { at: f.updatedAt, clientId: f.clientId, clientName: f.client.businessName, text, quote, tone: "client" };
}

/** Newest first, with repeats of the same thing for the same client collapsed into the latest one,
 * and at most `perClient` lines for one client so a busy client doesn't push everyone else out. */
export function mergeActivity(items: (Activity | null)[], limit = 10, perClient = 3): Activity[] {
  const sorted = items.filter((a): a is Activity => !!a).sort((a, b) => +b.at - +a.at);
  const out: Activity[] = [];
  for (const a of sorted) {
    if (out.some((o) => o.clientId === a.clientId && o.text === a.text && !a.quote)) continue;
    if (out.filter((o) => o.clientId === a.clientId).length >= perClient) continue;
    out.push(a);
    if (out.length === limit) break;
  }
  return out;
}

export const TZ = "America/New_York";

export function greeting(now: Date) {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: TZ }).format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** "9:42 am" today, "Yesterday", else "Dec 2", in the agency's time zone. */
export function feedTime(d: Date, now: Date) {
  const day = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(x);
  if (day(d) === day(now)) return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ }).format(d).toLowerCase();
  if (day(d) === day(new Date(+now - 864e5))) return "Yesterday";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: TZ }).format(d);
}

/** Running total of payments over the last `days` days, one point per day, for a sparkline. */
export function dailyTotals(payments: { at: Date; cents: number }[], now: Date, days = 30) {
  const start = +now - days * 864e5;
  const pts = Array.from({ length: days + 1 }, () => 0);
  for (const p of payments) {
    const i = Math.floor((+p.at - start) / 864e5);
    if (i >= 0 && i <= days) pts[i] += p.cents;
  }
  let run = 0;
  return pts.map((v) => (run += v));
}

/** SVG polyline points for values drawn in a w×h box. Flat series sit on the baseline. */
export function sparkPoints(values: number[], w: number, h: number) {
  const max = Math.max(...values), min = Math.min(...values);
  const span = max - min || 1;
  const step = values.length > 1 ? w / (values.length - 1) : 0;
  return values.map((v, i) => `${+(i * step).toFixed(1)},${+(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`).join(" ");
}
