"use server";
// Owner actions from the admin dashboard.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/core/db";
import { runImport } from "@/intake/importer";
import { runDueJobs } from "@/jobs/queue";
import { approveConcepts, requestConcepts } from "@/services/concepts";
import { approveMessage, rejectMessage } from "@/services/outreach";
import { transition } from "@/pipeline/engine";
import { createPortalLink } from "@/services/portal";
import { SAMPLE_DISCORD_CSV, SAMPLE_QUICKBOOKS_CSV } from "@/samples";
import { caseStudyDir, runCaseStudy } from "@/services/caseStudy";
import { normalizeWebsite, researchClientSite, setClientWebsite } from "@/services/research";

export async function importFileAction(form: FormData) {
  const file = form.get("file") as File | null;
  const source = String(form.get("source"));
  if (!file || !file.size) throw new Error("Choose a file");
  await runImport(db, source, { fileName: file.name, data: Buffer.from(await file.arrayBuffer()) });
  revalidatePath("/admin");
}

export async function addClientAction(form: FormData) {
  const { website, ...rec } = Object.fromEntries([...form.entries()].filter(([k, v]) => !k.startsWith("$") && String(v).trim()).map(([k, v]) => [k, String(v).trim()]));
  if (website) normalizeWebsite(website); // reject a typo before anything is saved
  await runImport(db, "manual", { records: [rec] });
  if (website) {
    // The record the import just created or matched (by email, else by name).
    const client = await db.client.findFirst({
      where: rec.email ? { email: rec.email } : { businessName: { equals: rec.businessName, mode: "insensitive" } },
      orderBy: { updatedAt: "desc" },
    });
    if (client) await setClientWebsite(db, client.id, website);
  }
  revalidatePath("/admin");
}

/** Reads the client's site again into their profile (never replaces a hand-written one). */
export async function researchSiteAction(clientId: string) {
  await researchClientSite(db, clientId);
  revalidatePath(`/admin/clients/${clientId}`);
}

/**
 * Pages the owner saved from their browser, for sites that block automated
 * reading. The first file is taken as the home page; each page's own address
 * comes from the canonical/og:url tag a browser keeps when saving, else the
 * client's website.
 */
export async function uploadSitePagesAction(clientId: string, form: FormData) {
  const client = await db.client.findUniqueOrThrow({ where: { id: clientId } });
  const files = form.getAll("pages").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 20);
  if (!files.length) throw new Error("Choose the saved .html pages to upload");
  const base = client.website ?? "https://example.com/";
  const pages = await Promise.all(files.map(async (f) => {
    const html = (await f.text()).slice(0, 3_000_000);
    const url = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)/i)?.[1]
      ?? html.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)/i)?.[1]
      ?? html.match(/<!-- saved from url=\(\d+\)(\S+) -->/i)?.[1]
      ?? new URL(f.name.replace(/\.html?$/i, "").replace(/[^\w-]+/g, "-"), base).href;
    return { url, html };
  }));
  await researchClientSite(db, clientId, { pages, force: false });
  revalidatePath(`/admin/clients/${clientId}`);
}

/** Saves (or corrects) the client's current website and re-audits it. Leaves the stage alone. */
export async function setWebsiteAction(clientId: string, form: FormData) {
  await setClientWebsite(db, clientId, String(form.get("website") ?? ""));
  revalidatePath(`/admin/clients/${clientId}`);
}

export async function requestConceptsAction(clientId: string) {
  await requestConcepts(db, clientId);
  await runDueJobs(db); // dev convenience; in production the worker picks it up
  revalidatePath(`/admin/clients/${clientId}`);
  revalidatePath("/admin"); // also started from the dashboard's queue
}

export async function approveConceptsAction(clientId: string, form: FormData) {
  const ids = form.getAll("conceptId").map(String);
  await approveConcepts(db, clientId, "owner", ids.length ? ids : undefined);
  revalidatePath(`/admin/clients/${clientId}`);
}

