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
  | { type: "payment.refunded"; checkoutId: string }
  | { type: "ignored" };

export interface PaymentProvider {
  id: string;
  createCheckout(req: CheckoutRequest): Promise<CheckoutSession>;
  /** Verify signature and convert a raw webhook into a PaymentEvent. */
  parseWebhook(rawBody: string, headers: Headers): Promise<PaymentEvent>;
}
