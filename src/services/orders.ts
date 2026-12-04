// Checkout and fulfillment for the offers, plus add-ons. What clients see is three tiers:
//  TEMPLATE_DOWNLOAD: one-time payment -> download link email (+ INSTALL: we install it for them)
//  THEME_TWEAKS:      one-time payment (theme + tweaks) -> kickoff email listing their changes;
//                     Eric makes them, then "Tweaks done" sends the theme (finishTweaks)
//  CUSTOM_BUILD:      major changes, priced by quote: the portal asks for a quote (requestQuote), no checkout
// Still supported for existing orders, not offered at launch:
//  HOSTED_SITE:       setup fee + monthly -> provision WordPress site -> launch email (+ CARE_PLAN monthly)
//  CUSTOM_BUILD paid: setup fee + monthly -> kickoff email; "Launch site" provisions it (+ CARE_PLAN monthly)
import { getConfig } from "../core/config";
import type { Db } from "../core/db";
import { ADDON_KINDS, type AddonKind, type OfferKind } from "../core/types";
import { providers } from "../integrations/registry";
import type { PaymentEvent } from "../integrations/payments/types";
import { logEvent, transition } from "../pipeline/engine";
import { queueMessage } from "./outreach";
import { changeRequests, resolvePortal } from "./portal";
import { signedDownloadUrl } from "./downloads";

export const OFFER_NAMES: Record<OfferKind, string> = {
  TEMPLATE_DOWNLOAD: "WordPress theme",
  THEME_TWEAKS: "Theme with minor tweaks",
  HOSTED_SITE: "Done-for-you launch",
  CUSTOM_BUILD: "Major changes",
};
export const ADDON_NAMES: Record<AddonKind, string> = {
  CARE_PLAN: "Care plan",
  INSTALL: "Installation on your hosting",
  GOOGLE_PROFILE: "Google Business Profile setup",
  SEO: "SEO optimization",
};

/** What each add-on does, in the client's words. Shown on the offer cards and the features list. */
export const ADDON_DETAILS: Record<AddonKind, string> = {
  CARE_PLAN: "Updates, backups, security and small edits whenever you ask",
  INSTALL: "We install the theme on your hosting for you",
  GOOGLE_PROFILE: "We claim and verify your Google listing and fill it out: categories, services, hours, photos and a link to your new site, so you show up on Google Maps",
  SEO: "Page titles and descriptions written for what people in your area search, local business markup, a sitemap, and Google Search Console set up",
};

type Cell = { kind: "included" } | { kind: "addon"; addon: AddonKind } | { kind: "no" };
const inc: Cell = { kind: "included" }, no: Cell = { kind: "no" };
const add = (addon: AddonKind): Cell => ({ kind: "addon", addon });

/** The features list: what each offer includes, and which features are add-ons. One row per feature, one cell per offer. */
export const FEATURES: { name: string; offers: Record<OfferKind, Cell> }[] = [
  { name: "The design as a WordPress theme, with your details filled in", offers: { TEMPLATE_DOWNLOAD: inc, THEME_TWEAKS: inc, HOSTED_SITE: inc, CUSTOM_BUILD: inc } },
  { name: "Works on phones, tablets and computers", offers: { TEMPLATE_DOWNLOAD: inc, THEME_TWEAKS: inc, HOSTED_SITE: inc, CUSTOM_BUILD: inc } },
  { name: "A few small changes: colors, wording, photos, section order", offers: { TEMPLATE_DOWNLOAD: no, THEME_TWEAKS: inc, HOSTED_SITE: no, CUSTOM_BUILD: inc } },
  { name: "New features and pages: booking, galleries, forms and more", offers: { TEMPLATE_DOWNLOAD: no, THEME_TWEAKS: no, HOSTED_SITE: no, CUSTOM_BUILD: inc } },
  { name: "Domain registered or connected", offers: { TEMPLATE_DOWNLOAD: no, THEME_TWEAKS: no, HOSTED_SITE: inc, CUSTOM_BUILD: no } },
  { name: "Fast hosting with SSL", offers: { TEMPLATE_DOWNLOAD: no, THEME_TWEAKS: no, HOSTED_SITE: inc, CUSTOM_BUILD: no } },
  { name: "Installed on your hosting for you", offers: { TEMPLATE_DOWNLOAD: add("INSTALL"), THEME_TWEAKS: add("INSTALL"), HOSTED_SITE: inc, CUSTOM_BUILD: no } },
  { name: ADDON_NAMES.GOOGLE_PROFILE, offers: { TEMPLATE_DOWNLOAD: add("GOOGLE_PROFILE"), THEME_TWEAKS: add("GOOGLE_PROFILE"), HOSTED_SITE: add("GOOGLE_PROFILE"), CUSTOM_BUILD: add("GOOGLE_PROFILE") } },
  { name: ADDON_NAMES.SEO, offers: { TEMPLATE_DOWNLOAD: add("SEO"), THEME_TWEAKS: add("SEO"), HOSTED_SITE: add("SEO"), CUSTOM_BUILD: add("SEO") } },
  { name: "Care plan: updates, backups, security, small edits", offers: { TEMPLATE_DOWNLOAD: no, THEME_TWEAKS: no, HOSTED_SITE: add("CARE_PLAN"), CUSTOM_BUILD: no } },
];

