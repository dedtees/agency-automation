import type { OfferKind } from "../../core/types";

export interface CheckoutRequest {
  orderId: string;
  offer: OfferKind;
  customerEmail?: string | null;
  description: string;
  currency: string;
  oneTimeCents: number;
  monthlyCents?: number | null; // hosted offers: setup fee + subscription
  /** What they're buying, line by line (offer, add-ons, hosting). Totals above are the sums. */
  lineItems?: { name: string; amountCents: number; recurring?: "month" }[];
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSession {
  checkoutId: string;
  url: string;
}

/** Normalized payment events coming back from a provider webhook. */
export type PaymentEvent =
  | { type: "checkout.completed"; checkoutId: string; orderId?: string; subscriptionId?: string }
  | { type: "subscription.canceled"; subscriptionId: string }
  /** A refund. `full` when the whole charge was refunded. Found by checkout session, or by subscription for a hosting invoice. */
  | { type: "payment.refunded"; checkoutId?: string; subscriptionId?: string; full: boolean; amountCents: number }
  | { type: "ignored" };

export interface PaymentProvider {
  id: string;
  createCheckout(req: CheckoutRequest): Promise<CheckoutSession>;
  /** Verify signature and convert a raw webhook into a PaymentEvent. */
  parseWebhook(rawBody: string, headers: Headers): Promise<PaymentEvent>;
}
