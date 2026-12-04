// Outreach: the emails that bring a client to their design options, written
// for who they are, and the follow-ups when they haven't looked yet.
//
//   1. Invite (drafted when Eric approves the concepts)
//   2. Follow-up, FOLLOW_UP_1_DAYS after the invite went out, if they haven't opened the link
//   3. Last note, FOLLOW_UP_2_DAYS after the invite, if they still haven't
//
// Every one is drafted into the Outbox and waits for Eric's approval; nothing
// here sends anything. The sequence stops as soon as they open their link,
// unsubscribe, or move on (pick a favorite, buy, go on hold).
//
// CAN-SPAM: every marketing email carries the agency's name and postal
// address, says why they're getting it, and has a working unsubscribe link
// (plus one-click List-Unsubscribe headers where the email provider allows).
// The footer is added at send time, so editing a draft can't remove it.
// Subjects describe what's actually in the email.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getConfig } from "../core/config";
import type { Db } from "../core/db";
import type { AuditReport } from "../research/audit";
import { parseProfile } from "../research/profile";
import { logEvent } from "../pipeline/engine";

type ClientRow = NonNullable<Awaited<ReturnType<Db["client"]["findUnique"]>>>;

// ---- unsubscribe links ------------------------------------------------------

/**
 * Unsubscribe links must keep working (CAN-SPAM), so they never depend on a setting
 * that might be missing: DOWNLOAD_SIGNING_SECRET when set, else a key derived from
 * the database URL (secret, and stable for the life of the database).
 */
function secret() {
  const s = getConfig().downloadSigningSecret ?? (process.env.DATABASE_URL ? createHash("sha256").update(`unsubscribe:${process.env.DATABASE_URL}`).digest("hex") : undefined);
  if (!s) throw new Error("DOWNLOAD_SIGNING_SECRET is not set");
  return s;
}
const sign = (clientId: string) => createHmac("sha256", secret()).update(`unsubscribe\n${clientId}`).digest("base64url").slice(0, 32);

/** A permanent, unguessable unsubscribe link for this client (CAN-SPAM: must work for at least 30 days). */
export function unsubscribeUrl(clientId: string) {
  return `${getConfig().appUrl}/u/${clientId}.${sign(clientId)}`;
}

