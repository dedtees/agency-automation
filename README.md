# Agency Automation

Pipeline for a web design agency: bring in existing clients, generate 2–3 WordPress
website concepts each, let clients rate every section in a private portal and pick a
favorite, then take payment for either the template download or a built-and-hosted
WordPress site.

**Status: skeleton.** Everything runs end to end with fake providers. Real
integrations plug in behind the interfaces in `src/integrations/`.

## Quick start

Needs Node 20+ and a Postgres database (local, or a free Supabase project).

```bash
npm install
cp .env.example .env      # set DATABASE_URL / DIRECT_URL
npm run db:migrate
npm run demo              # runs the whole pipeline once in the terminal
npm run dev               # admin at http://localhost:3000/admin
npm run worker            # background jobs (on Vercel, Cron does this)
npm test                  # uses TEST_DATABASE_URL, default postgres://localhost/agency_test
```

To put it online, see [DEPLOY.md](DEPLOY.md) (Vercel + Supabase).

## The pipeline

```
 Intake (manual | QuickBooks export/API | Discord sheet)
   │  de-dupe by source id → email → business name
   ▼
 NEW ──Generate concepts──▶ CONCEPTS_QUEUED ──job──▶ CONCEPTS_IN_REVIEW
                                                      │ ★ you approve concepts
                                                      ▼
                                              READY_TO_INVITE  (invite email drafted)
                                                      │ ★ you approve the email (Outbox)
                                                      ▼
 INVITED ──client opens portal──▶ REVIEWING ──picks favorite──▶ FAVORITE_SELECTED
   ──checkout──▶ CHECKOUT_STARTED ──payment webhook──▶ PAID ──job──▶ FULFILLING ──▶ DELIVERED
                                                         (template link, or site provisioned)
 Any stage ──▶ ON_HOLD / LOST
```

★ = approval gate, on by default (`OUTREACH_REQUIRES_APPROVAL`, `CONCEPTS_REQUIRE_APPROVAL`).
Every stage change is checked against `src/pipeline/stages.ts` and logged as a `PipelineEvent`.

## Outreach, protection, review and sales

| Stage | What happens | Where |
|---|---|---|
| Outreach | Approving concepts drafts the invite, written for who they are: a business with no website hears about getting found; an existing client hears what their audit found. If they don't open the link, a follow-up is drafted after 3 days and a last note after 7 (`FOLLOW_UP_1_DAYS`, `FOLLOW_UP_2_DAYS`). Every email waits in the Outbox for approval. Leads with no email get a call script and a link to text them | `src/services/campaigns.ts`, Admin › Outbox |
| CAN-SPAM | Every marketing email gets the agency name and `AGENCY_POSTAL_ADDRESS`, why they're getting it, and an unsubscribe link (`/u/<token>`, plus one-click List-Unsubscribe headers on Resend). Nothing marketing can be approved without the address, and nothing is sent after someone unsubscribes | `src/services/campaigns.ts`, `app/u/` |
| Preview protection | Every portal page and preview site is watermarked with the client's name and a code unique to their link, served no-store/noindex/no-framing, with copy, save, print and view-source shortcuts off. Links last `PORTAL_LINK_DAYS` (21); the client page shows views and can extend or turn off links. The installable theme only ever goes out as a signed link after payment. A screenshot or phone photo can't be prevented; the watermark makes it traceable | `src/services/protect.ts` |
| Review | Each section gets ✓ Looks good / ✎ Needs changes with a note, on the portal page and as a small tick in the corner of every section of the full preview website (any page, hand-built or engine-built). A "Review ticks on/off" switch in the corner hides them for a clean look; `?review=off` in the address does the same | `src/services/siteReview.ts`, `app/p/[token]/review` |
| Sales | Three offers: the WordPress theme ($499, + install $149), done-for-you launch ($999 + $49/mo hosting), custom build ($2,499 + $49/mo), with add-ons: Google Business Profile setup (+$199) and SEO optimization (+$399) on any offer, a care plan (+$79/mo) on hosted offers, and install (+$149) on the theme. A features list under the offer cards shows what each includes and what's an add-on. The recommended offer depends on whether they already have a site. A custom build's kickoff email lists the changes they asked for; "Build finished: launch site" on the client page puts it live. Prices: `PRICE_*_CENTS` | `src/services/orders.ts` |

