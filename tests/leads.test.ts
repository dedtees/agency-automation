import { beforeEach, describe, expect, it } from "vitest";
import { renderEngineSite } from "../src/engine";
import { isSocialOnly, noSiteLeads, scoreLead } from "../src/intake/placesSearch";
import { runDueJobs } from "../src/jobs/queue";
import { parseProfile } from "../src/research/profile";
import { approveLead, createLeadSearch, expireStaleLeads, rejectLead, runLeadSearch, stopRepeating } from "../src/services/leads";
import { db, resetDb } from "./helpers";

const place = (id: string, extra: Record<string, unknown> = {}) => ({
  id, displayName: { text: `Business ${id}` }, primaryTypeDisplayName: { text: "Plumber" }, businessStatus: "OPERATIONAL",
  addressComponents: [
    { longText: "12", types: ["street_number"] }, { longText: "Main Street", types: ["route"] },
    { longText: "Somerville", types: ["locality"] }, { longText: "New Jersey", shortText: "NJ", types: ["administrative_area_level_1"] },
    { longText: "08876", types: ["postal_code"] },
  ],
  googleMapsUri: `https://maps.google.com/?cid=${id}`,
  ...extra,
});

/** Google answering a Text Search with two pages. */
function places(calls: any[] = []) {
  return async (url: string, init?: RequestInit) => {
    expect(url).toBe("https://places.googleapis.com/v1/places:searchText");
    expect((init?.headers as any)["x-goog-api-key"]).toBe("k");
    expect((init?.headers as any)["x-goog-fieldmask"]).toContain("places.websiteUri");
    const body = JSON.parse(String(init?.body));
    calls.push(body);
    if (!body.pageToken) return new Response(JSON.stringify({ nextPageToken: "p2", places: [
      place("has-site", { websiteUri: "https://realplumbing.example/" }),
      place("busy", { nationalPhoneNumber: "(908) 555-0100", rating: 4.8, userRatingCount: 212, regularOpeningHours: { weekdayDescriptions: ["Monday: 8:00 AM – 5:00 PM"] } }),
      place("facebook", { websiteUri: "https://www.facebook.com/someplumber", nationalPhoneNumber: "(908) 555-0101", rating: 4.2, userRatingCount: 18 }),
    ] }));
    return new Response(JSON.stringify({ places: [
      place("closed", { businessStatus: "CLOSED_PERMANENTLY" }),
      place("new"),
    ] }));
  };
}

describe("finding businesses with no website", () => {
  it("keeps open listings with no site or only a social page, best first", () => {
    expect(isSocialOnly("https://www.facebook.com/x")).toBe(true);
    expect(isSocialOnly("https://m.facebook.com/x")).toBe(true);
    expect(isSocialOnly("https://plumber.example/")).toBe(false);
    const leads = noSiteLeads([
      { placeId: "a", name: "A", website: "https://a.example" },
      { placeId: "b", name: "B", ratingCount: 300, rating: 4.7, phone: "1", hours: ["x"] },
      { placeId: "c", name: "C", website: "https://instagram.com/c" },
      { placeId: "d", name: "D", status: "CLOSED_TEMPORARILY" },
    ]);
    expect(leads.map((l) => l.placeId)).toEqual(["b", "c"]);
    expect(leads[1].socialUrl).toBe("https://instagram.com/c");
    expect(leads[0].score).toBeGreaterThan(leads[1].score);
    expect(scoreLead({ placeId: "z", name: "Z" }, false)).toBe(40);
    expect(scoreLead({ placeId: "z", name: "Z", rating: 5, ratingCount: 10_000, phone: "1", hours: ["x"] }, false)).toBe(100);
  });
});

