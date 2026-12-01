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
  const fb = (conceptId: string, sectionId: string | null) => client.feedback.find((f) => f.conceptId === conceptId && f.sectionId === sectionId);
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

      {client.favoriteConceptId && !paidOrder && (
        <section className="card">
          <h2>Ready to go?</h2>
          <div className="grid">
            <form action={checkoutAction.bind(null, token, "TEMPLATE_DOWNLOAD")} className="card">
              <h3>WordPress template</h3>
              <p>Download the theme and install it on your own WordPress site.</p>
              <p><strong>{money(cfg.pricing.TEMPLATE_DOWNLOAD.oneTimeCents)}</strong> one time</p>
              <button className="primary">Buy template</button>
            </form>
            <form action={checkoutAction.bind(null, token, "HOSTED_SITE")} className="card">
              <h3>We build & host it</h3>
              <p>We set up the site on WordPress, host it, and keep it updated.</p>
              <p><strong>{money(cfg.pricing.HOSTED_SITE.oneTimeCents)}</strong> setup + <strong>{money(cfg.pricing.HOSTED_SITE.monthlyCents!)}</strong>/month</p>
              <button className="primary">Get started</button>
            </form>
          </div>
        </section>
      )}
    </main>
  );
}
