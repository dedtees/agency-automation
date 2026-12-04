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
import { checkoutAction, favoriteAction } from "./actions";
import type { AddonKind, OfferKind } from "@/core/types";
import { audienceOf } from "@/services/campaigns";
import { ADDON_DETAILS, ADDON_NAMES, FEATURES, OFFER_NAMES, addonPrice, addonsFor } from "@/services/orders";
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

export default async function Portal({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ paid?: string; preview?: string; problem?: string }> }) {
  const { token } = await params;
  const { paid, preview, problem } = await searchParams;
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
          {client.concepts.map((c, i) => <a key={c.id} href={`#c-${c.id}`} className={c.id === client.favoriteConceptId ? "fav" : ""}>{c.id === client.favoriteConceptId && n > 1 ? "★ " : n > 1 ? `${i + 1}. ` : ""}{c.name}</a>)}
          {!paidOrder && <a href="#buy">Your options</a>}
        </nav>
        {!paidOrder && <span className="open">Private preview · open until {day(client.access.expiresAt)}</span>}
      </div></header>

      {problem && <div className="banner problem" role="alert">{problem === "checkout" ? "Sorry, we couldn't open checkout just now. Nothing was charged. Please try again in a minute, or reply to our email and we'll sort it out." : "Sorry, that didn't save. Please try again in a minute."}</div>}
      {preview === "1" && <div className="banner owner">Owner preview. This is what the client sees; ticks you leave here are saved as theirs.</div>}

      {paidOrder ? <Done order={paidOrder} concept={fav?.name ?? "your new website"} first={first} /> : (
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
                <span className="eyebrow">{n > 1 ? `Option ${String(i + 1).padStart(2, "0")}` : "Your design"}</span>
                <h2>{c.name}</h2>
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
                    {live ? <ScaledFrame src={site(c.id)} width={1440} height={900} title={`${c.name} on a laptop`} />
                      : <img className="shot" src={`/p/${token}/shot/${c.id}/desktop-fold`} alt={`${c.name} home page on a laptop`} />}
                  </div>
                  <div className="base" />
                </div>
                <div className="phone">
                  {live ? <ScaledFrame src={site(c.id)} width={390} height={844} title={`${c.name} on a phone`} />
                    : <img className="shot" src={`/p/${token}/shot/${c.id}/mobile`} alt={`${c.name} home page on a phone`} />}
                </div>
                {href && <a className="stage-link" href={href} target="_blank" rel="noopener" aria-label={`Explore the ${c.name} website`} />}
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
        const hasSite = audienceOf(client) === "has-website";
        // Without the hosted offer, the custom build (which includes domain, hosting and launch) is the done-for-you choice.
        const recommended: OfferKind = hasSite || !cfg.hostedSiteOffer ? "CUSTOM_BUILD" : "HOSTED_SITE";
        const tiers: { offer: OfferKind; title: string; blurb: string; includes: string[]; cta: string }[] = [
          { offer: "TEMPLATE_DOWNLOAD", title: "The WordPress theme", blurb: "The design as a ready-to-install WordPress theme. You host and run it yourself.",
            includes: [`The ${fav?.name ?? "design"} theme, installable in minutes`, "Your details already filled in", "Works with any WordPress host"],
            cta: "Buy the theme" },
          { offer: "HOSTED_SITE", title: "Done-for-you launch", blurb: "We set up everything and put it live. You don't touch a thing.",
            includes: ["Domain registered or connected", "Fast WordPress hosting with SSL", "The site set up with your details", "Live in about a week"],
            cta: "Launch my site" },
          { offer: "CUSTOM_BUILD", title: "Custom build", blurb: "We take this design all the way: polished, complete and built around your business.",
            includes: [changes ? `Every change you asked for (${changes} so far)` : "Every change you ask for", "Extra pages: services, about, contact, gallery", "Copy written and photos sourced with you", ...(hasSite ? ["Your old site's content moved over"] : []), "Domain, hosting and launch included"],
            cta: "Start my custom build" },
        ].filter((t) => t.offer !== "HOSTED_SITE" || cfg.hostedSiteOffer) as { offer: OfferKind; title: string; blurb: string; includes: string[]; cta: string }[];
        return (
          <section className="buy" id="buy"><div className="wrap">
            <span className="eyebrow">Your options</span>
            <h2>{fav ? <>Make <em style={{ color: "var(--gold-2)" }}>{fav.name}</em> yours.</> : "When you've found the one."}</h2>
            <p className="lead">{fav
              ? "Pick how far you'd like us to take it. Secure checkout by card, and hosted plans can be canceled anytime."
              : "Mark your favorite design above, then choose how far you'd like us to take it. Here's what each option includes."}
              {" "}By buying, you agree to our <a href="/terms" target="_blank" style={{ color: "inherit" }}>terms and refund policy</a>.</p>
            <div className="tiers">
              {tiers.map((t) => {
                const p = cfg.pricing[t.offer];
                return (
                  <form key={t.offer} action={checkoutAction.bind(null, token, t.offer)} className={`tier ${t.offer === recommended ? "rec" : ""}`}>
                    {t.offer === recommended && <span className="flag">Recommended for you</span>}
                    <h3>{t.title}</h3>
                    <p className="blurb">{t.blurb}</p>
                    <div className="price"><strong>{money(p.oneTimeCents)}</strong><span>{p.monthlyCents ? `setup + ${money(p.monthlyCents)}/month hosting` : "one time"}</span></div>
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
                <thead><tr><th>What&apos;s included</th>{tiers.map((t) => <th key={t.offer} className={t.offer === recommended ? "rec" : ""}>{OFFER_NAMES[t.offer]}</th>)}</tr></thead>
                <tbody>
                  {FEATURES.map((f) => (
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

/** The agency's logo, or its name when no logo is set. light: white, for dark backgrounds. */
function Logo({ name, src, light }: { name: string; src?: string; light?: boolean }) {
  return src ? <img className={`logo${light ? " light" : ""}`} src={src} alt={name} /> : <span className="logo-text">{name}</span>;
}

/** After payment: what happens next, step by step, for the offer they bought. */
function Done({ order, concept, first }: { order: { offer: string; status: string; addons: string[] }; concept: string; first?: string }) {
  const steps: [string, string][] =
    order.offer === "TEMPLATE_DOWNLOAD" ? [["Payment received", "Thank you. Your receipt is in your inbox."], ["Your theme", "We've emailed a download link, good for 7 days."], [order.addons.includes("INSTALL") ? "We install it" : "Install it", order.addons.includes("INSTALL") ? "Reply with your WordPress login and we'll do the rest within two business days." : "WordPress › Appearance › Themes › Upload."], ["You're live", "Your new site, on your own hosting."]]
    : order.offer === "CUSTOM_BUILD" ? [["Payment received", "Thank you. Your receipt is in your inbox."], ["Kickoff", "We'll be in touch within one business day for photos and details."], ["We build it", "Every page in this style, with the changes you asked for."], ["Review and launch", "A private link to check it, then it goes live."]]
    : [["Payment received", "Thank you. Your receipt is in your inbox."], ["Setup", "We register or connect your domain and set up hosting."], ["Your site", "Built in this style with your details."], ["You're live", "Usually within about a week."]];
  const now = order.status === "FULFILLED" ? 3 : 1;
  return (
    <section className="done"><div className="wrap">
      <span className="eyebrow">You&apos;re all set</span>
      <h2>{first ? `Thank you, ${first}.` : "Thank you."} {concept} is on its way.</h2>
      <p className="muted" style={{ fontSize: 18, maxWidth: "56ch" }}>Here&apos;s what happens next. We&apos;ll keep you posted by email at every step.</p>
      <div className="timeline">
        {steps.map(([t, d], i) => <div key={t} className={i === now ? "now" : ""}><b>{String(i + 1).padStart(2, "0")}</b><strong>{t}</strong><p className="muted" style={{ margin: "6px 0 0", fontSize: 14 }}>{d}</p></div>)}
      </div>
    </div></section>
  );
}
