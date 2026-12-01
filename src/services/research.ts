// Research step: audit the client's current site and keep what we learn about
// the business. Runs before concepts so they can be written from real facts.
// Neither step changes the pipeline stage; both are logged.
import type { Db } from "../core/db";
import { logEvent } from "../pipeline/engine";
import { analyzeSnapshot, fetchSnapshot, type AuditReport, type SiteSnapshot } from "../research/audit";
import { ClientProfileSchema, parseProfile } from "../research/profile";
import { crawlSite, SiteBlockedError } from "../research/crawl";
import { extractProfile, type Page } from "../research/extract";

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
/**
 * Reads the client's site into their profile (the design engine's content):
 * crawled live, or from pages the owner saved in their browser and uploaded
 * when the site blocks automated reading. A hand-written profile is never
 * replaced. Returns what was found and missed, or why it couldn't read the site.
 */
export async function researchClientSite(db: Db, clientId: string, opts: { pages?: Page[]; actor?: string; force?: boolean } = {}) {
  const actor = opts.actor ?? "owner";
  const client = await db.client.findUniqueOrThrow({ where: { id: clientId } });
  const current = parseProfile(client.profile);
  if (current && (!current.source || current.source.kind === "manual") && !opts.force) {
    return { status: "kept" as const, reason: "This client has a hand-written profile." };
  }
  let pages = opts.pages;
  if (!pages?.length) {
    if (!client.website) return { status: "failed" as const, reason: "No website on file." };
    try {
      pages = await crawlSite(client.website);
    } catch (e: any) {
      const blocked = e instanceof SiteBlockedError;
      await logEvent(db, clientId, blocked ? "RESEARCH_BLOCKED" : "RESEARCH_FAILED", { website: client.website, error: String(e?.message ?? e).slice(0, 300) }, actor);
      return { status: blocked ? ("blocked" as const) : ("failed" as const), reason: String(e?.message ?? e) };
    }
  }
  const { profile, found, missing } = extractProfile(pages);
  // Their own words from the latest audit win over what the extractor guessed.
  const audit = await db.siteAudit.findFirst({ where: { clientId }, orderBy: { createdAt: "desc" } });
  const voice = (audit?.report as AuditReport | undefined)?.voice;
  const parsed = ClientProfileSchema.parse({
    ...profile,
    voice: { ...profile.voice, ...voice },
    source: { kind: "crawl", url: pages[0].url, pages: pages.map((p) => p.url), at: new Date().toISOString() },
    toConfirm: missing.map((m) => `Not found on their site: ${m}`),
  });
  await db.client.update({ where: { id: clientId }, data: { profile: parsed as any } });
  await logEvent(db, clientId, "SITE_RESEARCHED", { pages: pages.length, found, missing, uploaded: !!opts.pages?.length }, actor);
  return { status: "researched" as const, found, missing, pages: pages.length };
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
