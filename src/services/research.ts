// Research step: audit the client's current site and keep what we learn about
// the business. Runs before concepts so they can be written from real facts.
// Neither step changes the pipeline stage; both are logged.
import type { Db } from "../core/db";
import { logEvent } from "../pipeline/engine";
import { analyzeSnapshot, fetchSnapshot, type AuditReport, type SiteSnapshot } from "../research/audit";
import { ClientProfileSchema, parseProfile } from "../research/profile";
import { crawlSite, SiteBlockedError } from "../research/crawl";
import { extractProfile, type Page } from "../research/extract";
import { imageUrl, readFromArchive } from "../research/archive";
import { lookupPlace } from "../research/places";
import { getConfig } from "../core/config";
import { parse } from "node-html-parser";
import type { ClientProfile } from "../research/profile";

export async function recordAudit(db: Db, clientId: string, report: AuditReport) {
  const audit = await db.siteAudit.create({
    data: {
      clientId, url: report.url, phpVersion: report.stack.php.version, wpVersion: report.stack.wordpress,
      critical: report.summary.critical, high: report.summary.high, report: report as any,
    },
  });
  await logEvent(db, clientId, "SITE_AUDITED", { auditId: audit.id, php: report.stack.php.version, ...report.summary });
  return audit;
}

/** Audits client.website live (worker job AUDIT_SITE), or from a saved snapshot. */
export async function auditClientSite(db: Db, clientId: string, snapshot?: SiteSnapshot) {
  const client = await db.client.findUniqueOrThrow({ where: { id: clientId } });
  if (!snapshot) {
    if (!client.website) throw new Error(`${client.businessName} has no website on file`);
    snapshot = await fetchSnapshot(/^https?:/.test(client.website) ? client.website : `https://${client.website}`);
  }
  return recordAudit(db, clientId, analyzeSnapshot(snapshot));
}

/** Normalizes what the owner typed ("example.com", "www.example.com/") to a full URL. */
export function normalizeWebsite(raw: string) {
  const t = raw.trim();
  if (!t) return undefined;
  const url = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  if (!url.hostname.includes(".")) throw new Error(`"${raw}" doesn't look like a website address`);
  return url.toString().replace(/\/$/, "");
}

/**
 * Saves the client's current website and audits it right away, so concepts are
 * written from their own offer and wording. Changes no pipeline stage. An
 * unreachable site is logged, not thrown: the URL is still saved.
 */
/** A short outline of pages we read (title, headings, menu), for working out why extraction missed something. */
export function outlinePages(pages: Page[]) {
  return pages.map((p) => {
    const root = parse(p.html);
    const txt = (e: any) => e.textContent.replace(/\s+/g, " ").trim().slice(0, 60);
    return {
      url: p.url, bytes: p.html.length, title: txt(root.querySelector("title") ?? { textContent: "" }),
      headings: root.querySelectorAll("h1,h2,h3").slice(0, 25).map((h) => `${h.tagName}:${txt(h)}`),
      links: [...new Set(root.querySelectorAll("a[href]").map((a) => `${txt(a)}=${a.getAttribute("href")}`))].slice(0, 60),
    };
  });
}

/** Bump when the reader improves, so deploys re-read profiles an older reader wrote. */
export const RESEARCH_VERSION = 4;

