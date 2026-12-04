import { getConfig } from "../core/config";
import type { Db } from "../core/db";
import { providers } from "../integrations/registry";
import { logEvent, transition } from "../pipeline/engine";
import type { SiteVoice } from "../research/voice";

/** Generate concepts for a client (run by the worker via the GENERATE_CONCEPTS job). */
/** `approve`: a lead schedule set to "ready" approves the designs itself, so the invite is drafted straight away. */
export async function generateConcepts(db: Db, clientId: string, generator?: string, opts: { approve?: boolean; count?: number } = {}) {
  const client = await db.client.findUniqueOrThrow({ where: { id: clientId } });
  const gen = providers.concepts(generator);
  const builder = providers.templates();
  const audit = await db.siteAudit.findFirst({ where: { clientId }, orderBy: { createdAt: "desc" } });
  const voice = (audit?.report as { voice?: SiteVoice } | undefined)?.voice;
  const drafts = await gen.generate({ ...client, voice }, opts.count ?? getConfig().conceptsPerClient);

  // Regeneration replaces earlier concepts. Approved ones are replaced too: this only
  // runs before the invite goes out (see REQUEST_CONCEPTS), so the client hasn't seen them.
  // An invite still waiting for approval would point at the old set, so it is withdrawn.
  await db.concept.updateMany({ where: { clientId, status: { in: ["DRAFT", "APPROVED"] } }, data: { status: "ARCHIVED" } });
  await db.outboundMessage.updateMany({ where: { clientId, kind: "PORTAL_INVITE", status: "PENDING_APPROVAL" }, data: { status: "REJECTED" } });

  for (const d of drafts) {
    const concept = await db.concept.create({
      data: {
        clientId, name: d.name, templateKey: d.templateKey, styleDirection: d.styleDirection,
        palette: d.palette, generator: gen.id,
        sections: { create: d.sections.map((s, i) => ({ kind: s.kind, title: s.title, position: i, content: s.content as any, previewAnchor: s.kind.toLowerCase() })) },
      },
      include: { sections: true, client: true },
    });
    const built = await builder.build(concept);
    await db.concept.update({ where: { id: concept.id }, data: built });
  }
  await transition(db, clientId, "CONCEPTS_GENERATED", { data: { count: drafts.length, generator: gen.id } });

  if (!getConfig().conceptsRequireApproval) await approveConcepts(db, clientId, "auto");
  else if (opts.approve) await approveConcepts(db, clientId, "schedule");
}

/** Eric approves the concepts to show (or all drafts if none given). Drafts the invite email. */
export async function approveConcepts(db: Db, clientId: string, actor = "owner", conceptIds?: string[]) {
  const where = { clientId, status: "DRAFT", ...(conceptIds ? { id: { in: conceptIds } } : {}) };
  const { count } = await db.concept.updateMany({ where, data: { status: "APPROVED" } });
  if (!count) throw new Error("No draft concepts to approve");
  if (conceptIds) await db.concept.updateMany({ where: { clientId, status: "DRAFT" }, data: { status: "REJECTED" } });
  await transition(db, clientId, "CONCEPTS_APPROVED", { actor, data: { count } });
  const { draftPortalInvite } = await import("./outreach");
  await draftPortalInvite(db, clientId);
}

/** `generator` overrides CONCEPT_PROVIDER for this one request (case studies always use "researched"). */
export async function requestConcepts(db: Db, clientId: string, actor = "owner", generator?: string, opts: { approve?: boolean; count?: number } = {}) {
  await transition(db, clientId, "REQUEST_CONCEPTS", { actor });
  await db.job.create({ data: { type: "GENERATE_CONCEPTS", payload: { clientId, ...(generator ? { generator } : {}), ...(opts.approve ? { approve: true } : {}), ...(opts.count ? { count: opts.count } : {}) } } });
  await logEvent(db, clientId, "JOB_QUEUED", { type: "GENERATE_CONCEPTS" });
}
