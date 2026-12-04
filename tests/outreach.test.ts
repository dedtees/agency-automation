import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sentLog } from "../src/integrations/email/console";
import { runDueJobs } from "../src/jobs/queue";
import { approveConcepts, requestConcepts } from "../src/services/concepts";
import { draftDueFollowUps, unsubscribe, unsubscribeUrl, verifyUnsubscribe, writeFollowUp } from "../src/services/campaigns";
import { approveMessage, draftPortalInvite } from "../src/services/outreach";
import { loadPortal } from "../src/services/portal";
import { db, resetDb } from "./helpers";

const DAY = 86_400_000;
const tokenFrom = (body: string) => body.match(/\/p\/([\w-]+)/)![1];

async function withConcepts(data: Record<string, unknown>) {
  const c = await db.client.create({ data: { businessName: "Bergen Plumbing Co", contactName: "Mike Bianchi", industry: "Plumber", city: "Hackensack", state: "NJ", ...data } as any });
  await requestConcepts(db, c.id);
  await runDueJobs(db);
  await approveConcepts(db, c.id);
  return c;
}

/** Invite approved and sent, then backdated `days` days. */
async function invited(days: number) {
  const c = await withConcepts({ email: "mike@bergen.test" });
  const inv = await db.outboundMessage.findFirstOrThrow({ where: { clientId: c.id, kind: "PORTAL_INVITE" } });
  await approveMessage(db, inv.id);
  await runDueJobs(db);
  await db.outboundMessage.update({ where: { id: inv.id }, data: { sentAt: new Date(Date.now() - days * DAY) } });
  return c;
}

beforeEach(async () => { await resetDb(); sentLog.length = 0; });
afterEach(() => { process.env.AGENCY_POSTAL_ADDRESS = "100 Main Street, Somerville, NJ 08876"; });

describe("the invite", () => {
  it("a business with no website is pitched on getting found, with a private link and its expiry date", async () => {
    const c = await withConcepts({ email: "mike@bergen.test" });
    const m = await db.outboundMessage.findFirstOrThrow({ where: { clientId: c.id } });
    expect(m).toMatchObject({ kind: "PORTAL_INVITE", step: 1, status: "PENDING_APPROVAL", subject: "Website designs for Bergen Plumbing Co" });
    expect(m.body).toMatch(/^Hi Mike,/);
    expect(m.body).toMatch(/searches for a plumber/);
    expect(m.body).toMatch(/open until \w+ \d+/);
    expect(m.body).toMatch(/http:\/\/localhost:3000\/p\/[\w-]+/);
  });

  it("an existing client with a website hears what's wrong with their current one, from the audit", async () => {
    const c = await db.client.create({ data: { businessName: "Rivera & Cole", contactName: "Ana Rivera", email: "ana@rc.test", website: "https://rc.example" } });
    await db.siteAudit.create({ data: { clientId: c.id, url: "https://rc.example", report: { findings: [
      { id: "no-hsts", severity: "low", title: "No HSTS header" },
      { id: "old-jquery", severity: "high", title: "Theme ships its own jQuery 1.12.4" },
      { id: "meta-desc", severity: "medium", title: "No meta description on the homepage" },
    ] } as any } });
    await db.concept.create({ data: { clientId: c.id, name: "Civic", templateKey: "law-civic", status: "APPROVED" } });
    const m = (await draftPortalInvite(db, c.id))!;
    // One approved design: the email talks about one.
    expect(m.subject).toBe("Rivera & Cole: an idea for a new website");
    expect(m.body).toContain("designed a new direction for it");
    for (const name of ["Gallery", "Main Street"]) await db.concept.create({ data: { clientId: c.id, name, templateKey: "law-civic", status: "APPROVED" } });
    const three = (await draftPortalInvite(db, c.id))!;
    expect(three.subject).toBe("Rivera & Cole: three ideas for a new website");
    expect(three.body).toContain("designed three new directions for it");
    expect(m.body).toContain("  • Theme ships its own jQuery 1.12.4\n  • No meta description on the homepage");
    expect(m.body).not.toContain("HSTS");
  });

  it("a lead with no email gets no draft; the owner can add one later", async () => {
    const c = await withConcepts({ phone: "(201) 555-0100" });
    expect(await db.outboundMessage.count()).toBe(0);
    expect((await db.client.findUniqueOrThrow({ where: { id: c.id } })).stage).toBe("READY_TO_INVITE");
    expect(await db.pipelineEvent.count({ where: { clientId: c.id, type: "INVITE_NEEDS_EMAIL" } })).toBe(1);
    await db.client.update({ where: { id: c.id }, data: { email: "late@bergen.test" } });
    expect((await draftPortalInvite(db, c.id))!.toEmail).toBe("late@bergen.test");
  });
});