type FactSource = "site" | "archive" | "upload" | "google";
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** Points the profile's images at the archive's copies, for sites whose own images sit behind the bot check. */
function archiveImages(p: Partial<ClientProfile>, stamp: string) {
  const fix = (src?: string) => (src && /^https?:\/\//.test(src) && !src.includes("web.archive.org") ? imageUrl(stamp, src) : src);
  if (p.brand?.logo) p.brand = { ...p.brand, logo: fix(p.brand.logo) };
  p.team = p.team?.map((m) => ({ ...m, photo: fix(m.photo) }));
  p.photos = p.photos?.map((ph) => ({ ...ph, src: fix(ph.src)! }));
}

/**
 * Reads the client's site into their profile (the design engine's content).
 * Sources, in order, stopping at the first that gives us their pages:
 *   1. their live site, read politely (named crawler, robots.txt, a pause per page);
 *   2. the Internet Archive's newest copies of their key pages, when the live
 *      site blocks automated reading or can't be reached;
 *   3. pages the owner saved in their browser and uploaded (passed as opts.pages).
 * Then their Google Business Profile fills a missing phone, address or hours,
 * when a Places key is set. We never try to get past a bot check. Each fact
 * records where it came from. A hand-written profile is never replaced.
 */
export async function researchClientSite(db: Db, clientId: string, opts: { pages?: Page[]; actor?: string; force?: boolean; fetch?: FetchLike } = {}) {
  const actor = opts.actor ?? "owner";
  const f = opts.fetch ?? ((u: string, i?: RequestInit) => fetch(u, i));
  const client = await db.client.findUniqueOrThrow({ where: { id: clientId } });
  const current = parseProfile(client.profile);
  if (current && (!current.source || current.source.kind === "manual") && !opts.force) {
    return { status: "kept" as const, reason: "This client has a hand-written profile." };
  }
  let pages = opts.pages;
  let from: FactSource = "upload";
  let sourceUrls = pages?.map((p) => p.url) ?? [];
  let archivedOn: string | undefined;
  let staleNotes: string[] = [];
  if (!pages?.length) {
    if (!client.website) return { status: "failed" as const, reason: "No website on file." };
    try {
      pages = await crawlSite(client.website, f);
      from = "site";
      sourceUrls = pages.map((p) => p.url);
    } catch (e: any) {
      const blocked = e instanceof SiteBlockedError;
      const reason = String(e?.message ?? e);
      await logEvent(db, clientId, blocked ? "RESEARCH_BLOCKED" : "RESEARCH_FAILED", { website: client.website, error: reason.slice(0, 300) }, actor);
      let archiveError: string | undefined;
      const copy = await readFromArchive(client.website, f).catch((err) => { archiveError = String(err?.message ?? err); return undefined; });
      if (!copy) {
        await logEvent(db, clientId, "ARCHIVE_EMPTY", { website: client.website, error: archiveError?.slice(0, 300) }, actor);
        return { status: blocked ? ("blocked" as const) : ("failed" as const), reason: `${reason} The Internet Archive has no readable copy either${archiveError ? ` (${archiveError})` : ""}.` };
      }
      pages = copy.pages;
      from = "archive";
      sourceUrls = copy.snapshots;
      archivedOn = copy.capturedAt;
      staleNotes = copy.stale.map((x) => `Left out ${new URL(x.url).pathname}: the archive's newest copy is from ${x.archivedOn}, likely out of date. Ask the client for it`);
    }
  }
  const { profile, found, missing } = extractProfile(pages);
  if (from === "archive") archiveImages(profile, sourceUrls[0].match(/\/web\/(\d{14})/)?.[1] ?? archivedOn!.replace(/-/g, ""));

  const at = new Date().toISOString();
  const facts: Record<string, { source: FactSource; url?: string; at?: string }> = {};
  for (const k of [...found, ...(profile.brand?.logo || profile.brand?.color ? ["brand"] : []), ...(profile.photos?.length ? ["photos"] : [])]) {
    facts[k] = { source: from, url: from === "upload" ? undefined : sourceUrls[0], at: archivedOn ?? at };
  }
  const toConfirm = missing.map((m) => `Not found on their site: ${m}`);
  toConfirm.push(...staleNotes);
  if (archivedOn) toConfirm.unshift(`Read from the Internet Archive's copy of their site from ${archivedOn}, because the live site blocks automated reading. Confirm anything that may have changed since`);

  // Google Business Profile: plain facts only, flagged for the client to confirm.
  const key = getConfig().googlePlacesKey;
  let googlePlaceId: string | undefined;
  let hours: string[] = [];
  if (key && client.website) {
    try {
      const place = await lookupPlace(profile.shortName || client.businessName, client.website, key, f);
      if (place) {
        googlePlaceId = place.placeId;
        const g = { source: "google" as const, url: place.mapsUrl, at };
        if (!profile.phone && place.phone) { profile.phone = place.phone; facts.phone = g; toConfirm.push("Phone number taken from their Google listing"); }
        if (!profile.address?.street && place.address) { profile.address = { ...profile.address, ...place.address }; facts.address = g; toConfirm.push("Address taken from their Google listing"); }
        if (place.hours?.length) { hours = place.hours; facts.hours = g; toConfirm.push("Opening hours taken from their Google listing"); }
        for (const k of ["phone", "address"]) if (facts[k]?.source === "google") { const i = toConfirm.indexOf(`Not found on their site: ${k}`); if (i >= 0) toConfirm.splice(i, 1); }
      }
    } catch (e: any) {
      await logEvent(db, clientId, "GOOGLE_PLACES_FAILED", { error: String(e?.message ?? e).slice(0, 300) }, actor);
    }
  }

  // Their own words from the latest audit win over what the extractor guessed.
  const audit = await db.siteAudit.findFirst({ where: { clientId }, orderBy: { createdAt: "desc" } });
  const voice = (audit?.report as AuditReport | undefined)?.voice;
  const result = ClientProfileSchema.safeParse({
    ...profile,
    voice: { ...profile.voice, ...voice },
    hours, facts, googlePlaceId,
    source: { kind: from === "site" ? "crawl" : from, url: client.website ?? pages[0].url, pages: sourceUrls, at, v: RESEARCH_VERSION },
    toConfirm,
  });
  if (!result.success) {
    const what = result.error.issues.map((i) => i.path.join(".")).join(", ");
    await logEvent(db, clientId, "RESEARCH_FAILED", { website: client.website, from, error: `Read ${pages.length} pages from ${from} but couldn't find: ${what}` }, actor);
    return { status: "failed" as const, from, reason: `Read ${pages.length} pages (${from}) but couldn't find: ${what}`, outline: outlinePages(pages) };
  }
  const parsed = result.data;
  await db.client.update({ where: { id: clientId }, data: { profile: parsed as any } });
  const sources = [...new Set(Object.values(facts).map((x) => x.source))];
  await logEvent(db, clientId, "SITE_RESEARCHED", { pages: pages.length, found, missing, from, sources, archivedOn, uploaded: from === "upload" }, actor);
  return { status: "researched" as const, from, found, missing, pages: pages.length, sources, archivedOn };
}

export async function setClientWebsite(db: Db, clientId: string, raw: string, actor = "owner") {
  const website = normalizeWebsite(raw);
  if (!website) return { website: undefined, audited: false as const };
  await db.client.update({ where: { id: clientId }, data: { website } });
  await logEvent(db, clientId, "WEBSITE_SET", { website }, actor);
  try {
    await auditClientSite(db, clientId);
  } catch (e: any) {
    await logEvent(db, clientId, "SITE_AUDIT_FAILED", { website, error: String(e?.message ?? e).slice(0, 300) }, actor);
    const research = await researchClientSite(db, clientId, { actor }).catch(() => undefined);
    return { website, audited: false as const, error: String(e?.message ?? e), research };
  }
  // Then read the rest of their site for the design engine (a hand-written profile is kept).
  const research = await researchClientSite(db, clientId, { actor }).catch((e) => ({ status: "failed" as const, reason: String(e?.message ?? e) }));
  return { website, audited: true as const, research };
}

export async function setClientProfile(db: Db, clientId: string, profile: unknown, actor = "owner") {
  const parsed = ClientProfileSchema.parse(profile);
  // Carry the client's lead offer and headline over from their current site,
  // wherever research didn't already write them down.
  const audit = await db.siteAudit.findFirst({ where: { clientId }, orderBy: { createdAt: "desc" } });
  const found = (audit?.report as AuditReport | undefined)?.voice;
  if (found) parsed.voice = { ...found, ...parsed.voice };
  await db.client.update({ where: { id: clientId }, data: { profile: parsed as any } });
  await logEvent(db, clientId, "PROFILE_UPDATED", { services: parsed.serviceGroups.reduce((n, g) => n + g.groups.length, 0), team: parsed.team.length }, actor);
}

export async function requestAudit(db: Db, clientId: string) {
  await db.job.create({ data: { type: "AUDIT_SITE", payload: { clientId } } });
  await logEvent(db, clientId, "JOB_QUEUED", { type: "AUDIT_SITE" });
}

/**
 * Re-reads clients whose site was never read successfully (blocked, failed, or
 * saved before research existed), through the full chain. Runs after each
 * deploy so a new source helps clients already in the pipeline. Hand-written
 * profiles are left alone. Never throws.
 */
export async function researchPendingClients(db: Db, limit = 5) {
  const all = await db.client.findMany({
    where: { website: { not: null } },
    orderBy: { createdAt: "desc" }, take: 200,
    select: { id: true, businessName: true, profile: true, events: { where: { type: "SITE_RESEARCHED" }, take: 1, select: { id: true } } },
  });
  // Never read, or read by an older version of the reader (uploads are kept: we can't re-read those).
  const clients = all.filter((c) => {
    const p = parseProfile(c.profile);
    if (!p) return !c.events.length || c.profile == null;
    return p.source && ["crawl", "archive"].includes(p.source.kind) && (p.source.v ?? 1) < RESEARCH_VERSION;
  });
  const out: { client: string; status: string; from?: string; pages?: number; archivedOn?: string; missing?: string[]; reason?: string }[] = [];
  for (const c of clients) {
    if (out.length >= limit) break;
    const p = parseProfile(c.profile);
    if (p && (!p.source || p.source.kind === "manual")) continue;
    const r: any = await researchClientSite(db, c.id, { actor: "deploy" }).catch((e) => ({ status: "failed", reason: String(e?.message ?? e) }));
    out.push({ client: c.businessName, status: r.status, from: r.from, pages: r.pages, archivedOn: r.archivedOn, missing: r.missing, reason: r.reason?.slice(0, 400) });
    if (r.status === "researched") {
      const p = parseProfile((await db.client.findUnique({ where: { id: c.id }, select: { profile: true } }))?.profile);
      if (p) { const j = JSON.stringify(p); for (let i = 0; i * 1500 < j.length; i++) console.log(`[research:profile-json ${i}] ${j.slice(i * 1500, (i + 1) * 1500)}`); }
      if (p) console.log(`[research:profile] ${JSON.stringify({ name: p.shortName, industry: p.industry, phone: p.phone, city: p.address.city, offerings: p.serviceGroups.flatMap((g) => g.groups.map((x) => x.name)), team: p.team.map((m) => `${m.name} (${m.role})`).slice(0, 12), testimonials: p.testimonials.length, photos: p.photos.length, logo: p.brand?.logo, color: p.brand?.color, headline: p.tagline ?? p.voice?.headline, about: p.about[0]?.slice(0, 160), toConfirm: p.toConfirm })}`);
    }
    if (r.outline) for (const o of r.outline) console.log(`[research:outline] ${JSON.stringify(o)}`);
  }
  return out;
}
