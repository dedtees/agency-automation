// Payment webhooks: POST /api/webhooks/payments/stripe (or /fake in local testing).
// Only the configured payment provider is accepted: the "fake" provider has no
// signature, so with Stripe on, anyone could otherwise mark an order paid.
import { NextResponse } from "next/server";
import { getConfig } from "@/core/config";
import { db } from "@/core/db";
import { providers } from "@/integrations/registry";
import { handlePaymentEvent } from "@/services/orders";

export async function POST(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (provider !== getConfig().providers.payments) return NextResponse.json({ error: "not found" }, { status: 404 });
  const raw = await req.text();
  try {
    const evt = await providers.payments(provider).parseWebhook(raw, req.headers);
    await handlePaymentEvent(db, evt);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("[webhook]", provider, e?.message);
    return NextResponse.json({ error: "bad webhook" }, { status: 400 });
  }
}