## Layout

| Path | What it is |
|---|---|
| `prisma/schema.prisma` | Data model: Client, ClientSource, Concept, Section, Feedback, PortalAccess, OutboundMessage, Order, TemplateDelivery, Deployment, PipelineEvent, Job |
| `src/pipeline/` | State machine and transition engine |
| `src/intake/` | Intake sources + importer (merge/de-dupe) |
| `src/integrations/` | Swappable providers: `concepts/`, `templates/`, `email/`, `payments/`, `hosting/` and `registry.ts` |
| `src/services/` | Business logic: concepts, portal, outreach, orders/fulfillment |
| `src/jobs/queue.ts` | DB-backed job queue (no Redis needed) |
| `app/admin/` | Owner dashboard: clients, import, approvals, outbox |
| `app/p/[token]/` | Client portal: section ratings, comments, favorite, checkout |
| `app/api/webhooks/payments/[provider]` | Payment webhooks |
| `scripts/` | `worker`, `import`, `demo` |

## Intake sources

| Source | Status | How |
|---|---|---|
| Manual | Ready | Admin form, or `npm run import -- manual clients.json` |
| Discord spreadsheet | Ready | CSV or XLSX. Headers matched loosely (Business, Email, Phone, Niche, City…). Override: `--map businessName="Server Name"` |
| QuickBooks export | Ready | QuickBooks Online → Reports → Customer Contact List → Export |
| Google Places leads | Ready (needs `GOOGLE_PLACES_API_KEY`) | Admin › Leads: search "plumber" in "Somerville, NJ" for businesses with no website (or only a Facebook/Instagram/Yelp page), ranked by reviews, rating, phone and hours. Approve one and it becomes a client with a first-draft profile from the listing, and the three house styles are built for your review. Weekly repeat optional. Unapproved leads' details are dropped after 30 days (Google's terms); reviews and photos are never copied |
| QuickBooks API | Stub | Needs an Intuit developer app + OAuth refresh token (`QUICKBOOKS_*`) |

## Providers: what's real vs. stubbed

| Integration | Now | Next |
|---|---|---|
| Research | `npm run audit`: outside-in audit of the client's current site (PHP/WordPress/theme/library versions, security headers, SEO/accessibility/content issues). Profile JSON per client | Extract the profile automatically (AI) instead of writing it by hand |
| Concepts | `library`: 4 starter layouts with placeholder copy. `researched`: two directions written from `Client.profile` (real services, team, results, reviews) | AI-written copy per section, real imagery |
| Templates | `fake`: in-app preview. `wp-block-theme`: real installable block theme (theme.json v3 + patterns, no jQuery, no custom PHP), zipped, signed expiring download links | Staging preview site per concept |
| Email | `console` (logs) | `outlook` adapter (Microsoft Graph) included, `resend` too |
| Payments | `fake` checkout page | `stripe` adapter included (Checkout + webhook signature check); needs keys |
| Hosting | `fake` | SiteGround: theme install over SSH + WP-CLI after the site is created in Site Tools (no public API to create sites) |

## Research and QA

```bash
npm run audit -- https://client-site.com [--save dir]   # findings, worst first
npm run case-study -- case-studies/central-jersey-law   # whole pipeline for one real client, stops at the approval gate
npm run wp:smoke -- --wp-zip wordpress.zip --sqlite-zip sqlite-database-integration.zip \
  --theme storage/themes/<slug> --shots storage/previews  # installs WordPress on local PHP, fails on any PHP warning
```

`wp:smoke` needs only PHP 8.x with pdo_sqlite (no MySQL). Screenshots written to
`storage/previews/` show up in the client portal above each concept.

Case studies live in `case-studies/<client>/` (intake record, researched profile,
saved site snapshot). See `case-studies/central-jersey-law/README.md`.

## Decisions so far
- App on Vercel, database on Supabase (Postgres)
- Email through Outlook (Microsoft 365)
- Client sites hosted on SiteGround
- Payment provider: later (Stripe adapter ready; fake checkout until then)
