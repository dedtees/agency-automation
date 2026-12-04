// Intake for new business: find local businesses with no website, let Eric
// approve the ones worth pitching, and turn each approved lead into a client
// whose first draft site is built from their Google listing.
//
// Google's Places terms: the place ID may be kept indefinitely; other listing
// content shouldn't be kept long term. So a lead Eric hasn't approved has its
// listing details dropped after 30 days (expireStaleLeads), keeping only the
// place ID so the same business isn't offered again. Reviews and photos are
// never taken.
import { getConfig } from "../core/config";
import type { Db } from "../core/db";
import { runImport } from "../intake/importer";
import { tradeFor } from "../intake/industries";
import { parseCriteria, type LeadCriteria } from "../intake/leadCriteria";
import { findCenter, noSiteLeads, searchPlaces } from "../intake/placesSearch";
import { logEvent } from "../pipeline/engine";
import { ClientProfileSchema, type ClientProfile } from "../research/profile";
import { requestConcepts } from "./concepts";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export const LEAD_DETAIL_DAYS = 30;

export async function createLeadSearch(db: Db, args: { industry: string; town: string; repeatDays?: number | null; criteria?: LeadCriteria }) {
  const industry = args.industry.trim(), town = args.town.trim();
  if (!industry || !town) throw new Error("Enter a type of business and a town");
  // The caller runs it right away (runLeadSearch); repeats are queued from there.
  return db.leadSearch.create({ data: { industry, town, repeatDays: args.repeatDays || null, criteria: (args.criteria ?? {}) as any } });
}

/** Runs one saved search (job RUN_LEAD_SEARCH). New listings become NEW leads; leads Eric already decided on are left alone. */
export async function runLeadSearch(db: Db, searchId: string, opts: { key?: string; fetch?: FetchLike; now?: Date } = {}) {
  const search = await db.leadSearch.findUnique({ where: { id: searchId } });
  if (!search) return { scanned: 0, found: 0, added: 0 };
  const key = opts.key ?? getConfig().googlePlacesKey;
  const now = opts.now ?? new Date();
  if (!key) {
    await db.leadSearch.update({ where: { id: searchId }, data: { lastRunAt: now, lastError: "GOOGLE_PLACES_API_KEY is not set" } });
    return { scanned: 0, found: 0, added: 0 };
  }
  const criteria = parseCriteria(search.criteria);
  let listings, center;
  try {
    // With a radius, search around the town's center instead of "in" the town.
    center = criteria.radiusMiles ? await findCenter(search.town, key, { fetch: opts.fetch }) : undefined;
    listings = await searchPlaces(center ? search.industry : `${search.industry} in ${search.town}`, key, {
      fetch: opts.fetch, minRating: criteria.minRating, within: center && { center, miles: criteria.radiusMiles! },
    });
  } catch (e: any) {
    await db.leadSearch.update({ where: { id: searchId }, data: { lastRunAt: now, lastError: String(e?.message ?? e).slice(0, 500) } });
    throw e;
  }
  const leads = noSiteLeads(listings, criteria, center);
  let added = 0;
  for (const l of leads) {
    const details = {
      businessName: l.name, category: l.category ?? null, phone: l.phone ?? null,
      street: l.address?.street || null, city: l.address?.city || null, state: l.address?.state || null, zip: l.address?.zip || null,
      mapsUrl: l.mapsUrl ?? null, socialUrl: l.socialUrl ?? null, rating: l.rating ?? null, ratingCount: l.ratingCount ?? null,
      hours: (l.hours ?? null) as any, score: l.score, fetchedAt: now,
    };
    const existing = await db.lead.findUnique({ where: { placeId: l.placeId } });
    if (!existing) {
      await db.lead.create({ data: { placeId: l.placeId, searchId, ...details } });
      added++;
    } else if (existing.status === "NEW" || existing.status === "EXPIRED") {
      // Refresh what Google says now; an expired lead comes back for another look.
      await db.lead.update({ where: { id: existing.id }, data: { ...details, status: "NEW" } });
    }
  }
  await db.leadSearch.update({ where: { id: searchId }, data: { lastRunAt: now, scanned: listings.length, found: leads.length, lastError: null } });
  if (search.repeatDays) {
    await db.job.create({ data: { type: "RUN_LEAD_SEARCH", payload: { searchId }, runAt: new Date(now.getTime() + search.repeatDays * 86_400_000) } });
  }
  return { scanned: listings.length, found: leads.length, added };
}