/** The offers clients can choose in the portal, in order. Major changes are by quote, not checkout. */
export function portalOffers(): OfferKind[] {
  return getConfig().hostedSiteOffer ? ["TEMPLATE_DOWNLOAD", "THEME_TWEAKS", "HOSTED_SITE", "CUSTOM_BUILD"] : ["TEMPLATE_DOWNLOAD", "THEME_TWEAKS", "CUSTOM_BUILD"];
}
export const QUOTE_ONLY: OfferKind[] = ["CUSTOM_BUILD"];

/** The add-ons offered with an offer, in the order they're listed. */
export function addonsFor(offer: OfferKind): AddonKind[] {
  const cfg = getConfig();
  return ADDON_KINDS.filter((a) => cfg.addons[a].with.includes(offer));
}

/** "+$199" or "+$79/month". */
export function addonPrice(a: AddonKind): string {
  const p = getConfig().addons[a];
  const m = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0 })}`;
  return p.monthlyCents ? `+${m(p.monthlyCents)}/month` : `+${m(p.oneTimeCents)}`;
}

/** Paragraphs for the order email about the add-ons that need something from the client. */
function addonNotes(addons: string[], offer: string): string {
  const notes: string[] = [];
  if (addons.includes("GOOGLE_PROFILE")) notes.push("Google Business Profile: we'll set up and fill out your listing. Google verifies the owner itself (usually a short video or a code), so we'll walk you through that one step when it comes up.");
  if (addons.includes("SEO")) notes.push(offer === "TEMPLATE_DOWNLOAD" || offer === "THEME_TWEAKS"
    ? "SEO optimization: once the theme is on your site, reply with a WordPress admin login and we'll write your page titles and descriptions, add local business markup, and set up your sitemap and Google Search Console."
    : "SEO optimization: we'll write your page titles and descriptions for what people in your area search, add local business markup, and set up your sitemap and Google Search Console before launch.");
  return notes.length ? "\n\n" + notes.join("\n\n") : "";
}

/** The price of an offer with add-ons, line by line. Add-ons that don't go with the offer are dropped. */
export function quote(offer: OfferKind, addons: string[] = []) {
  const cfg = getConfig();
  const base = cfg.pricing[offer];
  const chosen = [...new Set(addons)].filter((a): a is AddonKind => (ADDON_KINDS as readonly string[]).includes(a) && cfg.addons[a as AddonKind].with.includes(offer));
  const lines: { name: string; amountCents: number; recurring?: "month" }[] = offer === "THEME_TWEAKS"
    ? [{ name: OFFER_NAMES.TEMPLATE_DOWNLOAD, amountCents: base.oneTimeCents - cfg.tweaksCents }, { name: "Minor tweaks", amountCents: cfg.tweaksCents }]
    : [{ name: base.monthlyCents ? `${OFFER_NAMES[offer]} (setup)` : OFFER_NAMES[offer], amountCents: base.oneTimeCents }];
  if (base.monthlyCents) lines.push({ name: "Hosting, domain and SSL", amountCents: base.monthlyCents, recurring: "month" });
  for (const a of chosen) {
    const p = cfg.addons[a];
    if (p.oneTimeCents) lines.push({ name: ADDON_NAMES[a], amountCents: p.oneTimeCents });
    if (p.monthlyCents) lines.push({ name: ADDON_NAMES[a], amountCents: p.monthlyCents, recurring: "month" });
  }
  const oneTimeCents = lines.filter((l) => !l.recurring).reduce((n, l) => n + l.amountCents, 0);
  const monthly = lines.filter((l) => l.recurring).reduce((n, l) => n + l.amountCents, 0);
  return { offer, addons: chosen, lines, oneTimeCents, monthlyCents: monthly || null };
}

export async function startCheckout(db: Db, token: string, offer: OfferKind, addons: string[] = []) {
  if (!portalOffers().includes(offer)) throw new Error(`${OFFER_NAMES[offer]} isn't offered right now`);
  if (QUOTE_ONLY.includes(offer)) throw new Error(`${OFFER_NAMES[offer]} are priced by quote: ask for one instead`);
  const { clientId } = await resolvePortal(db, token);
  let client = await db.client.findUniqueOrThrow({ where: { id: clientId } });
  if (!client.favoriteConceptId) {
    // With a single design there's nothing to choose between: buying it makes it the favorite.
    const shown = await db.concept.findMany({ where: { clientId, status: "APPROVED" }, select: { id: true } });
    if (shown.length !== 1) throw new Error("Pick a favorite concept first");
    const { chooseFavorite } = await import("./portal");
    await chooseFavorite(db, token, shown[0].id);
    client = await db.client.findUniqueOrThrow({ where: { id: clientId } });
  }
  const concept = await db.concept.findUniqueOrThrow({ where: { id: client.favoriteConceptId! } });
  const cfg = getConfig();
  const q = quote(offer, addons);
  const pay = providers.payments();

  const order = await db.order.create({
    data: { clientId, conceptId: concept.id, offer, addons: q.addons, oneTimeCents: q.oneTimeCents, monthlyCents: q.monthlyCents, paymentProvider: pay.id },
  });
  const session = await pay.createCheckout({
    orderId: order.id, offer, customerEmail: client.email, currency: order.currency,
    description: `${client.businessName} website: ${OFFER_NAMES[offer]}`,
    oneTimeCents: q.oneTimeCents, monthlyCents: q.monthlyCents,
    lineItems: q.lines.map((l) => ({ ...l, name: `${l.name} (${client.businessName})` })),
    successUrl: `${cfg.appUrl}/p/${token}?paid=${order.id}`, cancelUrl: `${cfg.appUrl}/p/${token}`,
  });
  await db.order.update({ where: { id: order.id }, data: { checkoutId: session.checkoutId, checkoutUrl: session.url } });
  await transition(db, clientId, "CHECKOUT_CREATED", { actor: "client", data: { orderId: order.id, offer, addons: q.addons } });
  return session;
}

