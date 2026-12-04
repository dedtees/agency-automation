import { beforeEach, describe, expect, it } from "vitest";
import { runDueJobs } from "../src/jobs/queue";
import {
  createSchedule, deleteSchedule, describeRun, describeSchedule, easternTime, firstRunAt, nextRunAfter,
  pauseSchedule, resumeSchedule, runSchedule, runScheduledJob,
} from "../src/services/schedules";
import { db, resetDb } from "./helpers";

/** Google answering "hair salon in <town>" with `n` salons with no website (ids unique per town). */
function google(perTown: Record<string, number>, calls: string[] = []) {
  return async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    calls.push(body.textQuery);
    const town = String(body.textQuery).replace(/^.* in /, "");
    const n = perTown[town] ?? 0;
    const places = Array.from({ length: n }, (_, i) => ({
      id: `${town}-${i}`, displayName: { text: `Salon ${i} of ${town}` }, primaryTypeDisplayName: { text: "Hair salon" },
      businessStatus: "OPERATIONAL", nationalPhoneNumber: `(908) 555-01${String(i).padStart(2, "0")}`,
      rating: 4.5, userRatingCount: 10 + i * 10, // later ones score higher
      addressComponents: [{ longText: town.split(",")[0], types: ["locality"] }, { shortText: "NJ", longText: "New Jersey", types: ["administrative_area_level_1"] }],
    }));
    return new Response(JSON.stringify({ places }));
  };
}

describe("schedule times (Eastern)", () => {
  it("finds the next Monday at 9 AM, through daylight saving changes", () => {
    // Friday Dec 4, 2026, 9:28 AM Eastern
    const now = new Date("2026-12-04T14:28:00Z");
    expect(firstRunAt({ weekday: 1, hour: 9 }, now).toISOString()).toBe("2026-12-07T14:00:00.000Z"); // EST = UTC-5
    // Same day, later hour, still runs today; same day, earlier hour, next week.
    expect(firstRunAt({ weekday: 5, hour: 15 }, now).toISOString()).toBe("2026-12-04T20:00:00.000Z");
    expect(firstRunAt({ weekday: 5, hour: 8 }, now).toISOString()).toBe("2026-12-11T13:00:00.000Z");
    // A chosen start date
    expect(firstRunAt({ weekday: 1, hour: 9 }, now, "2026-12-10").toISOString()).toBe("2026-12-14T14:00:00.000Z");
    // Every other week, across the March 2027 clock change (EDT = UTC-4)
    expect(easternTime(2027, 3, 8, 9).toISOString()).toBe("2027-03-08T14:00:00.000Z");
    expect(easternTime(2027, 3, 15, 9).toISOString()).toBe("2027-03-15T13:00:00.000Z");
    expect(nextRunAfter({ hour: 9, everyWeeks: 2 }, new Date("2027-03-01T14:00:00Z"), new Date("2027-03-01T15:00:00Z")).toISOString()).toBe("2027-03-15T13:00:00.000Z");
    // If runs were missed (app down), skip ahead rather than running a backlog.
    expect(nextRunAfter({ hour: 9, everyWeeks: 2 }, new Date("2026-12-07T14:00:00Z"), new Date("2027-01-10T00:00:00Z")).toISOString()).toBe("2027-01-18T14:00:00.000Z");
    expect(describeSchedule({ weekday: 1, hour: 9, everyWeeks: 2 })).toBe("Every other Monday at 9 AM");
    expect(describeSchedule({ weekday: 3, hour: 14, everyWeeks: 1 })).toBe("Every Wednesday at 2 PM");
  });
});

