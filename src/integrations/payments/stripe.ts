// Stripe Checkout via the REST API (no SDK dependency until we commit to Stripe).
// One-time purchases (the template, + install) -> mode=payment. Hosted offers -> mode=subscription
// with the monthly hosting (and care plan) plus the one-time setup on the first invoice.
// Webhooks are verified with the Stripe-Signature header (HMAC-SHA256, STRIPE_WEBHOOK_SECRET).
import { createHmac, timingSafeEqual } from "node:crypto";
import { getConfig } from "../../core/config";
import type { PaymentProvider } from "./types";

function form(obj: Record<string, string | number | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) p.append(k, String(v));
  return p;
}

export const stripePayments: PaymentProvider = {
  id: "stripe",
  async createCheckout(req) {
    const key = getConfig().stripe.secretKey;
    if (!key) throw new Error("STRIPE_SECRET_KEY not set");
    const fields: Record<string, string | number | undefined> = {
      success_url: req.successUrl,
      cancel_url: req.cancelUrl,
      client_reference_id: req.orderId,
      "metadata[orderId]": req.orderId,
      customer_email: req.customerEmail ?? undefined,
    };
    // One Stripe line per item: the offer, any add-ons, and the monthly hosting / care plan.
    const lines = req.lineItems?.length ? req.lineItems : [
      { name: req.monthlyCents ? `${req.description} (setup)` : req.description, amountCents: req.oneTimeCents },
      ...(req.monthlyCents ? [{ name: "Hosting & maintenance", amountCents: req.monthlyCents, recurring: "month" as const }] : []),
    ];
    lines.filter((l) => l.amountCents > 0).forEach((l, i) => {
      fields[`line_items[${i}][quantity]`] = 1;
      fields[`line_items[${i}][price_data][currency]`] = req.currency;
      fields[`line_items[${i}][price_data][unit_amount]`] = l.amountCents;
      fields[`line_items[${i}][price_data][product_data][name]`] = l.name;
      if (l.recurring) fields[`line_items[${i}][price_data][recurring][interval]`] = l.recurring;
    });
    if (lines.some((l) => l.recurring && l.amountCents > 0)) {
      fields.mode = "subscription";
      fields["subscription_data[metadata][orderId]"] = req.orderId;
    } else fields.mode = "payment";

    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form(fields),
    });
    if (!res.ok) throw new Error(`Stripe error ${res.status}: ${await res.text()}`);
    const s = await res.json();
    return { checkoutId: s.id, url: s.url };
  },

  async parseWebhook(rawBody, headers) {
    const secret = getConfig().stripe.webhookSecret;
    if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET not set");
    verifyStripeSignature(rawBody, headers.get("stripe-signature") ?? "", secret);
    const evt = JSON.parse(rawBody);
    const o = evt.data?.object ?? {};
    switch (evt.type) {
      case "checkout.session.completed":
        return { type: "checkout.completed", checkoutId: o.id, orderId: o.metadata?.orderId, subscriptionId: o.subscription ?? undefined };
      case "customer.subscription.deleted":
        return { type: "subscription.canceled", subscriptionId: o.id };
      case "charge.refunded":
        return refundEvent(o);
      default:
        return { type: "ignored" };
    }
  },
};

/** Stripe API GET with the secret key. */
async function stripeGet(path: string) {
  const key = getConfig().stripe.secretKey;
  if (!key) throw new Error("STRIPE_SECRET_KEY not set");
  const res = await fetch(`https://api.stripe.com/v1/${path}`, { headers: { Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`Stripe error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

/**
 * A refunded charge names its payment intent (one-time purchases) or its invoice
 * (subscriptions), not the checkout session, so look up which order it was.
 */
async function refundEvent(charge: any) {
  const full = !!charge.refunded || (charge.amount_refunded ?? 0) >= (charge.amount ?? Infinity);
  const amountCents = charge.amount_refunded ?? 0;
  if (charge.payment_intent) {
    const list = await stripeGet(`checkout/sessions?payment_intent=${encodeURIComponent(charge.payment_intent)}&limit=1`);
    const session = list.data?.[0];
    if (session) return { type: "payment.refunded" as const, checkoutId: session.id, full, amountCents };
  }
  if (charge.invoice) {
    const invoice = await stripeGet(`invoices/${encodeURIComponent(charge.invoice)}`);
    const sub = invoice.subscription ?? invoice.parent?.subscription_details?.subscription;
    if (sub) return { type: "payment.refunded" as const, subscriptionId: typeof sub === "string" ? sub : sub.id, full, amountCents };
  }
  return { type: "ignored" as const };
}

export function verifyStripeSignature(payload: string, header: string, secret: string, toleranceSec = 300) {
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || !parts.v1) throw new Error("Invalid Stripe-Signature header");
  if (Math.abs(Date.now() / 1000 - t) > toleranceSec) throw new Error("Stripe webhook timestamp outside tolerance");
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(parts.v1);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Error("Stripe signature mismatch");
}