export async function approveMessageAction(id: string, form: FormData) {
  await approveMessage(db, id, "owner", { subject: String(form.get("subject")), body: String(form.get("body")) });
  await runDueJobs(db);
  revalidatePath("/admin/outbox");
}

export async function rejectMessageAction(id: string) {
  await rejectMessage(db, id);
  revalidatePath("/admin/outbox");
}

export async function holdClientAction(clientId: string) {
  await transition(db, clientId, "HOLD", { actor: "owner" });
  revalidatePath(`/admin/clients/${clientId}`);
}

export async function runJobsAction() {
  await runDueJobs(db);
  revalidatePath("/admin");
}

/** Loads a few fictional clients so the prototype has something to click through. */
export async function loadSampleDataAction() {
  await runImport(db, "discord_sheet", { fileName: "sample-discord.csv", data: SAMPLE_DISCORD_CSV });
  await runImport(db, "quickbooks_csv", { fileName: "sample-quickbooks.csv", data: SAMPLE_QUICKBOOKS_CSV });
  revalidatePath("/admin");
}

/** Opens the client's portal as the client sees it, without counting as client activity. */
export async function viewAsClientAction(clientId: string) {
  const { token } = await createPortalLink(db, clientId);
  redirect(`/p/${token}?preview=1`);
}

/** Loads a real client from case-studies/<slug> (intake, audit, profile, concepts) and opens it.
 * Stops at the approval gate: the owner approves the concepts before the client can see them. */
export async function loadCaseStudyAction(slug: string) {
  const { client } = await runCaseStudy(db, caseStudyDir(slug), { actor: "owner" });
  revalidatePath("/admin");
  redirect(`/admin/clients/${client.id}`);
}

// ---- Leads: businesses with no website, from Google Places ------------------

export async function createLeadSearchAction(form: FormData) {
  const { createLeadSearch, runLeadSearch } = await import("@/services/leads");
  const { criteriaFromForm } = await import("@/intake/leadCriteria");
  let search;
  try {
    search = await createLeadSearch(db, {
      industry: String(form.get("industry") ?? ""), town: String(form.get("town") ?? ""),
      repeatDays: form.get("repeat") ? 7 : null, criteria: criteriaFromForm(form),
    });
  } catch (e: any) {
    redirect(`/admin/leads?problem=${encodeURIComponent(String(e?.message ?? e).slice(0, 200))}#quick`);
  }
  await runLeadSearch(db, search.id).catch(() => undefined); // a failure is saved on the search and shown
  revalidatePath("/admin/leads");
}

export async function rerunLeadSearchAction(searchId: string) {
  const { runLeadSearch } = await import("@/services/leads");
  await runLeadSearch(db, searchId).catch(() => undefined); // the error is saved on the search
  revalidatePath("/admin/leads");
}

export async function stopLeadSearchAction(searchId: string) {
  const { stopRepeating } = await import("@/services/leads");
  await stopRepeating(db, searchId);
  revalidatePath("/admin/leads");
}

export async function approveLeadAction(leadId: string, form: FormData) {
  const { approveLead } = await import("@/services/leads");
  await approveLead(db, leadId, { contactName: String(form.get("contactName") ?? ""), email: String(form.get("email") ?? "") });
  await runDueJobs(db); // builds the concepts right away; in production the worker would too
  revalidatePath("/admin/leads");
  revalidatePath("/admin");
}

export async function rejectLeadAction(leadId: string) {
  const { rejectLead } = await import("@/services/leads");
  await rejectLead(db, leadId);
  revalidatePath("/admin/leads");
}

// ---- Lead schedules: recurring searches that approve the best and build designs ----

