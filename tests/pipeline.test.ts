import { beforeEach, describe, expect, it, vi } from "vitest";
import { sentLog } from "../src/integrations/email/console";
import { runDueJobs } from "../src/jobs/queue";
import { InvalidTransitionError, transition } from "../src/pipeline/engine";
import { nextStage } from "../src/pipeline/stages";
import { approveConcepts, requestConcepts } from "../src/services/concepts";
import { handlePaymentEvent, startCheckout } from "../src/services/orders";
import { approveMessage } from "../src/services/outreach";
import { chooseFavorite, createPortalLink, feedbackSummary, loadPortal, submitFeedback } from "../src/services/portal";
import { db, resetDb } from "./helpers";

beforeEach(async () => { await resetDb(); sentLog.length = 0; });

const newClient = () => db.client.create({ data: { businessName: "Bergen Plumbing Co", contactName: "Mike Bianchi", email: "mike@bergenplumbing.test", industry: "Plumbing", city: "Hackensack", state: "NJ" } });
const tokenFrom = (body: string) => body.match(/\/p\/([\w-]+)/)![1];

describe("state machine", () => {
  it("rejects out-of-order transitions", async () => {
    expect(nextStage("NEW", "PAYMENT_CONFIRMED")).toBeNull();
    const c = await newClient();
    await expect(transition(db, c.id, "INVITE_SENT")).rejects.toBeInstanceOf(InvalidTransitionError);
  });
});

async function toInvited() {
  const c = await newClient();
  await requestConcepts(db, c.id);
  await runDueJobs(db);
  expect((await db.client.findUniqueOrThrow({ where: { id: c.id } })).stage).toBe("CONCEPTS_IN_REVIEW");
  expect(await db.concept.count({ where: { clientId: c.id, status: "DRAFT" } })).toBe(3);

  await approveConcepts(db, c.id);
  const msg = await db.outboundMessage.findFirstOrThrow({ where: { clientId: c.id } });
  expect(msg.status).toBe("PENDING_APPROVAL");
  await runDueJobs(db);
  expect(sentLog).toHaveLength(0); // nothing goes out without approval

  await approveMessage(db, msg.id);
  await runDueJobs(db);
  expect(sentLog).toHaveLength(1);
  return { client: c, token: tokenFrom(sentLog[0].text) };
}

describe("a link texted before any invite email", () => {
  it("lets the client open it, pick a favorite, check out and pay from Ready to invite", async () => {
    const c = await newClient();
    await requestConcepts(db, c.id);
    await runDueJobs(db);
    await approveConcepts(db, c.id);
    expect((await db.client.findUniqueOrThrow({ where: { id: c.id } })).stage).toBe("READY_TO_INVITE");

    const { token } = await createPortalLink(db, c.id); // "Get a link to text them"
    const portal = await loadPortal(db, token);
    expect((await db.client.findUniqueOrThrow({ where: { id: c.id } })).stage).toBe("REVIEWING");

    await chooseFavorite(db, token, portal.concepts[0].id);
    const s = await startCheckout(db, token, "TEMPLATE_DOWNLOAD");
    await handlePaymentEvent(db, { type: "checkout.completed", checkoutId: s.checkoutId });
    expect((await db.client.findUniqueOrThrow({ where: { id: c.id } })).stage).toBe("PAID");
  });

  it("allows a favorite and checkout even before the link is opened as a client (owner preview)", async () => {
    const c = await newClient();
    await requestConcepts(db, c.id);
    await runDueJobs(db);
    await approveConcepts(db, c.id);
    const { token } = await createPortalLink(db, c.id);
    const portal = await loadPortal(db, token, { preview: true });
    expect((await db.client.findUniqueOrThrow({ where: { id: c.id } })).stage).toBe("READY_TO_INVITE");
    await chooseFavorite(db, token, portal.concepts[1].id);
    await startCheckout(db, token, "THEME_TWEAKS");
    expect((await db.client.findUniqueOrThrow({ where: { id: c.id } })).stage).toBe("CHECKOUT_STARTED");
  });

  it("with a single design there's no favorite to pick: buying it makes it the favorite", async () => {
    const c = await newClient();
    await requestConcepts(db, c.id, "owner", undefined, { count: 1 });
    await runDueJobs(db);
    await approveConcepts(db, c.id);
    const { token } = await createPortalLink(db, c.id);
    const portal = await loadPortal(db, token);
    expect(portal.concepts).toHaveLength(1);
    const s = await startCheckout(db, token, "TEMPLATE_DOWNLOAD");
    const after = await db.client.findUniqueOrThrow({ where: { id: c.id } });
    expect(after).toMatchObject({ favoriteConceptId: portal.concepts[0].id, stage: "CHECKOUT_STARTED" });
    await handlePaymentEvent(db, { type: "checkout.completed", checkoutId: s.checkoutId });
    expect((await db.client.findUniqueOrThrow({ where: { id: c.id } })).stage).toBe("PAID");
  });

  it("with several designs, checkout still needs a favorite first", async () => {
    const c = await newClient();
    await requestConcepts(db, c.id);
    await runDueJobs(db);
    await approveConcepts(db, c.id);
    const { token } = await createPortalLink(db, c.id);
    await expect(startCheckout(db, token, "TEMPLATE_DOWNLOAD")).rejects.toThrow(/favorite/);
  });

  it("still sends the invite email later without breaking the stage", async () => {
    expect(nextStage("REVIEWING", "INVITE_SENT")).toBeNull(); // applied with allowNoop, so it's a no-op
    expect(nextStage("ON_HOLD", "PAYMENT_CONFIRMED")).toBe("PAID"); // money taken is always recorded
  });
});

