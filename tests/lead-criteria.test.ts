import { beforeEach, describe, expect, it } from "vitest";
import { criteriaFromForm, describeCriteria, failsCriteria, isChain, milesBetween } from "../src/intake/leadCriteria";
import { isSocialOnly, noSiteLeads } from "../src/intake/placesSearch";
import { createLeadSearch, runLeadSearch } from "../src/services/leads";
import { createSchedule, runSchedule } from "../src/services/schedules";
import { db, resetDb } from "./helpers";

const SOMERVILLE = { latitude: 40.5743, longitude: -74.6099 };

const salon = (id: string, extra: Record<string, unknown> = {}) => ({
  id, displayName: { text: id }, primaryTypeDisplayName: { text: "Hair salon" }, businessStatus: "OPERATIONAL",
  nationalPhoneNumber: "(908) 555-0100", rating: 4.6, userRatingCount: 40,
  regularOpeningHours: { weekdayDescriptions: ["Monday: 9 AM – 7 PM"] },
  location: { latitude: 40.58, longitude: -74.61 }, // about half a mile from the center
  addressComponents: [{ longText: "Somerville", types: ["locality"] }],
  ...extra,
});

/** Google: the town lookup answers with its center; the business search with these salons. */
function google(places: any[], calls: any[] = []) {
  return async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    calls.push({ body, fields: (init?.headers as any)["x-goog-fieldmask"] });
    if (body.pageSize === 1) return new Response(JSON.stringify({ places: [{ id: "town", location: SOMERVILLE }] }));
    return new Response(JSON.stringify({ places }));
  };
}

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

describe("lead criteria", () => {
  it("reads the form, and rejects nonsense", () => {
    expect(criteriaFromForm(form({ minRating: "4", minReviews: "20", radiusMiles: "10", requirePhone: "on", skipChains: "on", skipNames: "Regal Nails, Pro Cuts\nX", minPriceLevel: "2" })))
      .toEqual({ minRating: 4, minReviews: 20, radiusMiles: 10, requirePhone: true, skipChains: true, skipNames: ["Regal Nails", "Pro Cuts"], minPriceLevel: 2 });
    expect(criteriaFromForm(form({ minRating: "" }))).toEqual({});
    expect(() => criteriaFromForm(form({ radiusMiles: "500" }))).toThrow(/lead criteria/);
    expect(describeCriteria({ minRating: 4, minReviews: 20, radiusMiles: 10, requirePhone: true, requireHours: true, skipChains: true, minPriceLevel: 2 }))
      .toBe("4★+ · 20+ reviews · within 10 mi · has phone · has hours · no chains · $$+");
  });

  it("spots chains by the start of the name, not a word in the middle", () => {
    expect(isChain("Great Clips")).toBe(true);
    expect(isChain("Supercuts - Bridgewater Commons")).toBe(true);
    expect(isChain("Floyd's 99 Barbershop")).toBe(true);
    expect(isChain("Rosa's Great Clips & Color")).toBe(false);
    expect(isChain("Supercutters of Raritan")).toBe(false);
  });

  it("checks each criterion, and keeps a listing with no price level", () => {
    const ok = { name: "Bella", rating: 4.6, ratingCount: 40, phone: "1", hours: ["x"], distanceMiles: 2 };
    expect(failsCriteria(ok, { minRating: 4, minReviews: 20, radiusMiles: 5, requirePhone: true, requireHours: true, skipChains: true, minPriceLevel: 2 })).toBeNull();
    expect(failsCriteria({ ...ok, rating: 3.9 }, { minRating: 4 })).toBe("rating");
    expect(failsCriteria({ ...ok, rating: undefined }, { minRating: 4 })).toBe("rating");
    expect(failsCriteria({ ...ok, ratingCount: 19 }, { minReviews: 20 })).toBe("reviews");
    expect(failsCriteria({ ...ok, distanceMiles: 12 }, { radiusMiles: 10 })).toBe("distance");
    expect(failsCriteria({ ...ok, phone: undefined }, { requirePhone: true })).toBe("phone");
    expect(failsCriteria({ ...ok, hours: [] }, { requireHours: true })).toBe("hours");
    expect(failsCriteria({ ...ok, name: "Great Clips" }, { skipChains: true })).toBe("chain");
    expect(failsCriteria({ ...ok, name: "Regal Nails Salon" }, { skipNames: ["regal nails"] })).toBe("name");
    expect(failsCriteria({ ...ok, priceLevel: 1 }, { minPriceLevel: 2 })).toBe("price");
    expect(failsCriteria({ ...ok, priceLevel: undefined }, { minPriceLevel: 2 })).toBeNull();
    expect(Math.round(milesBetween(SOMERVILLE, { latitude: 40.5677, longitude: -74.5385 }))).toBe(4); // to Bridgewater
  });

  it("counts a booking page as no website", () => {
    for (const u of ["https://www.vagaro.com/bellahair", "https://booksy.com/en-us/1_bella", "https://bella.glossgenius.com/", "https://www.styleseat.com/m/v/rosa", "https://book.squareup.com/appointments/x", "https://www.fresha.com/a/bella"])
      expect(isSocialOnly(u)).toBe(true);
    expect(isSocialOnly("https://bellahairstudio.com/")).toBe(false);
    const [lead] = noSiteLeads([{ placeId: "b", name: "Bella", website: "https://www.vagaro.com/bellahair" }]);
    expect(lead.socialUrl).toBe("https://www.vagaro.com/bellahair");
  });
});

