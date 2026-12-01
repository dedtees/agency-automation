// Loads one real client from a case-studies/<client>/ folder and runs the
// pipeline up to the owner's approval: intake, site audit (saved snapshot
// unless live), researched profile, concepts. Used by `npm run case-study`
// and by the admin's "Load case study" button. Nothing is sent to anyone.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "../core/db";
import { runImport } from "../intake/importer";
import { runDueJobs } from "../jobs/queue";
import { loadSnapshot } from "../research/snapshotFile";
import { getConfig } from "../core/config";
import { providers } from "../integrations/registry";
import { transition } from "../pipeline/engine";
import { approveConcepts, requestConcepts } from "./concepts";
import { auditClientSite, setClientProfile } from "./research";

/** Case studies that ship with the app (folders under case-studies/). */
export const CASE_STUDIES = [{ slug: "central-jersey-law", label: "Central Jersey Law (Savo Schalk)" }] as const;

export function caseStudyDir(slug: string) {
  if (!CASE_STUDIES.some((c) => c.slug === slug)) throw new Error(`Unknown case study: ${slug}`);
  return join(process.cwd(), "case-studies", slug);
}

export async function runCaseStudy(db: Db, dir: string, opts: { live?: boolean; approve?: boolean; actor?: string } = {}) {
  const actor = opts.actor ?? "case-study";
  if (!existsSync(join(dir, "client.json"))) throw new Error(`No client.json in ${dir}`);
  const records = JSON.parse(readFileSync(join(dir, "client.json"), "utf8"));
  const imp = await runImport(db, "manual", { records });
  const client = await db.client.findFirstOrThrow({ where: { website: records[0].website }, orderBy: { createdAt: "desc" } });

  const audit = await auditClientSite(db, client.id, opts.live ? undefined : loadSnapshot(join(dir, "snapshot")));
  await setClientProfile(db, client.id, JSON.parse(readFileSync(join(dir, "profile.json"), "utf8")), "research");

  const stage = async () => (await db.client.findUniqueOrThrow({ where: { id: client.id } })).stage;
  // A demo client may already be further along (invited, favorite picked); reloading starts its review over.
  await transition(db, client.id, "CASE_STUDY_RESET", { actor, allowNoop: true });
  if (["NEW", "CONCEPTS_IN_REVIEW"].includes(await stage())) {
    await requestConcepts(db, client.id, actor, "researched");
    await runDueJobs(db);
  }
  if (opts.approve && (await stage()) === "CONCEPTS_IN_REVIEW") await approveConcepts(db, client.id, "owner");

  const concepts = await db.concept.findMany({
    where: { clientId: client.id, status: { in: ["DRAFT", "APPROVED"] } },
    include: { sections: { orderBy: { position: "asc" } } },
    orderBy: { createdAt: "asc" },
  });
  const invite = await db.outboundMessage.findFirst({ where: { clientId: client.id, kind: "PORTAL_INVITE" }, orderBy: { createdAt: "desc" } });
  return { client, imported: imp, audit, concepts, invite, portalUrl: invite ? portalUrlFrom(invite.body) : undefined, stage: await stage() };
}

/** The portal link inside a drafted invite email. */
export function portalUrlFrom(body: string) {
  return body.match(/https?:\/\/\S+\/p\/[\w-]+/)?.[0];
}

/**
 * Brings an already-loaded case study up to date after the concept directions
 * change in code (run on every deploy by scripts/refresh-case-studies.ts).
 * Regenerates only when the client's current concepts (names or section copy)
 * differ from what the generator now produces, keeps it approved if it was, and never touches a
 * client that has paid. Nothing is sent: a fresh invite is only drafted.
 */
export async function refreshCaseStudy(db: Db, slug: string) {
  const records = JSON.parse(readFileSync(join(caseStudyDir(slug), "client.json"), "utf8"));
  const client = await db.client.findFirst({ where: { website: records[0].website }, orderBy: { createdAt: "desc" } });
  if (!client) return { slug, status: "not-loaded" as const };
  const locked = ["PAID", "FULFILLING", "DELIVERED", "LOST"].includes(client.stage);
  // Copy edits in profile.json (wording, lead offer) count as changes too.
  if (!locked) await setClientProfile(db, client.id, JSON.parse(readFileSync(join(caseStudyDir(slug), "profile.json"), "utf8")), "deploy");
  const fresh = await db.client.findUniqueOrThrow({ where: { id: client.id } });
  const drafts = await providers.concepts("researched").generate(fresh as any, getConfig().conceptsPerClient);
  const active = await db.concept.findMany({
    where: { clientId: client.id, status: { in: ["DRAFT", "APPROVED"] } },
    include: { sections: { orderBy: { position: "asc" } } },
    orderBy: { createdAt: "asc" },
  });
  const current = active.map((c) => c.name);
  const sig = (cs: { name: string; sections: { kind: string; title: string; content?: unknown }[] }[]) =>
    stable(cs.map((c) => [c.name, c.sections.map((s) => [s.kind, s.title, s.content ?? null])]));
  if (sig(active) === sig(drafts as any)) return { slug, status: "current" as const, concepts: current };
  if (locked) return { slug, status: "locked" as const, stage: client.stage, concepts: current };

  const wasApproved = active.some((c) => c.status === "APPROVED");
  await transition(db, client.id, "CASE_STUDY_RESET", { actor: "deploy", allowNoop: true });
  const reset = await db.client.findUniqueOrThrow({ where: { id: client.id } });
  if (["NEW", "CONCEPTS_IN_REVIEW"].includes(reset.stage)) {
    await requestConcepts(db, client.id, "deploy", "researched");
    await runDueJobs(db);
  }
  const after = await db.client.findUniqueOrThrow({ where: { id: client.id } });
  if (wasApproved && after.stage === "CONCEPTS_IN_REVIEW") await approveConcepts(db, client.id, "deploy");
  const now = await db.concept.findMany({ where: { clientId: client.id, status: { in: ["DRAFT", "APPROVED"] } }, orderBy: { createdAt: "asc" } });
  return { slug, status: "refreshed" as const, from: current, concepts: now.map((c) => `${c.name} (${c.status.toLowerCase()})`) };
}

/** JSON with sorted keys and undefined dropped, so stored jsonb compares equal to fresh drafts. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => stable(x ?? null)).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v).sort().filter((k) => (v as any)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable((v as any)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