describe("lead schedules", () => {
  beforeEach(resetDb);
  const now = new Date("2026-12-04T14:28:00Z");

  it("checks what it's given", async () => {
    await expect(createSchedule(db, { industry: "", towns: "Somerville, NJ", weekday: 1 })).rejects.toThrow(/type of business/);
    await expect(createSchedule(db, { industry: "hair salon", towns: " \n ", weekday: 1 })).rejects.toThrow(/town/);
    await expect(createSchedule(db, { industry: "hair salon", towns: "Somerville, NJ", weekday: 1, count: 500 })).rejects.toThrow(/between 1 and 50/);
    await expect(createSchedule(db, { industry: "hair salon", towns: "Somerville, NJ", weekday: 9 })).rejects.toThrow(/day of the week/);
  });

  it("every other Monday: finds 15 salons across towns, approves the best and builds their designs", async () => {
    const s = await createSchedule(db, { industry: "hair salon", towns: "Somerville, NJ\nBridgewater, NJ\nRaritan, NJ", count: 15, weekday: 1, everyWeeks: 2, action: "build" }, now);
    expect(s.nextRunAt?.toISOString()).toBe("2026-12-07T14:00:00.000Z");
    const job = await db.job.findFirstOrThrow({ where: { type: "RUN_LEAD_SCHEDULE" } });
    expect(job.runAt.toISOString()).toBe("2026-12-07T14:00:00.000Z");

    // Monday morning: the cron picks up the job. Somerville has 10, Bridgewater 8; Raritan isn't needed.
    const calls: string[] = [];
    const monday = new Date("2026-12-07T14:00:30Z");
    await db.job.update({ where: { id: job.id }, data: { status: "DONE" } }); // as the job runner would
    const r = await runScheduledJob(db, job.payload as any, { key: "k", fetch: google({ "Somerville, NJ": 10, "Bridgewater, NJ": 8 }, calls), now: monday });
    expect(calls).toEqual(["hair salon in Somerville, NJ", "hair salon in Bridgewater, NJ"]);
    expect(r?.added).toBe(18);
    expect(r?.approved).toHaveLength(15);
    expect(r?.short).toBe(0);
    // The 3 lowest-scoring wait in the review list.
    expect(await db.lead.count({ where: { status: "NEW" } })).toBe(3);
    expect(await db.lead.count({ where: { status: "APPROVED" } })).toBe(15);
    expect(await db.client.count({ where: { stage: "CONCEPTS_QUEUED" } })).toBe(15);
    const after = await db.leadSchedule.findUniqueOrThrow({ where: { id: s.id } });
    expect(after.lastRunAt?.toISOString()).toBe(monday.toISOString());
    expect(after.nextRunAt?.toISOString()).toBe("2026-12-21T14:00:00.000Z"); // two weeks later
    expect(describeRun(after)).toBe("15 businesses approved, designs building for your review");
    const next = await db.job.findMany({ where: { type: "RUN_LEAD_SCHEDULE", status: "QUEUED" } });
    expect(next.map((j) => j.runAt.toISOString())).toEqual(["2026-12-21T14:00:00.000Z"]);

    // Designs build and wait for Eric's approval. Nothing goes to the Outbox.
    await db.job.update({ where: { id: next[0].id }, data: { status: "DONE" } }); // not due yet anyway
    await runDueJobs(db, 50);
    expect(await db.client.count({ where: { stage: "CONCEPTS_IN_REVIEW" } })).toBe(15);
    expect(await db.outboundMessage.count()).toBe(0);
  });

  it("the next run picks up leftovers first and says when the towns run dry", async () => {
    const s = await createSchedule(db, { industry: "hair salon", towns: ["Somerville, NJ"], count: 5, weekday: 1, everyWeeks: 2 }, now);
    await runSchedule(db, s.id, { key: "k", fetch: google({ "Somerville, NJ": 7 }), now });
    expect(await db.lead.count({ where: { status: "APPROVED" } })).toBe(5);
    // Two weeks later Google returns the same 7: no new ones, the 2 left over are approved.
    const r = await runSchedule(db, s.id, { key: "k", fetch: google({ "Somerville, NJ": 7 }), now });
    expect(r.added).toBe(0);
    expect(r.approved).toHaveLength(2);
    expect(r.short).toBe(3);
    expect(describeRun(await db.leadSchedule.findUniqueOrThrow({ where: { id: s.id } }))).toMatch(/Only found 2 of 5: add more towns/);
  });

  it("'find' only fills the review list; 'ready' also approves the designs so invites can go out", async () => {
    const find = await createSchedule(db, { industry: "hair salon", towns: "Somerville, NJ", count: 3, weekday: 1, action: "find" }, now);
    const r1 = await runSchedule(db, find.id, { key: "k", fetch: google({ "Somerville, NJ": 4 }), now });
    expect(r1).toMatchObject({ added: 4, approved: [], short: 0 });
    expect(await db.client.count()).toBe(0);

    const ready = await createSchedule(db, { industry: "hair salon", towns: "Raritan, NJ", count: 2, weekday: 1, action: "ready" }, now);
    await runSchedule(db, ready.id, { key: "k", fetch: google({ "Raritan, NJ": 2 }), now });
    // Google gives no email, so give one of them an email before the designs finish.
    const [withEmail] = await db.client.findMany({ orderBy: { businessName: "asc" } });
    await db.client.update({ where: { id: withEmail.id }, data: { email: "owner@salon.example" } });
    await db.job.deleteMany({ where: { type: "RUN_LEAD_SCHEDULE" } });
    await runDueJobs(db, 50);
    const clients = await db.client.findMany({ orderBy: { businessName: "asc" } });
    expect(clients.map((c) => c.stage)).toEqual(["READY_TO_INVITE", "READY_TO_INVITE"]);
    // The one with an email has an invite waiting for approval; nothing was sent.
    const msgs = await db.outboundMessage.findMany();
    expect(msgs.map((m) => [m.clientId, m.kind, m.status])).toEqual([[withEmail.id, "PORTAL_INVITE", "PENDING_APPROVAL"]]);
  });

  it("saves a missing key on the schedule and keeps the schedule going", async () => {
    const s = await createSchedule(db, { industry: "hair salon", towns: "Somerville, NJ\nRaritan, NJ", weekday: 1 }, now);
    const job = await db.job.findFirstOrThrow({ where: { type: "RUN_LEAD_SCHEDULE" } });
    await runScheduledJob(db, job.payload as any, { key: "" as any, now: new Date("2026-12-07T14:01:00Z") });
    const after = await db.leadSchedule.findUniqueOrThrow({ where: { id: s.id } });
    expect(after.lastError).toMatch(/GOOGLE_PLACES_API_KEY/);
    expect(await db.leadSearch.count()).toBe(1); // stopped after the first town
    expect(after.nextRunAt?.toISOString()).toBe("2026-12-14T14:00:00.000Z");
  });

  it("pausing drops the queued run, a stale job does nothing, and resuming books the next one", async () => {
    const s = await createSchedule(db, { industry: "hair salon", towns: "Somerville, NJ", weekday: 1 }, now);
    const job = await db.job.findFirstOrThrow({ where: { type: "RUN_LEAD_SCHEDULE" } });
    await pauseSchedule(db, s.id);
    expect(await db.job.count()).toBe(0);
    expect(await runScheduledJob(db, job.payload as any, { key: "k", fetch: google({}) })).toBeNull();
    const resumed = await resumeSchedule(db, s.id, new Date("2026-12-08T00:00:00Z"));
    expect(resumed.nextRunAt?.toISOString()).toBe("2026-12-14T14:00:00.000Z");
    expect(await db.job.count({ where: { type: "RUN_LEAD_SCHEDULE" } })).toBe(1);
    // A job for a run time that's been replaced is ignored.
    expect(await runScheduledJob(db, job.payload as any, { key: "k", fetch: google({}) })).toBeNull();
    await deleteSchedule(db, s.id);
    expect(await db.job.count()).toBe(0);
    expect(await db.leadSchedule.count()).toBe(0);
  });
});
