import { existsSync } from "node:fs";
import { join } from "node:path";
import { db } from "@/core/db";
import { themeSlug } from "@/integrations/templates/wp/theme";
import { getConfig } from "@/core/config";
import { findPreview, findSiteDir } from "@/research/previews";
import { conceptHasSite, conceptSiteIsEngine } from "@/services/siteExport";
import { loadPortal, PortalAccessError } from "@/services/portal";
import { SectionPreview } from "../../components/SectionPreview";
import { checkoutAction, favoriteAction } from "./actions";
import type { AddonKind, OfferKind } from "@/core/types";
import { audienceOf } from "@/services/campaigns";
import { ADDON_DETAILS, ADDON_NAMES, FEATURES, OFFER_NAMES, addonPrice, addonsFor } from "@/services/orders";
import { SectionFeedback } from "./SectionFeedback";
import { PreviewGuard } from "./PreviewGuard";
import { GUARD_SCRIPT, watermarkBackground, watermarkCode } from "@/services/protect";

export const dynamic = "force-dynamic";
const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 0 })}`;

export default async function Portal({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ paid?: string; preview?: string }> }) {
  const { token } = await params;
  const { paid, preview } = await searchParams;
  let client;
  try { client = await loadPortal(db, token, { preview: preview === "1" }); }
  catch (e) {
    if (e instanceof PortalAccessError) return <main><h1>Link expired</h1><p>{e.message} Please contact us for a new one.</p></main>;
    throw e;
  }
  const cfg = getConfig();
  const fb = (conceptId: string, sectionId: string | null) => client.feedback.find((f) => f.conceptId === conceptId && f.sectionId === sectionId && !f.target);
  const paidOrder = client.orders.find((o) => o.status !== "PENDING" && o.status !== "CANCELED");

  return (
    <main>
      <PreviewGuard background={watermarkBackground({ business: client.businessName, agency: cfg.agencyName, code: watermarkCode(client.access.id) })}
        label={`PREVIEW · ${client.businessName} · ${watermarkCode(client.access.id)}`} script={GUARD_SCRIPT} />
      {preview === "1" && <div className="card" style={{ borderColor: "var(--warn)" }}>Owner preview. This is what the client sees; ratings you leave here are saved as theirs.</div>}
      <h1>Website concepts for {client.businessName}</h1>
      {paid && <div className="card" style={{ borderColor: "var(--ok)" }}>Thanks! Your payment is being confirmed. We'll email you shortly.</div>}
      <p className="muted">Tick each section: ✓ if it looks good, ✎ if you&apos;d change something (and tell us what). Then mark your favorite. Everything saves as you go, and you can also tick sections right on each website.</p>
      {!paidOrder && (
        <p className="muted" style={{ fontSize: 13 }}>
          A private preview for {client.businessName}, open until {client.access.expiresAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" })}. The designs are {cfg.agencyName}&apos;s work, shared with you to choose from; the website files are yours once you buy.
        </p>
      )}

      {client.concepts.map((c) => (
        <section key={c.id} className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div><h2 style={{ margin: 0 }}>{c.name}</h2><span className="muted">{c.styleDirection}</span>
              {(() => {
                const done = c.sections.filter((s) => fb(c.id, s.id)?.verdict);
                const changes = done.filter((s) => fb(c.id, s.id)?.verdict === "CHANGES").length;
                return <div className="progress">{done.length} of {c.sections.length} sections reviewed{changes ? ` · ${changes} to change` : ""}</div>;
              })()}
            </div>
            {client.favoriteConceptId === c.id
              ? <span className="pill owner">★ Your favorite</span>
              : <form action={favoriteAction.bind(null, token, c.id)}><button>Make this my favorite</button></form>}
          </div>
          {conceptHasSite({ ...c, client }) && (
            <div className="card" style={{ margin: "12px 0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              {!conceptSiteIsEngine({ ...c, client }) && existsSync(join(findSiteDir(themeSlug({ name: c.name, client }))!, "contact")) ? (
                <div>
                  <strong>Your full website is ready to explore</strong>
                  <div className="muted" style={{ fontSize: 13 }}>Every page, with your attorneys, practice areas, results and a working contact form. Click around on your laptop or phone.</div>
                </div>
              ) : (
                <div>
                  <strong>See your home page in this style</strong>
                  <div className="muted" style={{ fontSize: 13 }}>The full home page, with your own details. Open it on your laptop or phone, and tick each part right on the page.</div>
                </div>
              )}
              <a className="btn primary" href={`/p/${token}/site/${c.id}/`} target="_blank" rel="noopener">Open the website</a>
            </div>
          )}
          {conceptSiteIsEngine({ ...c, client }) && (
            <div style={{ margin: "12px 0", borderRadius: 8, border: "1px solid var(--line)", overflow: "hidden", aspectRatio: "16 / 10", position: "relative" }}>
              {/* A live, scaled-down view of the home page (no screenshot exists for an engine-built site). */}
              <iframe src={`/p/${token}/site/${c.id}/`} title={`${c.name} home page`} loading="lazy" tabIndex={-1} aria-hidden="true"
                style={{ position: "absolute", top: 0, left: 0, width: "160%", height: "160%", border: 0, transform: "scale(0.625)", transformOrigin: "0 0", pointerEvents: "none" }} />
              <a href={`/p/${token}/site/${c.id}/`} target="_blank" rel="noopener" style={{ position: "absolute", inset: 0 }} aria-label={`Open the ${c.name} website`} />
            </div>
          )}
          {findPreview(themeSlug({ name: c.name, client }), "desktop-fold") && (
            <div style={{ margin: "12px 0" }}>
              <a href={`/p/${token}/shot/${c.id}/desktop`} target="_blank">
                <img src={`/p/${token}/shot/${c.id}/desktop-fold`} alt={`${c.name} home page on a laptop`} style={{ width: "100%", borderRadius: 8, border: "1px solid var(--line)" }} />
              </a>
              <p className="muted" style={{ fontSize: 13, margin: "4px 0 0" }}>
                Open the <a href={`/p/${token}/shot/${c.id}/desktop`} target="_blank">full page</a> or the <a href={`/p/${token}/shot/${c.id}/mobile`} target="_blank">phone version</a>, then rate each section below.
              </p>
            </div>
          )}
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
        </section>
      ))}

      {client.favoriteConceptId && !paidOrder && (() => {
        const fav = client.concepts.find((c) => c.id === client.favoriteConceptId);
        const changes = client.feedback.filter((f) => f.conceptId === client.favoriteConceptId && f.verdict === "CHANGES").length;
        const recommended: OfferKind = audienceOf(client) === "has-website" ? "CUSTOM_BUILD" : "HOSTED_SITE";
        const tiers: { offer: OfferKind; title: string; blurb: string; includes: string[]; cta: string }[] = [
          { offer: "TEMPLATE_DOWNLOAD", title: "The WordPress theme", blurb: "The design as a ready-to-install WordPress theme. You host and run it yourself.",
            includes: [`The ${fav?.name ?? ""} theme, installable in minutes`, "Your details already filled in", "Works with any WordPress host"],
            cta: "Buy the theme" },
          { offer: "HOSTED_SITE", title: "Done-for-you launch", blurb: "We set up everything and put it live. You don't touch a thing.",
            includes: ["Domain registered or connected", "Fast WordPress hosting with SSL", "The site set up with your details", "Live in about a week"],
            cta: "Launch my site" },
          { offer: "CUSTOM_BUILD", title: "Custom build", blurb: "We take this design all the way: polished, complete and built around your business.",
            includes: [changes ? `Every change you asked for (${changes} so far)` : "Every change you ask for", "Extra pages: services, about, contact, gallery", "Copy written and photos sourced with you", ...(recommended === "CUSTOM_BUILD" ? ["Your old site's content moved over"] : []), "Domain, hosting and launch included"],
            cta: "Start my custom build" },
        ];
        return (
          <section className="card" id="buy">
            <h2 style={{ marginTop: 0 }}>Ready to make {fav?.name ?? "it"} yours?</h2>
            <p className="muted">Pick how far you&apos;d like us to take it. Secure checkout; hosted plans can be canceled anytime.</p>
            <div className="tiers">
              {tiers.map((t) => {
                const p = cfg.pricing[t.offer];
                return (
                  <form key={t.offer} action={checkoutAction.bind(null, token, t.offer)} className={`card tier ${t.offer === recommended ? "rec" : ""}`}>
                    {t.offer === recommended && <span className="pill owner" style={{ alignSelf: "flex-start" }}>Recommended for you</span>}
                    <h3 style={{ margin: 0 }}>{t.title}</h3>
                    <p className="muted" style={{ margin: 0 }}>{t.blurb}</p>
                    <p style={{ margin: "4px 0" }}><strong style={{ fontSize: 24 }}>{money(p.oneTimeCents)}</strong>{p.monthlyCents ? <> setup + {money(p.monthlyCents)}/month hosting</> : " one time"}</p>
                    <ul>{t.includes.map((i) => <li key={i}>{i}</li>)}</ul>
                    <div className="addons">
                      <span className="muted" style={{ fontSize: 13 }}>Add to it:</span>
                      {addonsFor(t.offer).map((a: AddonKind) => (
                        <label key={a} className="addon" title={ADDON_DETAILS[a]}><input type="checkbox" name="addon" value={a} /> <span><strong>{ADDON_NAMES[a]}</strong> ({addonPrice(a)})<br /><span className="muted">{ADDON_DETAILS[a]}</span></span></label>
                      ))}
                    </div>
                    <button className={t.offer === recommended ? "primary" : ""}>{t.cta}</button>
                  </form>
                );
              })}
            </div>
            <h3 style={{ marginBottom: 4 }}>Features</h3>
            <div className="features-wrap">
              <table className="features">
                <thead><tr><th></th>{tiers.map((t) => <th key={t.offer} className={t.offer === recommended ? "rec" : ""}>{OFFER_NAMES[t.offer]}</th>)}</tr></thead>
                <tbody>
                  {FEATURES.map((f) => (
                    <tr key={f.name}>
                      <td>{f.name}</td>
                      {tiers.map((t) => {
                        const c = f.offers[t.offer];
                        return <td key={t.offer} className={t.offer === recommended ? "rec" : ""}>{c.kind === "included" ? <span className="yes">✓ Included</span> : c.kind === "addon" ? <span className="opt">Add-on {addonPrice(c.addon)}</span> : <span className="muted">—</span>}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })()}
    </main>
  );
}
