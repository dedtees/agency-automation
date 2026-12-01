// Stripe Checkout via the REST API (no SDK dependency until we commit to Stripe).
// One-time purchases (the template, + install) -> mode=payment. Hosted offers -> mode=subscription
// with the monthly hosting (and care plan) plus the one-time setup on the first invoice.
// TODO before go-live: verify webhook signatures (Stripe-Signature, HMAC-SHA256 with
// STRIPE_WEBHOOK_SECRET), use Stripe Price IDs instead of inline price_data if preferred.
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
        return { type: "ignored" }; // TODO map refund -> checkout via payment_intent lookup
      default:
        return { type: "ignored" };
    }
  },
};

export function verifyStripeSignature(payload: string, header: string, secret: string, toleranceSec = 300) {
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || !parts.v1) throw new Error("Invalid Stripe-Signature header");
  if (Math.abs(Date.now() / 1000 - t) > toleranceSec) throw new Error("Stripe webhook timestamp outside tolerance");
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(parts.v1);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Error("Stripe signature mismatch");
}