describe("CAN-SPAM", () => {
  it("every marketing email goes out with the postal address, the reason, an unsubscribe link and one-click headers", async () => {
    const c = await invited(0);
    expect(sentLog).toHaveLength(1);
    const sent = sentLog[0];
    expect(sent.text).toContain("100 Main Street, Somerville, NJ 08876");
    expect(sent.text).toContain("because we designed a website for Bergen Plumbing Co");
    expect(sent.text).toContain(`Unsubscribe here: ${unsubscribeUrl(c.id)}`);
    expect(sent.headers).toEqual({ "List-Unsubscribe": `<${unsubscribeUrl(c.id)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    // The stored draft is what Eric wrote; the footer is only added on the way out.
    expect((await db.outboundMessage.findFirstOrThrow({ where: { clientId: c.id } })).body).not.toContain("Unsubscribe");
  });

  it("nothing marketing can be approved without a postal address", async () => {
    delete process.env.AGENCY_POSTAL_ADDRESS;
    const c = await withConcepts({ email: "mike@bergen.test" });
    const m = await db.outboundMessage.findFirstOrThrow({ where: { clientId: c.id } });
    await expect(approveMessage(db, m.id)).rejects.toThrow(/AGENCY_POSTAL_ADDRESS/);
    expect((await db.outboundMessage.findUniqueOrThrow({ where: { id: m.id } })).status).toBe("PENDING_APPROVAL");
  });

  it("unsubscribe links can't be forged, withdraw waiting drafts, and stop an approved email at send time", async () => {
    const c = await withConcepts({ email: "mike@bergen.test" });
    const token = unsubscribeUrl(c.id).split("/u/")[1];
    expect(verifyUnsubscribe(token)).toBe(c.id);
    expect(verifyUnsubscribe(`${c.id}.forged`)).toBeNull();
    expect(verifyUnsubscribe(`other${token}`)).toBeNull();

    const m = await db.outboundMessage.findFirstOrThrow({ where: { clientId: c.id } });
    await approveMessage(db, m.id);          // approved, but the send job hasn't run yet
    await unsubscribe(db, c.id);
    await runDueJobs(db);
    expect(sentLog).toHaveLength(0);
    expect((await db.outboundMessage.findUniqueOrThrow({ where: { id: m.id } })).status).toBe("SUPPRESSED");

    expect(await draftPortalInvite(db, c.id)).toBeNull();
    await expect(approveMessage(db, m.id)).rejects.toThrow();
  });
});

describe("follow-ups", () => {
  it("drafts email 2 after 3 days and email 3 after 7 when they haven't opened their link, each waiting for approval", async () => {
    const c = await invited(3.1);
    expect(await draftDueFollowUps(db)).toBe(1);
    expect(await draftDueFollowUps(db)).toBe(0); // no duplicates
    const f2 = await db.outboundMessage.findFirstOrThrow({ where: { clientId: c.id, step: 2 } });
    expect(f2).toMatchObject({ kind: "FOLLOW_UP", status: "PENDING_APPROVAL", subject: "Re: Website designs for Bergen Plumbing Co" });
    await runDueJobs(db);
    expect(sentLog).toHaveLength(1); // only the invite went out

    await approveMessage(db, f2.id);
    await runDueJobs(db);
    expect(sentLog).toHaveLength(2);
    expect(await draftDueFollowUps(db)).toBe(0); // day 3: too early for the last note
    await db.outboundMessage.updateMany({ where: { clientId: c.id, kind: "PORTAL_INVITE" }, data: { sentAt: new Date(Date.now() - 7.1 * DAY) } });
    expect(await draftDueFollowUps(db)).toBe(1);
    const f3 = await db.outboundMessage.findFirstOrThrow({ where: { clientId: c.id, step: 3 } });
    expect(f3.subject).toMatch(/^Your Bergen Plumbing Co designs are open until/);
    // The link in the follow-up works and expires with the original one.
    const access = await db.portalAccess.findMany({ where: { clientId: c.id } });
    expect(new Set(access.map((a) => a.expiresAt.toISOString())).size).toBe(1);
    expect((await loadPortal(db, tokenFrom(f3.body), { preview: true })).id).toBe(c.id);
    await db.outboundMessage.update({ where: { id: f3.id }, data: { status: "REJECTED" } });
    expect(await draftDueFollowUps(db)).toBe(0); // three emails at most
  });

  it("stops once they open their link, or unsubscribe", async () => {
    const opened = await invited(4);
    const inv = await db.outboundMessage.findFirstOrThrow({ where: { clientId: opened.id, kind: "PORTAL_INVITE" } });
    await loadPortal(db, tokenFrom(inv.body));
    expect(await draftDueFollowUps(db)).toBe(0);

    await resetDb();
    const gone = await invited(4);
    await unsubscribe(db, gone.id);
    expect(await draftDueFollowUps(db)).toBe(0);
  });
});

describe("follow-ups with one design", () => {
  it("talk about the design, not three", () => {
    const c = { id: "x", businessName: "Bella Hair", contactName: "Rosa Diaz" } as any;
    const link = { url: "https://app.test/p/t", expiresAt: new Date("2026-12-20T12:00:00Z") };
    const two = writeFollowUp(c, 2, link, 1);
    expect(two.body).toContain("The website design we made for Bella Hair is here:");
    expect(two.body).toContain("look through it.");
    const last = writeFollowUp(c, 3, link, 1);
    expect(last.subject).toBe("Your Bella Hair design is open until December 20");
    expect(last.body).toContain("then we archive it:");
    expect(writeFollowUp(c, 2, link, 3).body).toContain("The three designs we made");
  });
});