/** Applies a normalized payment event. Safe to call twice for the same event. */
export async function handlePaymentEvent(db: Db, evt: PaymentEvent) {
  if (evt.type === "payment.refunded") return handleRefund(db, evt);
  if (evt.type !== "checkout.completed") {
    if (evt.type === "subscription.canceled") {
      const order = await db.order.findFirst({ where: { subscriptionId: evt.subscriptionId }, include: { deployment: true } });
      if (order?.deployment) await db.job.create({ data: { type: "SUSPEND_SITE", payload: { orderId: order.id } } });
    }
    return;
  }
  const order = await db.order.findFirst({ where: { OR: [{ checkoutId: evt.checkoutId }, ...(evt.orderId ? [{ id: evt.orderId }] : [])] } });
  if (!order) throw new Error(`No order for checkout ${evt.checkoutId}`);
  if (order.status !== "PENDING") return; // already processed
  await db.order.update({ where: { id: order.id }, data: { status: "PAID", paidAt: new Date(), subscriptionId: evt.subscriptionId } });
  await transition(db, order.clientId, "PAYMENT_CONFIRMED", { data: { orderId: order.id } });
  await db.job.create({ data: { type: "FULFILL_ORDER", payload: { orderId: order.id } } });
}

/**
 * A refund from the payment provider. A full refund marks the order REFUNDED,
 * stops any delivery still queued, turns off the download link, and suspends a
 * hosted site. A partial refund is only recorded, for Eric to see.
 */
async function handleRefund(db: Db, evt: Extract<PaymentEvent, { type: "payment.refunded" }>) {
  const order = await db.order.findFirst({
    where: evt.checkoutId ? { checkoutId: evt.checkoutId } : { subscriptionId: evt.subscriptionId },
    include: { deployment: true },
  });
  if (!order) throw new Error(`No order for refund (${evt.checkoutId ?? evt.subscriptionId})`);
  await logEvent(db, order.clientId, evt.full ? "ORDER_REFUNDED" : "ORDER_PARTLY_REFUNDED", { orderId: order.id, amountCents: evt.amountCents }, "payments");
  if (!evt.full || order.status === "REFUNDED") return;
  await db.order.update({ where: { id: order.id }, data: { status: "REFUNDED" } });
  const queued = await db.job.findMany({ where: { type: "FULFILL_ORDER", status: "QUEUED" } });
  for (const j of queued) if ((j.payload as any)?.orderId === order.id) await db.job.update({ where: { id: j.id }, data: { status: "DONE", lastError: "Order refunded" } });
  await db.templateDelivery.updateMany({ where: { orderId: order.id }, data: { expiresAt: new Date() } });
  if (order.deployment && order.deployment.status !== "SUSPENDED") await db.job.create({ data: { type: "SUSPEND_SITE", payload: { orderId: order.id } } });
}

