import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sentLog } from "../src/integrations/email/console";
import { stripePayments } from "../src/integrations/payments/stripe";
import { runDueJobs } from "../src/jobs/queue";
import { approveConcepts, requestConcepts } from "../src/services/concepts";
import { FEATURES, addonsFor, finishTweaks, handlePaymentEvent, quote, requestQuote, startCheckout } from "../src/services/orders";
import { GET as download } from "../app/downloads/route";
import { getConfig } from "../src/core/config";
import { approveMessage } from "../src/services/outreach";
import { chooseFavorite, loadPortal, submitFeedback } from "../src/services/portal";
import { db, resetDb } from "./helpers";

// These cover the done-for-you launch too, which is switched off for launch (HOSTED_SITE_OFFER).
beforeEach(async () => { await resetDb(); sentLog.length = 0; vi.stubEnv("HOSTED_SITE_OFFER", "true"); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const tokenFrom = (body: string) => body.match(/\/p\/([\w-]+)/)![1];

/** A client who has their invite, has reviewed and picked a favorite. */
async function readyToBuy() {
  const c = await db.client.create({ data: { businessName: "Bergen Plumbing Co", contactName: "Mike", email: "mike@bergen.test", industry: "Plumbing", city: "Hackensack", state: "NJ" } });
  await requestConcepts(db, c.id);
  await runDueJobs(db);
  await approveConcepts(db, c.id);
  await approveMessage(db, (await db.outboundMessage.findFirstOrThrow({ where: { clientId: c.id } })).id);
  await runDueJobs(db);
  const token = tokenFrom(sentLog[0].text);
  const portal = await loadPortal(db, token);
  const fav = portal.concepts[0];
  await submitFeedback(db, token, { conceptId: fav.id, sectionId: fav.sections[0].id, verdict: "CHANGES", comment: "Bigger phone number" });
  await submitFeedback(db, token, { conceptId: portal.concepts[1].id, sectionId: portal.concepts[1].sections[0].id, verdict: "CHANGES", comment: "Not on the favorite" });
  await chooseFavorite(db, token, fav.id);
  sentLog.length = 0;
  return { client: c, token };
}

async function buy(token: string, offer: Parameters<typeof startCheckout>[2], addons: string[] = []) {
  const s = await startCheckout(db, token, offer, addons);
  await handlePaymentEvent(db, { type: "checkout.completed", checkoutId: s.checkoutId, subscriptionId: "sub_1" });
  await runDueJobs(db);
  return db.order.findFirstOrThrow({ where: { checkoutId: s.checkoutId } });
}

describe("offers and add-ons", () => {
  it("prices each offer line by line, dropping add-ons that don't go with it", () => {
    expect(quote("TEMPLATE_DOWNLOAD", ["INSTALL", "CARE_PLAN"])).toMatchObject({ addons: ["INSTALL"], oneTimeCents: 149_900 + 14_900, monthlyCents: null });
    expect(quote("HOSTED_SITE", ["CARE_PLAN", "CARE_PLAN", "bogus"])).toMatchObject({ addons: ["CARE_PLAN"], oneTimeCents: 99_900, monthlyCents: 4_900 + 7_900 });
    // Minor tweaks: $1,499 for the theme + $500 for the changes, shown as two lines.
    const tweaks = quote("THEME_TWEAKS");
    expect(tweaks).toMatchObject({ addons: [], oneTimeCents: 199_900, monthlyCents: null });
    expect(tweaks.lines).toEqual([{ name: "WordPress theme", amountCents: 149_900 }, { name: "Minor tweaks", amountCents: 50_000 }]);
  });

  it("Google Business Profile and SEO go with every offer; the features list covers every offer", () => {
    expect(quote("TEMPLATE_DOWNLOAD", ["GOOGLE_PROFILE", "SEO"])).toMatchObject({ addons: ["GOOGLE_PROFILE", "SEO"], oneTimeCents: 149_900 + 19_900 + 39_900, monthlyCents: null });
    expect(addonsFor("THEME_TWEAKS")).toEqual(["INSTALL", "GOOGLE_PROFILE", "SEO"]);
    expect(quote("HOSTED_SITE", ["SEO", "CARE_PLAN"])).toMatchObject({ oneTimeCents: 99_900 + 39_900, monthlyCents: 4_900 + 7_900 });
    expect(addonsFor("CUSTOM_BUILD")).toEqual(["CARE_PLAN", "GOOGLE_PROFILE", "SEO"]);
    expect(addonsFor("TEMPLATE_DOWNLOAD")).toEqual(["INSTALL", "GOOGLE_PROFILE", "SEO"]);
    for (const f of FEATURES) for (const [offer, c] of Object.entries(f.offers)) {
      if (c.kind === "addon") expect(addonsFor(offer as any)).toContain(c.addon);
    }
  });

  it("Stripe gets one line per item, as a subscription when anything is monthly", async () => {
    let sent = new URLSearchParams();
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => { sent = new URLSearchParams(String(init.body)); return new Response(JSON.stringify({ id: "cs_1", url: "https://stripe.test/cs_1" })); });
    process.env.STRIPE_SECRET_KEY = "sk_test";
    const q = quote("HOSTED_SITE", ["CARE_PLAN"]);
    await stripePayments.createCheckout({ orderId: "o1", offer: "HOSTED_SITE", currency: "usd", description: "x", oneTimeCents: q.oneTimeCents, monthlyCents: q.monthlyCents, lineItems: q.lines, successUrl: "s", cancelUrl: "c" });
    delete process.env.STRIPE_SECRET_KEY;
    expect(sent.get("mode")).toBe("subscription");
    expect(sent.get("line_items[0][price_data][unit_amount]")).toBe("99900");
    expect(sent.get("line_items[0][price_data][recurring][interval]")).toBeNull();
    expect(sent.get("line_items[2][price_data][product_data][name]")).toBe("Care plan");
    expect(sent.get("line_items[2][price_data][recurring][interval]")).toBe("month");
  });
});

describe("buying", () => {
  it("theme + installation: the download link email says we'll install it", async () => {
    const { token } = await readyToBuy();
    const o = await buy(token, "TEMPLATE_DOWNLOAD", ["INSTALL"]);
    expect(o).toMatchObject({ status: "FULFILLED", addons: ["INSTALL"], oneTimeCents: 164_800, monthlyCents: null });
    expect(sentLog[0].text).toMatch(/Download your theme/);
    expect(sentLog[0].text).toMatch(/install it for you/);
  });

  it("launch + Google profile + SEO: the email says what happens with each", async () => {
    const { token } = await readyToBuy();
    const o = await buy(token, "HOSTED_SITE", ["GOOGLE_PROFILE", "SEO"]);
    expect(o).toMatchObject({ status: "FULFILLED", oneTimeCents: 99_900 + 19_900 + 39_900 });
    expect(sentLog[0].text).toMatch(/Google Business Profile: we'll set up/);
    expect(sentLog[0].text).toMatch(/SEO optimization: we'll write/);
  });

  it("done-for-you launch + care plan: the site is provisioned and the care plan confirmed", async () => {
    const { client, token } = await readyToBuy();
    const o = await buy(token, "HOSTED_SITE", ["CARE_PLAN"]);
    expect(o).toMatchObject({ status: "FULFILLED", monthlyCents: 12_800 });
    expect(await db.deployment.count({ where: { orderId: o.id } })).toBe(1);
    expect(sentLog[0].text).toMatch(/care plan is active/);
    expect((await db.client.findUniqueOrThrow({ where: { id: client.id } })).stage).toBe("DELIVERED");
  });

  it("theme with minor tweaks: kickoff email lists their changes on that design; Eric sends the theme when done", async () => {
    const { client, token } = await readyToBuy();
    const o = await buy(token, "THEME_TWEAKS");
    expect(o).toMatchObject({ status: "FULFILLING", oneTimeCents: 199_900 });
    expect((await db.client.findUniqueOrThrow({ where: { id: client.id } })).stage).toBe("FULFILLING");
    expect(await db.templateDelivery.count()).toBe(0); // nothing sent until the changes are made
    expect(sentLog[0].subject).toBe("We're making your changes");
    expect(sentLog[0].text).toContain("• Hero: Bigger phone number");
    expect(sentLog[0].text).not.toContain("Not on the favorite");
    expect(await db.pipelineEvent.count({ where: { type: "TWEAKS_STARTED" } })).toBe(1);

    await finishTweaks(db, o.id);
    await runDueJobs(db);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("FULFILLED");
    expect((await db.client.findUniqueOrThrow({ where: { id: client.id } })).stage).toBe("DELIVERED");
    expect(sentLog.at(-1)!.subject).toBe("Your new WordPress theme for Bergen Plumbing Co");
    expect(sentLog.at(-1)!.text).toMatch(/^Your changes are done\. Download your theme/m);
    await expect(finishTweaks(db, o.id)).rejects.toThrow();
  });

  it("the tweaked theme Eric uploads is what the client downloads, and only a real .zip is accepted", async () => {
    const { token } = await readyToBuy();
    const o = await buy(token, "THEME_TWEAKS");
    await expect(finishTweaks(db, o.id, { name: "x.zip", data: new TextEncoder().encode("not a zip") })).rejects.toThrow(/isn't a .zip/);
    const zip = Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.from("tweaked theme bytes")]);
    await finishTweaks(db, o.id, { name: "my edit.zip", data: zip });
    await runDueJobs(db);
    const url = sentLog.at(-1)!.text.match(/https?:\/\/\S+\/downloads\?\S+/)![0];
    const res = await download(new Request(url.replace(getConfig().appUrl, "http://localhost")));
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(zip)).toBe(true);
    expect(res.headers.get("content-disposition")).toMatch(/bergen-plumbing-co-\w{6}\.zip/);
  });

  it("major changes have no checkout: the client asks for a quote and it lands on Eric's dashboard with what they wrote", async () => {
    const { client, token } = await readyToBuy();
    await expect(startCheckout(db, token, "CUSTOM_BUILD")).rejects.toThrow(/priced by quote/);
    expect(await db.order.count()).toBe(0);
    await requestQuote(db, token, "  Online booking and a gallery page  ");
    await requestQuote(db, token, "Online booking and a gallery page"); // a double click counts once
    const asks = await db.pipelineEvent.findMany({ where: { clientId: client.id, type: "QUOTE_REQUESTED" } });
    expect(asks).toHaveLength(1);
    expect(asks[0].data).toEqual({ note: "Online booking and a gallery page" });
    await expect(requestQuote(db, "bad-token", "x")).rejects.toThrow();
  });
});

describe("the done-for-you launch is hidden for launch", () => {
  it("can't be bought unless HOSTED_SITE_OFFER is on", async () => {
    vi.stubEnv("HOSTED_SITE_OFFER", "");
    const { token } = await readyToBuy();
    await expect(startCheckout(db, token, "HOSTED_SITE")).rejects.toThrow(/isn't offered/);
    expect(await db.order.count()).toBe(0);
    await expect(startCheckout(db, token, "THEME_TWEAKS")).resolves.toMatchObject({ checkoutId: expect.any(String) });
  });
});

describe("the done-for-you launch is hidden for launch", () => {
  it("can't be bought unless HOSTED_SITE_OFFER is on", async () => {
    vi.stubEnv("HOSTED_SITE_OFFER", "");
    const { token } = await readyToBuy();
    await expect(startCheckout(db, token, "HOSTED_SITE")).rejects.toThrow(/isn't offered/);
    expect(await db.order.count()).toBe(0);
    await expect(startCheckout(db, token, "CUSTOM_BUILD")).resolves.toMatchObject({ checkoutId: expect.any(String) });
  });
});