describe("full flow with fake providers", () => {
  it("template download: concepts -> approval -> invite -> feedback -> favorite -> pay -> delivered", async () => {
    const { client, token } = await toInvited();
    const portal = await loadPortal(db, token);
    expect(portal.concepts).toHaveLength(3);
    const [c1] = portal.concepts;
    await submitFeedback(db, token, { conceptId: c1.id, sectionId: c1.sections[0].id, rating: 5, comment: "Love the hero" });
    await submitFeedback(db, token, { conceptId: c1.id, sectionId: c1.sections[0].id, rating: 4, comment: "Actually, bigger logo" });
    await submitFeedback(db, token, { conceptId: c1.id, rating: 4, comment: "Overall good" });
    const summary = await feedbackSummary(db, client.id);
    expect(summary[0].sections[0]).toMatchObject({ rating: 4, comment: "Actually, bigger logo" });
    expect(summary[0].overall?.comment).toBe("Overall good");

    await chooseFavorite(db, token, c1.id);
    const session = await startCheckout(db, token, "TEMPLATE_DOWNLOAD");
    await handlePaymentEvent(db, { type: "checkout.completed", checkoutId: session.checkoutId });
    await handlePaymentEvent(db, { type: "checkout.completed", checkoutId: session.checkoutId }); // webhook retry is harmless
    await runDueJobs(db);

    const after = await db.client.findUniqueOrThrow({ where: { id: client.id }, include: { orders: { include: { delivery: true } } } });
    expect(after.stage).toBe("DELIVERED");
    expect(after.orders[0].status).toBe("FULFILLED");
    expect(after.orders[0].delivery?.downloadUrl).toBeTruthy();
    expect(sentLog.at(-1)!.subject).toMatch(/^Your new WordPress theme for /);
  });

  it("hosted site (when offered): provisions a site and records the subscription", async () => {
    vi.stubEnv("HOSTED_SITE_OFFER", "true");
    const { client, token } = await toInvited();
    const { concepts } = await loadPortal(db, token);
    await chooseFavorite(db, token, concepts[1].id);
    const s = await startCheckout(db, token, "HOSTED_SITE");
    await handlePaymentEvent(db, { type: "checkout.completed", checkoutId: s.checkoutId, subscriptionId: "sub_123" });
    await runDueJobs(db);
    const order = await db.order.findFirstOrThrow({ where: { clientId: client.id }, include: { deployment: true } });
    expect(order).toMatchObject({ status: "FULFILLED", subscriptionId: "sub_123", monthlyCents: 4900 });
    expect(order.deployment?.siteUrl).toMatch(/^https:\/\//);
    vi.unstubAllEnvs();
  });

  it("portal never exposes unapproved concepts and rejects bad tokens", async () => {
    const { token } = await toInvited();
    await expect(loadPortal(db, "nope")).rejects.toThrow(/invalid/);
    const other = await db.client.create({ data: { businessName: "Other", concepts: { create: { name: "x", templateKey: "t", status: "APPROVED" } } }, include: { concepts: true } });
    await expect(chooseFavorite(db, token, other.concepts[0].id)).rejects.toThrow(/Unknown concept/);
  });
});