export async function fulfillOrder(db: Db, orderId: string) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { client: true, concept: true } });
  if (order.status !== "PAID") return;
  await db.order.update({ where: { id: orderId }, data: { status: "FULFILLING" } });
  await transition(db, order.clientId, "FULFILLMENT_STARTED", { data: { orderId } });
  if (!order.concept.packagePath) throw new Error("Concept has no built package");

  let subject: string, body: string;
  const care = (order.addons.includes("CARE_PLAN") ? "\n\nYour care plan is active: we keep WordPress, the theme and plugins updated, back up the site, watch its security, and make small edits whenever you ask." : "") + addonNotes(order.addons, order.offer);
  if (order.offer === "TEMPLATE_DOWNLOAD") {
    ({ subject, body } = await deliverTheme(db, order));
  } else if (order.offer === "THEME_TWEAKS") {
    // Eric makes the small changes by hand; "Tweaks done" on the client page sends the theme (finishTweaks).
    const mine = (await changeRequests(db, order.clientId)).filter((c) => c.conceptId === order.conceptId);
    await logEvent(db, order.clientId, "TWEAKS_STARTED", { orderId, changes: mine.length });
    subject = `We're making your changes`;
    body = [
      `Thanks! We're making the changes to your new website now.`,
      ``,
      ...(mine.length
        ? [`Here's what you asked for:`, ...mine.map((c) => `  • ${c.section}: ${c.comment || "(needs changes)"}`), ``, `If there's anything else small you'd like changed, just reply to this email.`]
        : [`Reply to this email with the small changes you'd like: colors, wording, photos or the order of sections.`]),
      ``,
      `When they're done, we'll email you the finished WordPress theme to download.${addonNotes(order.addons, order.offer)}`,
    ].join("\n");
    await queueMessage(db, { clientId: order.clientId, kind: "DELIVERY", subject, body, requireApproval: false });
    return; // stays FULFILLING until Eric sends the tweaked theme
  } else if (order.offer === "CUSTOM_BUILD") {
    // Eric finishes the build by hand; "Launch site" on the client page provisions it (launchOrder).
    const changes = await changeRequests(db, order.clientId);
    const mine = changes.filter((c) => c.conceptId === order.conceptId);
    await logEvent(db, order.clientId, "CUSTOM_BUILD_STARTED", { orderId, changes: mine.length });
    subject = `We're starting your new website`;
    const steps = [
      `Finish every page in this style with your real content and photos.`,
      ...(mine.length ? [[`Make the changes you asked for:`, ...mine.map((c) => `   • ${c.section}: ${c.comment || "(needs changes)"}`)].join("\n")] : []),
      `Set up your domain, hosting and SSL, and move anything worth keeping from your old site.`,
      `Send you a private link to review it before it goes live.`,
    ];
    body = [
      `Thanks! Your custom build is underway. Here's what we'll do:`,
      ``,
      ...steps.map((x, i) => `${i + 1}. ${x}`),
      ``,
      `We'll be in touch within one business day to collect photos and anything else we need.${care}`,
    ].join("\n");
    await queueMessage(db, { clientId: order.clientId, kind: "DELIVERY", subject, body, requireApproval: false });
    return; // stays FULFILLING until the site is launched
  } else {
    const r = await provisionSite(db, order);
    subject = `Your new website is live`;
    body = `Your site is up at ${r.siteUrl}\nWe'll be in touch about connecting your domain.${care}`;
  }
  // Transactional emails skip approval: the client just paid and expects them.
  await queueMessage(db, { clientId: order.clientId, kind: "DELIVERY", subject, body, requireApproval: false });
  await db.order.update({ where: { id: orderId }, data: { status: "FULFILLED" } });
  await transition(db, order.clientId, "FULFILLMENT_COMPLETE", { data: { orderId } });
  await logEvent(db, order.clientId, "ORDER_FULFILLED", { orderId, offer: order.offer, addons: order.addons });
}

type OrderForTheme = { id: string; addons: string[]; client: { businessName: string }; concept: { packagePath: string | null } };

