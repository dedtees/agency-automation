"use server";
// Client portal actions. The token in the URL is the client's credential.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/core/db";
import type { OfferKind } from "@/core/types";
import { requestQuote, startCheckout } from "@/services/orders";
import { chooseFavorite, submitFeedback } from "@/services/portal";

export async function saveFeedbackAction(token: string, input: { conceptId: string; sectionId?: string | null; rating?: number; verdict?: "APPROVED" | "CHANGES"; comment?: string }) {
  await submitFeedback(db, token, input);
  revalidatePath(`/p/${token}`);
}

export async function favoriteAction(token: string, conceptId: string) {
  try {
    await chooseFavorite(db, token, conceptId);
  } catch (e) {
    console.error("favorite failed", e);
    redirect(`/p/${token}?problem=favorite`);
  }
  revalidatePath(`/p/${token}`);
}

export async function checkoutAction(token: string, offer: OfferKind, form: FormData) {
  let url: string;
  try {
    url = (await startCheckout(db, token, offer, form.getAll("addon").map(String))).url;
  } catch (e) {
    // Show the client a calm note instead of an error page; the details go to the logs.
    console.error("checkout failed", e);
    redirect(`/p/${token}?problem=checkout#buy`);
  }
  redirect(url);
}

export async function quoteAction(token: string, form: FormData) {
  try {
    await requestQuote(db, token, String(form.get("note") ?? ""));
  } catch (e) {
    console.error("quote request failed", e);
    redirect(`/p/${token}?problem=quote#buy`);
  }
  redirect(`/p/${token}?quote=sent#buy`);
}