export async function stopRepeating(db: Db, searchId: string) {
  await db.leadSearch.update({ where: { id: searchId }, data: { repeatDays: null } });
  // The next scheduled run checks repeatDays, but drop it from the queue too.
  const jobs = await db.job.findMany({ where: { type: "RUN_LEAD_SEARCH", status: "QUEUED" } });
  for (const j of jobs) if ((j.payload as any)?.searchId === searchId) await db.job.delete({ where: { id: j.id } });
}

/** Drops Google's listing details from leads nobody approved within 30 days (keeps the place ID). */
export async function expireStaleLeads(db: Db, now = new Date()) {
  const cutoff = new Date(now.getTime() - LEAD_DETAIL_DAYS * 86_400_000);
  const { count } = await db.lead.updateMany({
    where: { status: { in: ["NEW", "REJECTED"] }, fetchedAt: { lt: cutoff }, NOT: { businessName: "" } },
    data: { businessName: "", category: null, phone: null, street: null, city: null, state: null, zip: null, mapsUrl: null, socialUrl: null, rating: null, ratingCount: null },
  });
  await db.lead.updateMany({ where: { status: "NEW", businessName: "" }, data: { status: "EXPIRED" } });
  // Prisma can't set a Json column to SQL NULL through updateMany's typed input above, so clear hours here.
  await db.$executeRaw`UPDATE "Lead" SET "hours" = NULL WHERE "businessName" = '' AND "hours" IS NOT NULL`;
  return count;
}

type LeadRow = NonNullable<Awaited<ReturnType<Db["lead"]["findUnique"]>>>;

/**
 * A first-draft profile for a business with no website, from the plain facts
 * on their Google listing. The services are typical for their trade and are
 * flagged for the owner to confirm; nothing is promised that they don't offer.
 */
export function profileFromLead(lead: LeadRow, searchedFor?: string): ClientProfile {
  const trade = tradeFor(lead.category ?? undefined, searchedFor);
  const category = lead.category ?? trade?.label ?? searchedFor ?? "Local business";
  const place = [lead.city, lead.state].filter(Boolean).join(", ");
  const at = new Date().toISOString();
  const g = { source: "google" as const, url: lead.mapsUrl ?? undefined, at };
  const services = trade?.services ?? [`${category} services`];
  const lower = category.charAt(0).toLowerCase() + category.slice(1);
  const about = [
    `${lead.businessName} is ${/^[aeiou]/i.test(lower) ? "an" : "a"} ${lower} ${place ? `in ${place}` : "in your area"}.${lead.phone ? ` Call ${lead.phone} to talk about what you need.` : ""}`,
  ];
  const facts: ClientProfile["facts"] = { name: g };
  if (lead.phone) facts.phone = g;
  if (lead.street) facts.address = g;
  const hours = Array.isArray(lead.hours) ? (lead.hours as string[]) : [];
  if (hours.length) facts.hours = g;
  return ClientProfileSchema.parse({
    legalName: lead.businessName,
    shortName: lead.businessName,
    industry: trade?.label ?? category,
    summary: `${services.slice(0, 3).map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(", ")}${services.length > 3 ? " and more" : ""}${place ? `, for homes and businesses in and around ${lead.city}` : ""}.`,
    phone: lead.phone ?? "",
    address: { street: lead.street ?? "", city: lead.city ?? "", state: lead.state ?? "", zip: lead.zip ?? "" },
    about,
    serviceGroups: [{ audience: "", groups: services.map((name) => ({ name })) }],
    social: lead.socialUrl ? [{ label: socialLabel(lead.socialUrl), href: lead.socialUrl }] : [],
    hours, facts,
    googlePlaceId: lead.placeId,
    source: { kind: "google", url: lead.mapsUrl ?? undefined, pages: [], at },
    toConfirm: [
      "Drafted from their Google listing: they have no website to read",
      `Services are the usual ones for a ${lower}; confirm what they actually offer`,
      "About text is a placeholder; ask the owner for their story",
      "No photos yet; ask for photos of their work, team and storefront",
    ],
  });
}

