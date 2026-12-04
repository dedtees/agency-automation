// All runtime settings in one place. Every provider is chosen by env var so
// it can be swapped without touching pipeline code.
import type { AddonKind, OfferKind } from "./types";

const bool = (v: string | undefined, d: boolean) => (v == null || v === "" ? d : /^(1|true|yes)$/i.test(v));
const int = (v: string | undefined, d: number) => (v ? parseInt(v, 10) : d);

export function getConfig(env: NodeJS.ProcessEnv = process.env) {
  return {
    appUrl: env.APP_URL
      ?? (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined)
      ?? (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : "http://localhost:3000"),
    agencyName: env.AGENCY_NAME ?? "Your Agency",
    /** Logo shown across the client portal. Set AGENCY_LOGO_URL to change it, or to "" to show the name instead. */
    agencyLogo: (env.AGENCY_LOGO_URL ?? "/brand/agency-logo.svg") || undefined,
    agencyFromEmail: env.AGENCY_FROM_EMAIL ?? "hello@example.com",
    /** The agency's physical mailing address (a street address, PO box or registered mailbox). CAN-SPAM requires it in every marketing email; none are sent without it. */
    agencyPostalAddress: env.AGENCY_POSTAL_ADDRESS?.trim() || undefined,
    /** Days after the invite before follow-up 2 and follow-up 3 are drafted, when the client hasn't opened their link. */
    followUpDays: [int(env.FOLLOW_UP_1_DAYS, 3), int(env.FOLLOW_UP_2_DAYS, 7)] as const,

    /** Eric must approve every outbound email before it sends. */
    outreachRequiresApproval: bool(env.OUTREACH_REQUIRES_APPROVAL, true),
    /** Eric must approve generated concepts before a client can see them. */
    conceptsRequireApproval: bool(env.CONCEPTS_REQUIRE_APPROVAL, true),
    conceptsPerClient: int(env.CONCEPTS_PER_CLIENT, 3),
    /** Leads found on Google (approved by hand or by a schedule) get one design direction. */
    leadConceptsPerClient: int(env.LEAD_CONCEPTS_PER_CLIENT, 1),
    /** How long a client's private preview link stays open. Short enough to create urgency and limit sharing. */
    portalLinkDays: int(env.PORTAL_LINK_DAYS, 21),

    /** Where generated themes, packages and preview screenshots are written. */
    /** On Vercel only /tmp is writable, so files written there don't outlive the request's instance. */
    storageDir: env.STORAGE_DIR ?? (env.VERCEL ? "/tmp/storage" : "./storage"),
    /** Signs short-lived download links for purchased templates. Required in production. */
    downloadSigningSecret: env.DOWNLOAD_SIGNING_SECRET || (env.NODE_ENV === "production" ? undefined : "dev-only-download-secret"),

    /** "Done-for-you launch" (HOSTED_SITE) is hidden until hosting is automated; HOSTED_SITE_OFFER=true shows it. */
    hostedSiteOffer: bool(env.HOSTED_SITE_OFFER, false),

    providers: {
      concepts: env.CONCEPT_PROVIDER ?? "researched", // researched (writes from Client.profile, else falls back to library) | library
      // The real theme builder in production; the stub only in local dev and tests.
      templates: env.TEMPLATE_PROVIDER ?? (env.VERCEL ? "wp-block-theme" : "fake"), // fake | wp-block-theme
      email: env.EMAIL_PROVIDER ?? "console",         // console | outlook | resend
      payments: env.PAYMENT_PROVIDER ?? "fake",       // fake | stripe
      hosting: env.HOSTING_PROVIDER ?? "fake",        // fake | wp-engine | kinsta | vps-wpcli ...
    },

    pricing: {
      TEMPLATE_DOWNLOAD: { oneTimeCents: int(env.PRICE_TEMPLATE_CENTS, 149_900), monthlyCents: null },
      // The theme plus a few small changes: the theme price + PRICE_TWEAKS_CENTS.
      THEME_TWEAKS: { oneTimeCents: int(env.PRICE_TEMPLATE_CENTS, 149_900) + int(env.PRICE_TWEAKS_CENTS, 50_000), monthlyCents: null },
      HOSTED_SITE: {
        oneTimeCents: int(env.PRICE_SETUP_CENTS, 99_900),
        monthlyCents: int(env.PRICE_MONTHLY_CENTS, 4_900),
      },
      CUSTOM_BUILD: {
        oneTimeCents: int(env.PRICE_CUSTOM_CENTS, 249_900),
        monthlyCents: int(env.PRICE_MONTHLY_CENTS, 4_900),
      },
    } satisfies Record<OfferKind, { oneTimeCents: number; monthlyCents: number | null }>,
    /** The "minor tweaks" part of THEME_TWEAKS, shown as its own line at checkout. */
    tweaksCents: int(env.PRICE_TWEAKS_CENTS, 50_000),
    addons: {
      CARE_PLAN: { oneTimeCents: 0, monthlyCents: int(env.PRICE_CARE_PLAN_CENTS, 7_900), with: ["HOSTED_SITE", "CUSTOM_BUILD"] as OfferKind[] },
      INSTALL: { oneTimeCents: int(env.PRICE_INSTALL_CENTS, 14_900), monthlyCents: 0, with: ["TEMPLATE_DOWNLOAD", "THEME_TWEAKS"] as OfferKind[] },
      GOOGLE_PROFILE: { oneTimeCents: int(env.PRICE_GOOGLE_PROFILE_CENTS, 19_900), monthlyCents: 0, with: ["TEMPLATE_DOWNLOAD", "THEME_TWEAKS", "HOSTED_SITE", "CUSTOM_BUILD"] as OfferKind[] },
      SEO: { oneTimeCents: int(env.PRICE_SEO_CENTS, 39_900), monthlyCents: 0, with: ["TEMPLATE_DOWNLOAD", "THEME_TWEAKS", "HOSTED_SITE", "CUSTOM_BUILD"] as OfferKind[] },
    } satisfies Record<AddonKind, { oneTimeCents: number; monthlyCents: number; with: OfferKind[] }>,

    stripe: {
      secretKey: env.STRIPE_SECRET_KEY,
      webhookSecret: env.STRIPE_WEBHOOK_SECRET,
    },
    quickbooks: {
      clientId: env.QUICKBOOKS_CLIENT_ID,
      clientSecret: env.QUICKBOOKS_CLIENT_SECRET,
      realmId: env.QUICKBOOKS_REALM_ID,
      refreshToken: env.QUICKBOOKS_REFRESH_TOKEN,
      environment: (env.QUICKBOOKS_ENV ?? "sandbox") as "sandbox" | "production",
    },
    /** Google Places API (New) key: fills phone, address and hours a blocked site didn't give us. Optional. */
    googlePlacesKey: env.GOOGLE_PLACES_API_KEY || undefined,
    outlook: {
      tenantId: env.MS_TENANT_ID,
      clientId: env.MS_CLIENT_ID,
      clientSecret: env.MS_CLIENT_SECRET,
      /** Mailbox the emails are sent from, e.g. hello@youragency.com */
      sender: env.OUTLOOK_SENDER,
    },
    cronSecret: env.CRON_SECRET,
    adminPassword: env.ADMIN_PASSWORD,
  };
}
export type AppConfig = ReturnType<typeof getConfig>;
