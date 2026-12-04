// The client portal: a private, editorial presentation of the website concepts.
// Welcome → each concept on a laptop and phone → section review → choose an offer → paid.
// The token in the URL is the client's credential (no code to enter).
import "./portal.css";
import { db } from "@/core/db";
import { themeSlug } from "@/integrations/templates/wp/theme";
import { getConfig } from "@/core/config";
import { findPreview } from "@/research/previews";
import { conceptHasSite } from "@/services/siteExport";
import { loadPortal, PortalAccessError } from "@/services/portal";
import { SectionPreview } from "../../components/SectionPreview";
import { checkoutAction, favoriteAction, quoteAction } from "./actions";
import type { AddonKind, OfferKind } from "@/core/types";
import { ADDON_DETAILS, ADDON_NAMES, FEATURES, QUOTE_ONLY, addonPrice, addonsFor, portalOffers } from "@/services/orders";
import { SectionFeedback } from "./SectionFeedback";
import { PreviewGuard } from "./PreviewGuard";
import { ScaledFrame } from "./ScaledFrame";
import { ScrollCue } from "./ScrollCue";
import { GUARD_SCRIPT } from "@/services/protect";

export const dynamic = "force-dynamic";
const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 0 })}`;
const day = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/New_York" });
const WORDS = ["Two", "Three", "Four", "Five"];
const FONTS = "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;1,9..144,400&family=Inter:wght@400;500;600&display=swap";

export default async function Portal({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ paid?: string; preview?: string; problem?: string; quote?: string }> }) {
  const { token } = await params;
  const { paid, preview, problem, quote } = await searchParams;
  const cfg = getConfig();
  let client;
  try { client = await loadPortal(db, token, { preview: preview === "1" }); }
  catch (e) {
    if (e instanceof PortalAccessError) return (
      <main className="pt"><link rel="stylesheet" href={FONTS} />
        <section className="hero" style={{ minHeight: "100vh" }}><div className="wrap">
          <Logo name={cfg.agencyName} src={cfg.agencyLogo} light />
          <h1>This preview has closed.</h1>
          <p className="lead">{e.message} Reply to the email we sent you and we&apos;ll send a fresh link right away.</p>
        </div></section>
      </main>
    );
    throw e;
  }
  const fb = (conceptId: string, sectionId: string | null) => client.feedback.find((f) => f.conceptId === conceptId && f.sectionId === sectionId && !f.target);
  const paidOrder = client.orders.find((o) => o.status !== "PENDING" && o.status !== "CANCELED");
  const n = client.concepts.length;
  // With a single design there's nothing to pick between: it is the one they'd buy.
  const fav = client.concepts.find((c) => c.id === client.favoriteConceptId) ?? (n === 1 ? client.concepts[0] : undefined);
  const first = client.contactName?.split(/\s+/)[0];
  const site = (id: string) => `/p/${token}/site/${id}/`;

  return (
    <main className="pt">
      <link rel="stylesheet" href={FONTS} />
      <PreviewGuard script={GUARD_SCRIPT} />
      <ScrollCue />

      <header className="bar"><div className="wrap">
        <div className="brand"><Logo name={cfg.agencyName} src={cfg.agencyLogo} /><span>for {client.businessName}</span></div>
        <nav aria-label="Concepts">
          {client.concepts.map((c, i) => <a key={c.id} href={`#c-${c.id}`} className={c.id === client.favoriteConceptId ? "fav" : ""}>{n > 1 ? `${c.id === client.favoriteConceptId ? "★ " : ""}Design ${i + 1}` : "Your design"}</a>)}
          {!paidOrder && <a href="#buy">Your options</a>}
        </nav>
        {!paidOrder && <span className="open">Private preview · open until {day(client.access.expiresAt)}</span>}
      </div></header>

      {problem && <div className="banner problem" role="alert">{problem === "quote" ? "Sorry, we couldn't send that just now. Please try again, or reply to our email with what you'd like." : problem === "checkout" ? "Sorry, we couldn't open checkout just now. Nothing was charged. Please try again in a minute, or reply to our email and we'll sort it out." : "Sorry, that didn't save. Please try again in a minute."}</div>}
      {preview === "1" && <div className="banner owner">Owner preview. This is what the client sees; ticks you leave here are saved as theirs.</div>}

      {paidOrder ? <Done order={paidOrder} first={first} /> : (
        <section className="hero"><div className="wrap">
          <span className="eyebrow">Prepared for {client.businessName}</span>
          <h1>{n > 1 ? `${WORDS[n - 2] ?? n} directions` : "A new direction"} for your <em>new website</em></h1>
          <p className="lead">
            {first ? `${first}, we` : "We"} designed {n > 1 ? `${(WORDS[n - 2] ?? String(n)).toLowerCase()} different looks` : "a new look"} for {client.businessName}, {n > 1 ? "each " : ""}built with your own details.
            {n > 1 ? " Look through them, tell us what works, and pick the one that feels like you." : " Look around, tell us what works and what you'd change, and choose how far you'd like us to take it."}
          </p>
          {paid && <p className="lead" style={{ color: "#9fd3b0", marginTop: 16 }}>Thank you! Your payment is being confirmed, and we&apos;ll email you shortly.</p>}
          <div className="steps">
            <div className="step"><b>01</b><strong>Explore</strong><span>{n > 1 ? "Open each design" : "Open the design"} and click around, on your laptop or your phone.</span></div>
            <div className="step"><b>02</b><strong>Tell us what works</strong><span>Mark each section ✓ looks good or ✎ needs changes, right on the site.</span></div>
            <div className="step"><b>03</b><strong>Choose</strong><span>{n > 1 ? "Pick your favorite and decide" : "Decide"} how far you&apos;d like us to take it.</span></div>
          </div>
          <p className="note">This private preview is open until {day(client.access.expiresAt)}. {n > 1 ? "The designs are" : "The design is"} {cfg.agencyName}&apos;s work, shared with you {n > 1 ? "to choose from" : "to review"}; the website is yours once you buy.</p>
        </div></section>
      )}

      {client.concepts.map((c, i) => {
        const slug = themeSlug({ name: c.name, client });
        const live = conceptHasSite({ ...c, client });
        const shot = findPreview(slug, "desktop-fold");
        const href = live ? site(c.id) : shot ? `/p/${token}/shot/${c.id}/desktop` : null;
        const swatches = Object.values((c.palette ?? {}) as Record<string, string>).filter((v) => typeof v === "string" && /^#/.test(v));
        const done = c.sections.filter((s) => fb(c.id, s.id)?.verdict);
        const ok = done.filter((s) => fb(c.id, s.id)?.verdict === "APPROVED").length;
        const ch = done.length - ok;
        const total = c.sections.length || 1;
        return (
          <section key={c.id} id={`c-${c.id}`} className="concept"><div className="wrap">
            <div className="concept-head">
              <div>
                <span className="eyebrow">{n > 1 ? `Option ${String(i + 1).padStart(2, "0")}` : `Prepared for ${client.businessName}`}</span>
                <h2>{n > 1 ? `Design ${i + 1}` : "Your new website"}</h2>
                {c.styleDirection && <p>{c.styleDirection}</p>}
                {swatches.length > 0 && <div className="swatches" aria-label="Colors">{swatches.slice(0, 5).map((s) => <i key={s} style={{ background: s }} />)}</div>}
              </div>
              <div className="actions">
                {href && <a className="btn" href={href} target="_blank" rel="noopener">Explore the full site ↗</a>}
                {!paidOrder && n > 1 && (client.favoriteConceptId === c.id
                  ? <span className="chosen">★ Your favorite</span>
                  : <form action={favoriteAction.bind(null, token, c.id)}><button className="btn dark">Make this my favorite</button></form>)}
              </div>
            </div>

            {(live || shot) && (
              <div className="stage">
                <div className="laptop">
                  <div className="screen">
                    {live ? <ScaledFrame src={site(c.id)} width={1440} height={900} title={`Design ${i + 1} on a laptop`} />
                      : <img className="shot" src={`/p/${token}/shot/${c.id}/desktop-fold`} alt={`Design ${i + 1} home page on a laptop`} />}
                  </div>
                  <div className="base" />
                </div>
                <div className="phone">
                  {live ? <ScaledFrame src={site(c.id)} width={390} height={844} title={`Design ${i + 1} on a phone`} />
                    : <img className="shot" src={`/p/${token}/shot/${c.id}/mobile`} alt={`Design ${i + 1} home page on a phone`} />}
                </div>
                {href && <a className="stage-link" href={href} target="_blank" rel="noopener" aria-label={`Explore design ${i + 1}`} />}
                {href && <div className="stage-cta"><a className="btn dark" href={href} target="_blank" rel="noopener">Explore the full site ↗</a></div>}
              </div>
            )}

            {!paidOrder && (
              <details className="review-box">
                <summary>
                  <div><strong>Review section by section</strong><div className="muted" style={{ fontSize: 14 }}>{live ? "Or tick each part right on the site as you explore it." : "Tell us what works and what you'd change."}</div></div>
                  <div className="meter">
                    <span>{done.length} of {c.sections.length}{ch ? ` · ${ch} to change` : ""}</span>
                    <span className="track"><i style={{ width: `${(ok / total) * 100}%`, background: "var(--ok)" }} /><i style={{ width: `${(ch / total) * 100}%`, background: "var(--ch)" }} /></span>
                  </div>
                </summary>
                <div className="body">
                  <p className="hint">✓ if a section looks good, ✎ if you&apos;d change something, and tell us what. Everything saves as you go.</p>
                  {c.sections.map((s) => {
                    const f = fb(c.id, s.id);
                    return (
                      <div key={s.id} id={`${c.id}-${s.previewAnchor}`}>
                        <SectionPreview kind={s.kind} title={s.title} content={s.content} palette={c.palette as any} />
                        <SectionFeedback token={token} conceptId={c.id} sectionId={s.id} verdict={(f?.verdict as any) ?? null} comment={f?.comment ?? null} label={s.title} />
                      </div>
                    );
                  })}
                  <SectionFeedback token={token} conceptId={c.id} sectionId={null} verdict={(fb(c.id, null)?.verdict as any) ?? null} comment={fb(c.id, null)?.comment ?? null} label="Overall" />
                </div>
              </details>
            )}
          </div></section>
        );
      })}

      {!paidOrder && (() => {
        const changes = client.feedback.filter((f) => f.conceptId === fav?.id && f.verdict === "CHANGES").length;
        const tiers = portalOffers().map((offer) => TIERS[offer](changes));
        const recommended: OfferKind = "THEME_TWEAKS";
        return (
          <section className="buy" id="buy"><div className="wrap">
            <span className="eyebrow">Your options</span>
            <h2>{fav ? <>Make it <em style={{ color: "var(--gold-2)" }}>yours.</em></> : "When you've found the one."}</h2>
            <p className="lead">{fav
              ? "Take it as it is, have us make a few small changes first, or tell us about something bigger. Secure checkout by card."
              : "Mark your favorite design above, then choose how far you'd like us to take it. Here's what each option includes."}
              {" "}By buying, you agree to our <a href="/terms" target="_blank" style={{ color: "inherit" }}>terms and refund policy</a>.</p>
            <div className="tiers">
              {tiers.map((t) => {
                const p = cfg.pricing[t.offer];
                if (QUOTE_ONLY.includes(t.offer)) return (
                  <form key={t.offer} action={quoteAction.bind(null, token)} className="tier">
                    <h3>{t.title}</h3>
                    <p className="blurb">{t.blurb}</p>
                    <div className="price"><strong>Custom quote</strong><span>priced for what you need</span></div>
                    <ul>{t.includes.map((x) => <li key={x}>{x}</li>)}</ul>
                    {quote === "sent"
                      ? <p className="quote-sent">Thanks! We&apos;ll reply by email within one business day with a price.</p>
                      : <>
                        <label className="quote-note"><span>What would you like added or changed?</span>
                          <textarea name="note" rows={4} required maxLength={2000} placeholder="For example: online booking, a gallery of our work, a page for each service" /></label>
                        <button className="btn">{t.cta}</button>
                      </>}
                  </form>
                );
                return (
                  <form key={t.offer} action={checkoutAction.bind(null, token, t.offer)} className={`tier ${t.offer === recommended ? "rec" : ""}`}>
                    {t.offer === recommended && <span className="flag">Most popular</span>}
                    <h3>{t.title}</h3>
                    <p className="blurb">{t.blurb}</p>
                    <div className="price"><strong>{money(p.oneTimeCents)}</strong><span>{p.monthlyCents ? `setup + ${money(p.monthlyCents)}/month hosting` : t.offer === "THEME_TWEAKS" ? `one time (theme + ${money(cfg.tweaksCents)} for the changes)` : "one time"}</span></div>
                    <ul>{t.includes.map((x) => <li key={x}>{x}</li>)}</ul>
                    <div className="addons">
                      <span>Add to it</span>
                      {addonsFor(t.offer).map((a: AddonKind) => (
                        <label key={a} className="addon"><input type="checkbox" name="addon" value={a} disabled={!fav} />
                          <span><strong>{ADDON_NAMES[a]}</strong> {addonPrice(a)}<small>{ADDON_DETAILS[a]}</small></span></label>
                      ))}
                    </div>
                    <button className="btn" disabled={!fav} title={fav ? undefined : "Mark your favorite design first"}>{fav ? t.cta : "Pick your favorite first"}</button>
                  </form>
                );
              })}
            </div>
            <div className="trust"><span>🔒 Secure checkout by Stripe</span><span>Your files and site are yours once paid</span><span>Questions? Just reply to our email</span></div>
            <div className="features-wrap">
              <table className="features">
                <thead><tr><th>What&apos;s included</th>{tiers.map((t) => <th key={t.offer} className={t.offer === recommended ? "rec" : ""}>{t.title}</th>)}</tr></thead>
                <tbody>
                  {FEATURES.filter((f) => tiers.some((t) => f.offers[t.offer].kind !== "no")).map((f) => (
                    <tr key={f.name}><td>{f.name}</td>
                      {tiers.map((t) => {
                        const c = f.offers[t.offer];
                        return <td key={t.offer} className={t.offer === recommended ? "rec" : ""}>{c.kind === "included" ? <span className="yes">✓ Included</span> : c.kind === "addon" ? <span className="opt">Add-on {addonPrice(c.addon)}</span> : <span style={{ opacity: .4 }}>—</span>}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div></section>
        );
      })()}

      <footer><div className="wrap">
        <span className="by">Designed by <Logo name={cfg.agencyName} src={cfg.agencyLogo} /></span>
        <span>Questions? Just reply to the email we sent you. · <a href="/terms">Terms and refunds</a> · <a href="/privacy">Privacy</a></span>
      </div></footer>
    </main>
  );
}

type Tier = { offer: OfferKind; title: string; blurb: string; includes: string[]; cta: string };
/** The cards in "Your options". `changes`: sections they've marked ✎ so far. */
const TIERS: Record<OfferKind, (changes: number) => Tier> = {
  TEMPLATE_DOWNLOAD: () => ({ offer: "TEMPLATE_DOWNLOAD", title: "Ready to install", blurb: "The design as a WordPress theme, exactly as you see it. You set it up yourself.",
    includes: ["The full WordPress theme, installable in minutes", "Your details already filled in", "Works with any WordPress host"], cta: "Buy the theme" }),
  THEME_TWEAKS: (changes) => ({ offer: "THEME_TWEAKS", title: "With minor tweaks", blurb: "We make a few small changes first, then send you the theme to set up.",
    includes: ["Everything in the ready-to-install theme", changes ? `The small changes you marked (${changes} so far)` : "A few small changes you ask for", "Colors, wording, photos or the order of sections"], cta: "Buy with tweaks" }),
  HOSTED_SITE: () => ({ offer: "HOSTED_SITE", title: "Done-for-you launch", blurb: "We set up everything and put it live. You don't touch a thing.",
    includes: ["Domain registered or connected", "Fast WordPress hosting with SSL", "The site set up with your details", "Live in about a week"], cta: "Launch my site" }),
  CUSTOM_BUILD: () => ({ offer: "CUSTOM_BUILD", title: "Major changes", blurb: "New features, extra pages or a bigger rework. Tell us what you need and we'll price it.",
    includes: ["New features like online booking, galleries or forms", "Extra pages built in the same style", "Larger layout changes"], cta: "Ask for a quote" }),
};

/** The agency's logo, or its name when no logo is set. light: white, for dark backgrounds. */
function Logo({ name, src, light }: { name: string; src?: string; light?: boolean }) {
  return src ? <img className={`logo${light ? " light" : ""}`} src={src} alt={name} /> : <span className="logo-text">{name}</span>;
}

/** After payment: what happens next, step by step, for the offer they bought. */
function Done({ order, first }: { order: { offer: string; status: string; addons: string[] }; first?: string }) {
  const steps: [string, string][] =
    order.offer === "TEMPLATE_DOWNLOAD" ? [["Payment received", "Thank you. Your receipt is in your inbox."], ["Your theme", "We've emailed a download link, good for 7 days."], [order.addons.includes("INSTALL") ? "We install it" : "Install it", order.addons.includes("INSTALL") ? "Reply with your WordPress login and we'll do the rest within two business days." : "WordPress › Appearance › Themes › Upload."], ["You're live", "Your new site, on your own hosting."]]
    : order.offer === "THEME_TWEAKS" ? [["Payment received", "Thank you. Your receipt is in your inbox."], ["Your changes", "We make the small changes you asked for."], ["Your theme", "We email you the finished theme to download."], [order.addons.includes("INSTALL") ? "We install it" : "You're live", order.addons.includes("INSTALL") ? "Reply with your WordPress login and we'll do the rest." : "Install it on your own hosting and you're live."]]
    : order.offer === "CUSTOM_BUILD" ? [["Payment received", "Thank you. Your receipt is in your inbox."], ["Kickoff", "We'll be in touch within one business day for photos and details."], ["We build it", "Every page in this style, with the changes you asked for."], ["Review and launch", "A private link to check it, then it goes live."]]
    : [["Payment received", "Thank you. Your receipt is in your inbox."], ["Setup", "We register or connect your domain and set up hosting."], ["Your site", "Built in this style with your details."], ["You're live", "Usually within about a week."]];
  const now = order.status === "FULFILLED" ? 3 : 1;
  return (
    <section className="done"><div className="wrap">
      <span className="eyebrow">You&apos;re all set</span>
      <h2>{first ? `Thank you, ${first}.` : "Thank you."} Your new website is on its way.</h2>
      <p className="muted" style={{ fontSize: 18, maxWidth: "56ch" }}>Here&apos;s what happens next. We&apos;ll keep you posted by email at every step.</p>
      <div className="timeline">
        {steps.map(([t, d], i) => <div key={t} className={i === now ? "now" : ""}><b>{String(i + 1).padStart(2, "0")}</b><strong>{t}</strong><p className="muted" style={{ margin: "6px 0 0", fontSize: 14 }}>{d}</p></div>)}
      </div>
    </div></section>
  );
}