/** The client ID in a valid unsubscribe token, else null. */
export function verifyUnsubscribe(token: string): string | null {
  const [id, sig] = token.split(".");
  if (!id || !sig || !/^[\w-]+$/.test(id)) return null;
  const want = Buffer.from(sign(id)), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

export async function unsubscribe(db: Db, clientId: string, via = "link") {
  const c = await db.client.findUnique({ where: { id: clientId } });
  if (!c) return null;
  if (!c.unsubscribedAt) {
    await db.client.update({ where: { id: clientId }, data: { unsubscribedAt: new Date() } });
    // Drafts waiting for approval would only be suppressed at send time; withdraw them now so the Outbox is honest.
    await db.outboundMessage.updateMany({ where: { clientId, status: "PENDING_APPROVAL", kind: { in: ["PORTAL_INVITE", "REMINDER", "FOLLOW_UP"] } }, data: { status: "REJECTED", error: "Client unsubscribed" } });
    await logEvent(db, clientId, "UNSUBSCRIBED", { via }, "client");
  }
  return c;
}

// ---- the footer every marketing email gets ----------------------------------

export function complianceFooter(client: { id: string; businessName: string }) {
  const cfg = getConfig();
  if (!cfg.agencyPostalAddress) throw new Error("Set AGENCY_POSTAL_ADDRESS (the agency's mailing address) before sending marketing email. CAN-SPAM requires it.");
  return [
    "",
    "--",
    `${cfg.agencyName} · ${cfg.agencyPostalAddress}`,
    `You're getting this because we designed a website for ${client.businessName}. This is a promotional email from ${cfg.agencyName}.`,
    `Don't want to hear from us? Unsubscribe here: ${unsubscribeUrl(client.id)}`,
  ].join("\n");
}

/** Headers for one-click unsubscribe in Gmail and Yahoo (RFC 8058), for providers that let us set them. */
export function unsubscribeHeaders(clientId: string) {
  return { "List-Unsubscribe": `<${unsubscribeUrl(clientId)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

// ---- what we say ------------------------------------------------------------

/** New business (found with no website) or an existing client with a site we can improve. */
export function audienceOf(client: ClientRow): "no-website" | "has-website" {
  const p = parseProfile(client.profile);
  return client.website || (p?.source && p.source.kind !== "google") ? "has-website" : "no-website";
}

const firstName = (c: ClientRow) => c.contactName?.trim().split(/\s+/)[0] || "there";
const fmtDate = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/New_York" });

/** The two problems on their current site most worth fixing, in plain words, from the latest audit. */
async function siteIssues(db: Db, clientId: string) {
  const audit = await db.siteAudit.findFirst({ where: { clientId }, orderBy: { createdAt: "desc" } });
  const r = audit?.report as AuditReport | undefined;
  if (!r) return [];
  const rank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  return [...r.findings].sort((a, b) => rank[a.severity] - rank[b.severity]).filter((f) => f.severity !== "low").slice(0, 2).map((f) => f.title);
}

const NUM = ["", "one", "two", "three", "four", "five"];
/** How many designs the client will see (the approved ones). */
// (Drafted before any are approved, as in tests, it falls back to the house default of three.)
const designCount = async (db: Db, clientId: string) => (await db.concept.count({ where: { clientId, status: "APPROVED" } })) || 3;

/** Step 1: the invite with their private link. */
export async function writeInvite(db: Db, client: ClientRow, link: { url: string; expiresAt: Date }) {
  const cfg = getConfig();
  const p = parseProfile(client.profile);
  const trade = (p?.industry ?? client.industry ?? "business").toLowerCase();
  const town = client.city ?? p?.address.city;
  const until = fmtDate(link.expiresAt);
  const n = await designCount(db, client.id);
  const one = n <= 1, count = NUM[n] ?? String(n);
  if (audienceOf(client) === "no-website") {
    return {
      subject: `Website designs for ${client.businessName}`,
      body: [
        `Hi ${firstName(client)},`,
        ``,
        `When someone in ${town ?? "your area"} searches for a ${trade}, the businesses with a website tend to get the call. ${client.businessName} doesn't have a site of its own yet, so we designed ${one ? "a website for you" : `${count} options for you`}, built from your Google listing.`,
        ``,
        `Have a look here (a private link, just for you, open until ${until}):`,
        link.url,
        ``,
        `${one ? "Tick the parts you like and tell us what you'd change. If it feels right, we can" : "Tick the parts you like, tell us what you'd change, and pick a favorite. If one feels right, we can"} hand you the WordPress theme, or take care of everything: domain, hosting and setup, so you're live in about a week.`,
        ``,
        `${cfg.agencyName}`,
      ].join("\n"),
    };
  }
  const issues = await siteIssues(db, client.id);
  return {
    subject: one ? `${client.businessName}: an idea for a new website` : `${client.businessName}: ${count} ideas for a new website`,
    body: [
      `Hi ${firstName(client)},`,
      ``,
      `We took a fresh look at ${client.businessName}'s website and designed ${one ? "a new direction" : `${count} new directions`} for it, using your own services, team and wording.`,
      ...(issues.length ? [``, `While we were at it, we noticed a couple of things worth fixing on the current site:`, ...issues.map((i) => `  • ${i}`)] : []),
      ``,
      `${one ? "Here it is" : "Here they are"} (a private link, just for you, open until ${until}):`,
      link.url,
      ``,
      `Approve the sections you like and flag anything you'd change. From there we can hand over the WordPress theme, or build it out properly: the full site, polished, moved over and looked after.`,
      ``,
      `${cfg.agencyName}`,
    ].join("\n"),
  };
}