/** Emails the download link for the theme, built from the design or, after tweaks, the version Eric uploaded. */
async function deliverTheme(db: Db, order: OrderForTheme, upload?: { name: string; data: Uint8Array }) {
  const url = upload
    ? signedDownloadUrl(upload.name, 7 * 86_400)
    : await providers.templates().downloadUrl(order.concept.packagePath!, 7 * 86_400);
  await db.templateDelivery.upsert({
    where: { orderId: order.id },
    create: { orderId: order.id, downloadUrl: url, expiresAt: new Date(Date.now() + 7 * 86_400_000), packageName: upload?.name, packageData: upload ? Buffer.from(upload.data) : undefined },
    update: { downloadUrl: url, expiresAt: new Date(Date.now() + 7 * 86_400_000), packageName: upload?.name ?? null, packageData: upload ? Buffer.from(upload.data) : null },
  });
  const subject = `Your new WordPress theme for ${order.client.businessName}`;
  let body = `Thanks for your purchase! Download your theme here (link valid 7 days):\n${url}\n\nInstall: WordPress admin > Appearance > Themes > Add New > Upload Theme.`;
  if (order.addons.includes("INSTALL")) body += `\n\nYou asked us to install it for you: reply with a WordPress admin login for your site (or your hosting login) and we'll take care of it within two business days.`;
  return { subject, body };
}

/** Eric finished the small changes for a THEME_TWEAKS order: send the theme. `upload` is his edited theme .zip, if he changed it by hand. */
export async function finishTweaks(db: Db, orderId: string, upload?: { name: string; data: Uint8Array }) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { client: true, concept: true } });
  if (order.offer !== "THEME_TWEAKS" || order.status !== "FULFILLING") throw new Error("Only a theme with tweaks in progress can be sent");
  if (upload) {
    if (Buffer.from(upload.data.subarray(0, 2)).toString() !== "PK") throw new Error("That file isn't a .zip theme");
    upload = { name: `${themeFileStem(order.client.businessName)}-${order.id.slice(-6)}.zip`, data: upload.data };
  } else if (!order.concept.packagePath) throw new Error("Upload the changed theme (.zip)");
  const { subject, body } = await deliverTheme(db, order, upload);
  await queueMessage(db, { clientId: order.clientId, kind: "DELIVERY", subject, body: body.replace("Thanks for your purchase!", "Your changes are done."), requireApproval: false });
  await db.order.update({ where: { id: orderId }, data: { status: "FULFILLED" } });
  await transition(db, order.clientId, "FULFILLMENT_COMPLETE", { actor: "owner", data: { orderId } });
  await logEvent(db, order.clientId, "ORDER_FULFILLED", { orderId, offer: order.offer, addons: order.addons }, "owner");
}

const themeFileStem = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "theme";

/**
 * The client asked for a price on major changes. Recorded for Eric on the dashboard,
 * with what they wrote; asking twice within a minute counts once.
 */
export async function requestQuote(db: Db, token: string, note: string) {
  const { clientId } = await resolvePortal(db, token);
  const text = note.trim().slice(0, 2_000);
  const recent = await db.pipelineEvent.findFirst({ where: { clientId, type: "QUOTE_REQUESTED", createdAt: { gt: new Date(Date.now() - 60_000) } } });
  if (recent) return;
  await logEvent(db, clientId, "QUOTE_REQUESTED", { note: text }, "client");
}

type OrderWith = { id: string; client: { businessName: string; website: string | null; email: string | null }; concept: { packagePath: string | null } };

async function provisionSite(db: Db, order: OrderWith) {
  const host = providers.hosting();
  const r = await host.provision({
    orderId: order.id, businessName: order.client.businessName, desiredDomain: order.client.website ?? undefined,
    themePackagePath: order.concept.packagePath!, adminEmail: order.client.email ?? getConfig().agencyFromEmail,
  });
  await db.deployment.create({ data: { orderId: order.id, provider: host.id, status: r.status, siteUrl: r.siteUrl, adminUrl: r.adminUrl, externalId: r.externalId } });
  return r;
}

/** Eric finished a custom build: put it live and tell the client. */
export async function launchOrder(db: Db, orderId: string) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { client: true, concept: true, deployment: true } });
  if (order.offer !== "CUSTOM_BUILD" || order.status !== "FULFILLING") throw new Error("Only a custom build in progress can be launched");
  const r = order.deployment ?? (await provisionSite(db, order));
  await queueMessage(db, { clientId: order.clientId, kind: "DELIVERY", subject: "Your new website is live", body: `Your new site is up at ${r.siteUrl}\nHave a look around and tell us anything you'd like changed.`, requireApproval: false });
  await db.order.update({ where: { id: orderId }, data: { status: "FULFILLED" } });
  await transition(db, order.clientId, "FULFILLMENT_COMPLETE", { actor: "owner", data: { orderId } });
  await logEvent(db, order.clientId, "ORDER_FULFILLED", { orderId, offer: order.offer, addons: order.addons }, "owner");
}