const socialLabel = (url: string) => {
  const h = (() => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } })();
  return /facebook|fb\./.test(h) ? "Facebook" : /vagaro|booksy|styleseat|glossgenius|schedulicity|fresha|mindbody|setmore|square|acuity|as\.me|calendly|blvd|boulevard|mangomint|zenoti|salonbiz|meevo|phorest|timely|booker|genbook|schedulista|appointy|simplybook|opentable|resy/.test(h) ? "Book online" : /instagram/.test(h) ? "Instagram" : /yelp/.test(h) ? "Yelp" : /tiktok/.test(h) ? "TikTok" : "Online";
};

/**
 * Eric approves a lead: it becomes a client (source google_places) with a
 * profile drafted from the listing, and (by default) concept generation starts
 * so the design options are waiting for his approval.
 */
export async function approveLead(db: Db, leadId: string, opts: { contactName?: string; email?: string; actor?: string; generate?: boolean; approveDesigns?: boolean } = {}) {
  const lead = await db.lead.findUniqueOrThrow({ where: { id: leadId }, include: { search: true } });
  if (lead.status === "APPROVED" && lead.clientId) return db.client.findUniqueOrThrow({ where: { id: lead.clientId } });
  if (!lead.businessName) throw new Error("This lead's details have expired. Run the search again to refresh it.");
  const externalId = `place:${lead.placeId}`;
  await runImport(db, "google_places", { records: [{
    externalId, businessName: lead.businessName,
    contactName: opts.contactName?.trim() || undefined, email: opts.email?.trim() || undefined,
    phone: lead.phone ?? undefined, industry: lead.category ?? lead.search?.industry ?? undefined,
    city: lead.city ?? undefined, state: lead.state ?? undefined,
    notes: [lead.socialUrl ? `Online: ${lead.socialUrl}` : "", lead.mapsUrl ? `Google: ${lead.mapsUrl}` : ""].filter(Boolean).join("\n") || undefined,
  }] });
  const link = await db.clientSource.findUnique({ where: { source_externalId: { source: "google_places", externalId } }, include: { client: true } });
  if (!link) throw new Error(`Couldn't create a client for ${lead.businessName}`);
  const client = link.client;
  const actor = opts.actor ?? "owner";
  // A client that already has a researched or hand-written profile (matched by name or email) keeps it.
  if (!client.profile) await db.client.update({ where: { id: client.id }, data: { profile: profileFromLead(lead, lead.search?.industry) as any } });
  await db.lead.update({ where: { id: lead.id }, data: { status: "APPROVED", clientId: client.id } });
  await logEvent(db, client.id, "LEAD_APPROVED", { leadId: lead.id, placeId: lead.placeId, score: lead.score }, actor);
  if ((opts.generate ?? true) && client.stage === "NEW") await requestConcepts(db, client.id, actor, "researched", { approve: opts.approveDesigns, count: getConfig().leadConceptsPerClient });
  return db.client.findUniqueOrThrow({ where: { id: client.id } });
}

export async function rejectLead(db: Db, leadId: string) {
  return db.lead.update({ where: { id: leadId, status: "NEW" }, data: { status: "REJECTED" } });
}