/** Steps 2 and 3. */
export function writeFollowUp(client: ClientRow, step: 2 | 3, link: { url: string; expiresAt: Date }, designs = 3) {
  const cfg = getConfig();
  const until = fmtDate(link.expiresAt);
  if (step === 2) {
    return {
      subject: `Re: Website designs for ${client.businessName}`,
      body: [
        `Hi ${firstName(client)},`,
        ``,
        designs <= 1 ? `Just making sure this didn't get buried. The website design we made for ${client.businessName} is here:` : `Just making sure this didn't get buried. The ${NUM[designs] ?? designs} designs we made for ${client.businessName} are here:`,
        link.url,
        ``,
        `It takes about two minutes to look through ${designs <= 1 ? "it" : "them"}. Even a quick "not for us" helps.`,
        ``,
        `${cfg.agencyName}`,
      ].join("\n"),
    };
  }
  return {
    subject: `Your ${client.businessName} ${designs <= 1 ? "design is" : "designs are"} open until ${until}`,
    body: [
      `Hi ${firstName(client)},`,
      ``,
      `Last note from us on this. Your private link to the ${client.businessName} ${designs <= 1 ? "design" : "designs"} stays open until ${until}, then we archive ${designs <= 1 ? "it" : "them"}:`,
      link.url,
      ``,
      `If the timing isn't right, no problem. Just reply and we'll leave it there.`,
      ``,
      `${cfg.agencyName}`,
    ].join("\n"),
  };
}

// ---- follow-ups ---------------------------------------------------------------

/**
 * Drafts the next follow-up for each invited client who hasn't opened their
 * link yet (Vercel Cron, every minute; cheap when there's nothing to do).
 * Drafts wait in the Outbox for approval like everything else.
 */
export async function draftDueFollowUps(db: Db, now = new Date()) {
  const [d2, d3] = getConfig().followUpDays;
  const { createPortalLink } = await import("./portal");
  const invites = await db.outboundMessage.findMany({
    where: { kind: "PORTAL_INVITE", status: "SENT", sentAt: { lte: new Date(now.getTime() - d2 * 86_400_000) }, client: { stage: "INVITED", unsubscribedAt: null, email: { not: null } } },
    include: { client: { include: { portal: true, messages: { where: { kind: "FOLLOW_UP" } } } } },
  });
  let drafted = 0;
  for (const inv of invites) {
    const c = inv.client;
    if (c.portal.some((a) => a.lastViewedAt)) continue; // they've looked: the sequence is done
    const steps = new Set(c.messages.map((m) => m.step));
    const days = (now.getTime() - inv.sentAt!.getTime()) / 86_400_000;
    const step: 2 | 3 | null = !steps.has(2) ? 2 : !steps.has(3) && days >= d3 ? 3 : null;
    if (!step) continue;
    // Step 3 only once step 2 actually went out (or Eric rejected it), never two drafts at once.
    if (c.messages.some((m) => m.status === "PENDING_APPROVAL" || m.status === "APPROVED")) continue;
    // A fresh link from the same expiry as the live one, so the dates in the emails agree.
    const live = c.portal.filter((a) => !a.revokedAt && a.expiresAt > now).sort((a, b) => +b.expiresAt - +a.expiresAt)[0];
    if (!live) continue; // the link expired: nothing to follow up on
    const link = await createPortalLink(db, c.id, { expiresAt: live.expiresAt });
    const { subject, body } = writeFollowUp(c, step, link, await designCount(db, c.id));
    await db.outboundMessage.create({ data: { clientId: c.id, kind: "FOLLOW_UP", step, toEmail: c.email!, subject, body, status: "PENDING_APPROVAL" } });
    await logEvent(db, c.id, "FOLLOW_UP_DRAFTED", { step });
    drafted++;
  }
  return drafted;
}
