import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/webhooks/payments/[provider]/route";
import { stripePayments } from "../src/integrations/payments/stripe";
import { runDueJobs } from "../src/jobs/queue";
import { handlePaymentEvent } from "../src/services/orders";
import { db, resetDb } from "./helpers";

beforeEach(resetDb);
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

/** A client with one design and a pending order for it. */
async function pendingOrder(extra: Record<string, unknown> = {}) {
  const c = await db.client.create({ data: { businessName: "Bella Hair", email: "rosa@bella.test", stage: "CHECKOUT_STARTED" } });
  const concept = await db.concept.create({ data: { clientId: c.id, name: "Civic", templateKey: "civic", status: "APPROVED", packagePath: "civic.zip" } });
  return db.order.create({ data: { clientId: c.id, conceptId: concept.id, offer: "TEMPLATE_DOWNLOAD", oneTimeCents: 49_900, paymentProvider: "stripe", checkoutId: "cs_live_123", status: "PENDING", ...extra } });
}

const post = (provider: string, body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request(`http://localhost/api/webhooks/payments/${provider}`, { method: "POST", body: JSON.stringify(body), headers }), { params: Promise.resolve({ provider }) });

describe("payment webhooks", () => {
  it("with Stripe on, the unsigned test webhook can't mark an order paid", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "stripe");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
    const order = await pendingOrder();
    const res = await post("fake", { type: "checkout.completed", checkoutId: "cs_live_123" });
    expect(res.status).toBe(404);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PENDING");
    // An unsigned or badly signed Stripe call is refused too.
    expect((await post("stripe", { type: "checkout.session.completed", data: { object: { id: "cs_live_123" } } })).status).toBe(400);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PENDING");
  });

  it("a correctly signed Stripe webhook marks it paid", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "stripe");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
    const order = await pendingOrder();
    const body = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "cs_live_123", metadata: { orderId: order.id } } } });
    const t = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", "whsec_test").update(`${t}.${body}`).digest("hex");
    const res = await POST(new Request("http://localhost/api/webhooks/payments/stripe", { method: "POST", body, headers: { "stripe-signature": `t=${t},v1=${sig}` } }), { params: Promise.resolve({ provider: "stripe" }) });
    expect(res.status).toBe(200);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PAID");
  });

  it("the test webhook still works when the test provider is the one configured (local use)", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "fake");
    const order = await pendingOrder();
    expect((await post("fake", { type: "checkout.completed", checkoutId: "cs_live_123" })).status).toBe(200);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PAID");
  });
});

describe("refunds", () => {
  it("Stripe's refunded charge is traced back to its checkout, or to the subscription for hosting", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      if (url.includes("checkout/sessions?payment_intent=pi_1")) return new Response(JSON.stringify({ data: [{ id: "cs_live_123" }] }));
      if (url.endsWith("invoices/in_1")) return new Response(JSON.stringify({ subscription: "sub_9" }));
      return new Response("{}", { status: 404 });
    });
    const signed = (obj: unknown) => {
      const body = JSON.stringify({ type: "charge.refunded", data: { object: obj } });
      const t = Math.floor(Date.now() / 1000);
      return [body, new Headers({ "stripe-signature": `t=${t},v1=${createHmac("sha256", "whsec_test").update(`${t}.${body}`).digest("hex")}` })] as const;
    };
    expect(await stripePayments.parseWebhook(...signed({ payment_intent: "pi_1", amount: 49_900, amount_refunded: 49_900, refunded: true })))
      .toEqual({ type: "payment.refunded", checkoutId: "cs_live_123", full: true, amountCents: 49_900 });
    expect(await stripePayments.parseWebhook(...signed({ invoice: "in_1", amount: 9_900, amount_refunded: 2_000, refunded: false })))
      .toEqual({ type: "payment.refunded", subscriptionId: "sub_9", full: false, amountCents: 2_000 });
    expect(calls[0]).toBe("https://api.stripe.com/v1/checkout/sessions?payment_intent=pi_1&limit=1");
  });

  it("a full refund before delivery stops it and turns off the download", async () => {
    const order = await pendingOrder();
    await handlePaymentEvent(db, { type: "checkout.completed", checkoutId: "cs_live_123" });
    expect(await db.job.count({ where: { type: "FULFILL_ORDER", status: "QUEUED" } })).toBe(1);
    await handlePaymentEvent(db, { type: "payment.refunded", checkoutId: "cs_live_123", full: true, amountCents: 49_900 });
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("REFUNDED");
    expect(await db.job.count({ where: { type: "FULFILL_ORDER", status: "QUEUED" } })).toBe(0);
    await runDueJobs(db);
    expect(await db.templateDelivery.count()).toBe(0); // nothing was delivered
    const events = await db.pipelineEvent.findMany({ where: { clientId: order.clientId, type: "ORDER_REFUNDED" } });
    expect(events).toHaveLength(1);
    // Stripe may send it twice: no harm.
    await handlePaymentEvent(db, { type: "payment.refunded", checkoutId: "cs_live_123", full: true, amountCents: 49_900 });
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("REFUNDED");
  });

  it("a full refund after delivery expires the download link; a partial refund is only recorded", async () => {
    const order = await pendingOrder({ status: "FULFILLED" });
    await db.templateDelivery.create({ data: { orderId: order.id, downloadUrl: "https://x/downloads?sig=abc", expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
    await handlePaymentEvent(db, { type: "payment.refunded", checkoutId: "cs_live_123", full: false, amountCents: 5_000 });
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("FULFILLED");
    expect(await db.pipelineEvent.count({ where: { type: "ORDER_PARTLY_REFUNDED" } })).toBe(1);
    await handlePaymentEvent(db, { type: "payment.refunded", checkoutId: "cs_live_123", full: true, amountCents: 49_900 });
    const d = await db.templateDelivery.findFirstOrThrow({ where: { orderId: order.id } });
    expect(+d.expiresAt!).toBeLessThanOrEqual(Date.now());
  });
});
