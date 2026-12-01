// Private client portal: one unguessable link per client. We store only a hash.
import { createHash, randomBytes } from "node:crypto";
import { getConfig } from "../core/config";
import type { Db } from "../core/db";
import { FeedbackInputSchema, type FeedbackInput, type SectionVerdict } from "../core/types";
import { logEvent, transition } from "../pipeline/engine";

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export async function createPortalLink(db: Db, clientId: string, opts: { expiresAt?: Date } = {}) {
  const token = randomBytes(24).toString("base64url");
  const expiresAt = opts.expiresAt ?? new Date(Date.now() + getConfig().portalLinkDays * 86_400_000);
  await db.portalAccess.create({ data: { clientId, tokenHash: hash(token), expiresAt } });
  return { token, url: `${getConfig().appUrl}/p/${token}`, expiresAt };
}

export class PortalAccessError extends Error {}

export async function resolvePortal(db: Db, token: string) {
  const access = await db.portalAccess.findUnique({ where: { tokenHash: hash(token) } });
  if (!access || access.revokedAt || access.expiresAt < new Date()) throw new PortalAccessError("This link is invalid or has expired.");
  return access;
}

/** Everything the portal page needs. Only APPROVED concepts are ever shown. */
export async function loadPortal(db: Db, token: string, opts: { preview?: boolean } = {}) {
  const access = await resolvePortal(db, token);
  const client = await db.client.findUniqueOrThrow({
    where: { id: access.clientId },
    include: {
      concepts: { where: { status: "APPROVED" }, include: { sections: { orderBy: { position: "asc" } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      feedback: true,
      orders: { orderBy: { createdAt: "desc" } },
    },
  });
  if (opts.preview) return { ...client, access }; // owner looking: don't log it as client activity
  if (!access.lastViewedAt) {
    await logEvent(db, client.id, "PORTAL_FIRST_VIEW");
    await transition(db, client.id, "PORTAL_ACTIVITY", { actor: "client", allowNoop: true });
  }
  await db.portalAccess.update({ where: { id: access.id }, data: { lastViewedAt: new Date(), viewCount: { increment: 1 } } });
  return { ...client, access };
}

export async function submitFeedback(db: Db, token: string, input: FeedbackInput) {
  const { clientId } = await resolvePortal(db, token);
  const f = FeedbackInputSchema.parse(input);
  const concept = await db.concept.findFirst({ where: { id: f.conceptId, clientId, status: "APPROVED" } });
  if (!concept) throw new PortalAccessError("Unknown concept");
  if (f.sectionId) {
    const ok = await db.section.findFirst({ where: { id: f.sectionId, conceptId: concept.id } });
    if (!ok) throw new PortalAccessError("Unknown section");
  }
  const sectionId = f.sectionId ?? null;
  const target = sectionId ? null : f.target ?? null;
  // Prisma can't upsert on a compound unique containing NULL, so do it by hand.
  const existing = await db.feedback.findFirst({ where: { clientId, conceptId: concept.id, sectionId, target } });
  const data = { rating: f.rating ?? null, verdict: f.verdict ?? null, comment: f.comment?.trim() || null, ...(target ? { targetLabel: f.targetLabel ?? target } : {}) };
  const saved = existing
    ? await db.feedback.update({ where: { id: existing.id }, data })
    : await db.feedback.create({ data: { clientId, conceptId: concept.id, sectionId, target, ...data } });
  await transition(db, clientId, "PORTAL_ACTIVITY", { actor: "client", allowNoop: true });
  return saved;
}

export async function chooseFavorite(db: Db, token: string, conceptId: string) {
  const { clientId } = await resolvePortal(db, token);
  const concept = await db.concept.findFirst({ where: { id: conceptId, clientId, status: "APPROVED" } });
  if (!concept) throw new PortalAccessError("Unknown concept");
  await db.client.update({ where: { id: clientId }, data: { favoriteConceptId: conceptId } });
  await transition(db, clientId, "FAVORITE_CHOSEN", { actor: "client", data: { conceptId } });
}

/** Per-section summary for Eric: average rating and comments across concepts. */
export async function feedbackSummary(db: Db, clientId: string) {
  const concepts = await db.concept.findMany({
    where: { clientId, status: "APPROVED" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { sections: { orderBy: { position: "asc" }, include: { feedback: true } }, feedback: { where: { sectionId: null }, orderBy: { createdAt: "asc" } } },
  });
  return concepts.map((c) => ({
    concept: c.name,
    overall: c.feedback.find((f) => !f.target) ?? null,
    /** Ticks on parts of the preview site that aren't one of the concept's sections. */
    site: c.feedback.filter((f) => f.target && (f.verdict || f.comment)).map((f) => ({ section: f.targetLabel ?? f.target!, verdict: (f.verdict ?? null) as SectionVerdict | null, comment: f.comment })),
    sections: c.sections.map((s) => ({ section: s.title, kind: s.kind, rating: s.feedback[0]?.rating ?? null, verdict: (s.feedback[0]?.verdict ?? null) as SectionVerdict | null, comment: s.feedback[0]?.comment ?? null })),
    approved: c.sections.filter((s) => s.feedback[0]?.verdict === "APPROVED").length,
    changes: c.sections.filter((s) => s.feedback[0]?.verdict === "CHANGES").length,
    total: c.sections.length,
  }));
}

/** Every "needs changes" the client left, by concept, for the custom-build quote and for Eric. */
export async function changeRequests(db: Db, clientId: string) {
  const rows = await db.feedback.findMany({
    where: { clientId, verdict: "CHANGES", concept: { status: "APPROVED" } },
    include: { section: true, concept: true }, orderBy: { updatedAt: "asc" },
  });
  return rows.map((r) => ({ concept: r.concept.name, conceptId: r.conceptId, section: r.section?.title ?? r.targetLabel ?? "Overall", comment: r.comment ?? "" }));
}

/** Gives the client's newest live link (and the links sharing its expiry) more time. Owner action. */
export async function extendPortalLinks(db: Db, clientId: string, days: number) {
  const live = await db.portalAccess.findMany({ where: { clientId, revokedAt: null } });
  if (!live.length) return null;
  const base = new Date(Math.max(Date.now(), ...live.map((a) => +a.expiresAt)));
  const expiresAt = new Date(base.getTime() + days * 86_400_000);
  await db.portalAccess.updateMany({ where: { clientId, revokedAt: null }, data: { expiresAt } });
  await logEvent(db, clientId, "PORTAL_LINK_EXTENDED", { days, expiresAt: expiresAt.toISOString() }, "owner");
  return expiresAt;
}

/** Turns off every link the client has (e.g. a link that's been passed around). Owner action. */
export async function revokePortalLinks(db: Db, clientId: string) {
  const { count } = await db.portalAccess.updateMany({ where: { clientId, revokedAt: null }, data: { revokedAt: new Date() } });
  await logEvent(db, clientId, "PORTAL_LINKS_REVOKED", { count }, "owner");
  return count;
}