describe("lead searches", () => {
  beforeEach(resetDb);

  it("saves new leads from every page, skips listings with a website, and doesn't duplicate on a re-run", async () => {
    const calls: any[] = [];
    const s = await createLeadSearch(db, { industry: "plumber", town: "Somerville, NJ" });
    const r = await runLeadSearch(db, s.id, { key: "k", fetch: places(calls) });
    expect(calls[0]).toMatchObject({ textQuery: "plumber in Somerville, NJ", pageSize: 20 });
    expect(calls[1].pageToken).toBe("p2");
    expect(r).toEqual({ scanned: 5, found: 3, added: 3 });
    const leads = await db.lead.findMany({ orderBy: { score: "desc" } });
    expect(leads.map((l) => l.placeId)).toEqual(["busy", "facebook", "new"]);
    expect(leads[0]).toMatchObject({ businessName: "Business busy", category: "Plumber", phone: "(908) 555-0100", street: "12 Main Street", city: "Somerville", state: "NJ", zip: "08876", ratingCount: 212 });
    expect(leads[1].socialUrl).toBe("https://www.facebook.com/someplumber");

    await rejectLead(db, leads[2].id);
    const again = await runLeadSearch(db, s.id, { key: "k", fetch: places() });
    expect(again.added).toBe(0);
    expect(await db.lead.count()).toBe(3);
    expect((await db.lead.findUniqueOrThrow({ where: { placeId: "new" } })).status).toBe("REJECTED");
    expect(await db.job.count()).toBe(0); // not a repeating search
  });

  it("records a missing key or a Google error on the search instead of failing silently", async () => {
    const s = await createLeadSearch(db, { industry: "barber", town: "Raritan, NJ" });
    await runLeadSearch(db, s.id, { key: "" as any });
    // An empty key falls back to config, which tests don't set.
    expect((await db.leadSearch.findUniqueOrThrow({ where: { id: s.id } })).lastError).toMatch(/GOOGLE_PLACES_API_KEY/);
    await expect(runLeadSearch(db, s.id, { key: "k", fetch: async () => new Response("quota", { status: 429 }) })).rejects.toThrow(/429/);
    expect((await db.leadSearch.findUniqueOrThrow({ where: { id: s.id } })).lastError).toMatch(/429/);
  });

  it("a weekly search queues its next run, and stopping it removes that run", async () => {
    const s = await createLeadSearch(db, { industry: "plumber", town: "Somerville, NJ", repeatDays: 7 });
    const now = new Date("2026-12-01T12:00:00Z");
    await runLeadSearch(db, s.id, { key: "k", fetch: places(), now });
    const job = await db.job.findFirstOrThrow({ where: { type: "RUN_LEAD_SEARCH" } });
    expect(job.runAt.toISOString()).toBe("2026-12-08T12:00:00.000Z");
    await stopRepeating(db, s.id);
    expect(await db.job.count()).toBe(0);
  });

  it("drops Google's details from leads nobody acted on after 30 days, keeping the place ID", async () => {
    const s = await createLeadSearch(db, { industry: "plumber", town: "Somerville, NJ" });
    await runLeadSearch(db, s.id, { key: "k", fetch: places(), now: new Date("2026-10-01T00:00:00Z") });
    const busy = await db.lead.findUniqueOrThrow({ where: { placeId: "busy" } });
    await approveLead(db, busy.id, { generate: false });
    expect(await expireStaleLeads(db, new Date("2026-10-20T00:00:00Z"))).toBe(0);
    expect(await expireStaleLeads(db, new Date("2026-11-05T00:00:00Z"))).toBe(2);
    const left = await db.lead.findMany({ orderBy: { placeId: "asc" } });
    expect(left.map((l) => [l.placeId, l.status, l.businessName, l.phone, l.hours])).toEqual([
      ["busy", "APPROVED", "Business busy", "(908) 555-0100", ["Monday: 8:00 AM – 5:00 PM"]],
      ["facebook", "EXPIRED", "", null, null],
      ["new", "EXPIRED", "", null, null],
    ]);
    // A later search brings an expired lead back for review.
    await runLeadSearch(db, s.id, { key: "k", fetch: places(), now: new Date("2026-11-06T00:00:00Z") });
    expect((await db.lead.findUniqueOrThrow({ where: { placeId: "new" } })).status).toBe("NEW");
  });
});

describe("approving a lead", () => {
  beforeEach(resetDb);

  it("makes a client with a profile drafted from the listing and builds one design direction for review", async () => {
    const s = await createLeadSearch(db, { industry: "plumber", town: "Somerville, NJ" });
    await runLeadSearch(db, s.id, { key: "k", fetch: places() });
    const lead = await db.lead.findUniqueOrThrow({ where: { placeId: "busy" } });
    const client = await approveLead(db, lead.id, { contactName: "Dana Ruiz", email: "dana@busyplumbing.example" });
    expect(client).toMatchObject({ businessName: "Business busy", contactName: "Dana Ruiz", email: "dana@busyplumbing.example", phone: "(908) 555-0100", city: "Somerville", state: "NJ", stage: "CONCEPTS_QUEUED" });
    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).clientId).toBe(client.id);
    expect(await db.clientSource.findFirst({ where: { clientId: client.id } })).toMatchObject({ source: "google_places", externalId: "place:busy" });

    const p = parseProfile(client.profile)!;
    expect(p).toMatchObject({ shortName: "Business busy", industry: "Plumber", phone: "(908) 555-0100", googlePlaceId: "busy", source: { kind: "google" } });
    expect(p.serviceGroups[0].groups.map((g) => g.name)).toContain("Drain cleaning");
    expect(p.hours).toEqual(["Monday: 8:00 AM – 5:00 PM"]);
    expect(p.testimonials).toEqual([]); // Google reviews are never copied
    expect(p.toConfirm.join(" ")).toMatch(/confirm what they actually offer/);

    await runDueJobs(db);
    const concepts = await db.concept.findMany({ where: { clientId: client.id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { sections: { orderBy: { position: "asc" } }, client: true } });
    expect(concepts.map((c) => c.name)).toEqual(["Civic"]); // LEAD_CONCEPTS_PER_CLIENT, default 1
    expect((await db.client.findUniqueOrThrow({ where: { id: client.id } })).stage).toBe("CONCEPTS_IN_REVIEW");
    for (const c of concepts) {
      // Plain business wording, and no empty sections to review.
      expect(c.sections.map((x) => x.title)).toEqual(["Hero", "Services", "Contact", "Footer"]);
      expect(c.styleDirection).not.toMatch(/attorney|firm|partner|consultation/i);
      const html = renderEngineSite(c)!;
      expect(html).toContain("Business busy");
      expect(html).toContain("Drain cleaning");
      expect(html).not.toMatch(/attorney|practice area/i);
    }
  });

  it("approving twice returns the same client, and an expired lead can't be approved", async () => {
    const s = await createLeadSearch(db, { industry: "plumber", town: "Somerville, NJ" });
    await runLeadSearch(db, s.id, { key: "k", fetch: places(), now: new Date("2026-01-01T00:00:00Z") });
    const [a, b] = await db.lead.findMany({ orderBy: { score: "desc" } });
    const c1 = await approveLead(db, a.id, { generate: false });
    const c2 = await approveLead(db, a.id, { generate: false });
    expect(c2.id).toBe(c1.id);
    expect(await db.client.count()).toBe(1);
    await expireStaleLeads(db, new Date("2026-03-01T00:00:00Z"));
    await expect(approveLead(db, b.id)).rejects.toThrow(/expired/);
  });
});