describe("searching with criteria", () => {
  beforeEach(resetDb);

  it("asks Google for the rating and the area, then filters the rest", async () => {
    const calls: any[] = [];
    const s = await createLeadSearch(db, {
      industry: "hair salon", town: "Somerville, NJ",
      criteria: { minRating: 4.2, minReviews: 20, radiusMiles: 5, requirePhone: true, requireHours: true, skipChains: true, skipNames: ["Regal"], minPriceLevel: 2 },
    });
    const r = await runLeadSearch(db, s.id, { key: "k", fetch: google([
      salon("Bella Hair Studio"),
      salon("Pricey Salon", { priceLevel: "PRICE_LEVEL_EXPENSIVE" }),
      salon("Cheap Cuts", { priceLevel: "PRICE_LEVEL_INEXPENSIVE" }),
      salon("Far Away Salon", { location: { latitude: 40.75, longitude: -74.61 } }), // ~12 miles north
      salon("Great Clips"),
      salon("Regal Nails"),
      salon("New Salon", { userRatingCount: 3 }),
      salon("No Phone Salon", { nationalPhoneNumber: undefined }),
      salon("No Hours Salon", { regularOpeningHours: undefined }),
      salon("Booking Only", { websiteUri: "https://www.vagaro.com/bookingonly" }),
      salon("Has A Site", { websiteUri: "https://hasasite.example/" }),
    ], calls) });
    // The town's center first, then the business search restricted to a box around it.
    expect(calls[0].body).toEqual({ textQuery: "Somerville, NJ", pageSize: 1 });
    expect(calls[1].body.textQuery).toBe("hair salon");
    expect(calls[1].body.minRating).toBe(4); // Google takes half steps; 4.2 is filtered here
    expect(calls[1].body.locationRestriction.rectangle.low.latitude).toBeCloseTo(SOMERVILLE.latitude - 5 / 69, 3);
    expect(calls[1].fields).toContain("places.location");
    expect(calls[1].fields).toContain("places.priceLevel");
    expect(r).toEqual({ scanned: 11, found: 3, added: 3 });
    const names = (await db.lead.findMany({ orderBy: { businessName: "asc" } })).map((l) => l.businessName);
    expect(names).toEqual(["Bella Hair Studio", "Booking Only", "Pricey Salon"]);
  });

  it("with no criteria, searches the way it always has", async () => {
    const calls: any[] = [];
    const s = await createLeadSearch(db, { industry: "hair salon", town: "Somerville, NJ" });
    await runLeadSearch(db, s.id, { key: "k", fetch: google([salon("Great Clips"), salon("Bella")], calls) });
    expect(calls.map((c) => c.body)).toEqual([{ textQuery: "hair salon in Somerville, NJ", pageSize: 20 }]);
    expect(await db.lead.count()).toBe(2);
  });

  it("a schedule passes its criteria to every town it searches", async () => {
    const s = await createSchedule(db, { industry: "hair salon", towns: "Somerville, NJ\nRaritan, NJ", count: 5, weekday: 1, action: "find", criteria: { skipChains: true, minReviews: 20 } });
    await runSchedule(db, s.id, { key: "k", fetch: google([salon("Great Clips"), salon("Bella"), salon("Tiny", { userRatingCount: 2 })]) });
    const searches = await db.leadSearch.findMany({ orderBy: { town: "asc" } });
    expect(searches.map((x) => [x.town, x.criteria])).toEqual([
      ["Raritan, NJ", { skipChains: true, minReviews: 20 }],
      ["Somerville, NJ", { skipChains: true, minReviews: 20 }],
    ]);
    expect((await db.lead.findMany()).map((l) => l.businessName)).toEqual(["Bella"]);
  });
});