export async function createScheduleAction(form: FormData) {
  const { createSchedule } = await import("@/services/schedules");
  const { criteriaFromForm } = await import("@/intake/leadCriteria");
  try {
    await createSchedule(db, {
      criteria: criteriaFromForm(form),
      industry: String(form.get("industry") ?? ""), towns: String(form.get("towns") ?? ""),
      count: Number(form.get("count") ?? 15), weekday: Number(form.get("weekday") ?? 1), hour: Number(form.get("hour") ?? 9),
      everyWeeks: Number(form.get("everyWeeks") ?? 1), action: String(form.get("action") ?? "build"),
      startDate: String(form.get("startDate") ?? "") || undefined,
    });
  } catch (e: any) {
    redirect(`/admin/leads?problem=${encodeURIComponent(String(e?.message ?? e).slice(0, 200))}#schedules`);
  }
  revalidatePath("/admin/leads");
  redirect("/admin/leads?scheduled=1#schedules");
}

export async function runScheduleNowAction(id: string) {
  const { runSchedule } = await import("@/services/schedules");
  await runSchedule(db, id, { manual: true }); // problems are saved on the schedule and shown
  revalidatePath("/admin/leads");
  revalidatePath("/admin");
}

export async function pauseScheduleAction(id: string) {
  const { pauseSchedule } = await import("@/services/schedules");
  await pauseSchedule(db, id);
  revalidatePath("/admin/leads");
}

export async function resumeScheduleAction(id: string) {
  const { resumeSchedule } = await import("@/services/schedules");
  await resumeSchedule(db, id);
  revalidatePath("/admin/leads");
}

export async function deleteScheduleAction(id: string) {
  const { deleteSchedule } = await import("@/services/schedules");
  await deleteSchedule(db, id);
  revalidatePath("/admin/leads");
}

// ---- Outreach -----------------------------------------------------------------

/** Saves the client's email (leads from Google come without one) and drafts their invite for approval. */
export async function draftInviteAction(clientId: string, form: FormData) {
  const email = String(form.get("email") ?? "").trim();
  if (email) await db.client.update({ where: { id: clientId }, data: { email } });
  const { draftPortalInvite } = await import("@/services/outreach");
  await draftPortalInvite(db, clientId);
  revalidatePath(`/admin/clients/${clientId}`);
  redirect("/admin/outbox");
}

/** A portal link to share by phone or text, for a client with no email. Counts as inviting them. */
export async function shareLinkAction(clientId: string) {
  const { token } = await createPortalLink(db, clientId);
  const { logEvent } = await import("@/pipeline/engine");
  await logEvent(db, clientId, "PORTAL_LINK_SHARED", undefined, "owner");
  await transition(db, clientId, "INVITE_SENT", { actor: "owner", allowNoop: true });
  redirect(`/admin/clients/${clientId}?link=${encodeURIComponent(token)}`);
}

// ---- Preview links --------------------------------------------------------------

export async function extendLinksAction(clientId: string) {
  const { extendPortalLinks } = await import("@/services/portal");
  await extendPortalLinks(db, clientId, 14);
  revalidatePath(`/admin/clients/${clientId}`);
}

export async function revokeLinksAction(clientId: string) {
  const { revokePortalLinks } = await import("@/services/portal");
  await revokePortalLinks(db, clientId);
  revalidatePath(`/admin/clients/${clientId}`);
}

// ---- Sales ------------------------------------------------------------------------

/** Sends the theme for a "minor tweaks" order: Eric's uploaded .zip if he changed it by hand, else the design as built. */
export async function finishTweaksAction(orderId: string, clientId: string, form: FormData) {
  const { finishTweaks } = await import("@/services/orders");
  const f = form.get("theme");
  const upload = f instanceof File && f.size > 0 ? { name: f.name, data: new Uint8Array(await f.arrayBuffer()) } : undefined;
  await finishTweaks(db, orderId, upload);
  await runDueJobs(db);
  revalidatePath(`/admin/clients/${clientId}`);
}

export async function launchOrderAction(orderId: string, clientId: string) {
  const { launchOrder } = await import("@/services/orders");
  await launchOrder(db, orderId);
  await runDueJobs(db);
  revalidatePath(`/admin/clients/${clientId}`);
}
