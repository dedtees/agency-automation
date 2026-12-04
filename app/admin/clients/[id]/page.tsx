import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/core/db";
import { themeSlug } from "@/integrations/templates/wp/theme";
import { parseProfile } from "@/research/profile";
import { conceptHasSite } from "@/services/siteExport";
import { portalUrlFrom } from "@/services/caseStudy";
import { feedbackSummary } from "@/services/portal";
import { getConfig } from "@/core/config";
import type { AddonKind, OfferKind } from "@/core/types";
import { ADDON_NAMES, OFFER_NAMES } from "@/services/orders";
import { watermarkCode } from "@/services/protect";
import { StagePill, needsOwner, nextStep, stageLabel } from "../../stages";
import { finishTweaksAction, launchOrderAction, extendLinksAction, revokeLinksAction, approveConceptsAction, draftInviteAction, shareLinkAction, holdClientAction, requestConceptsAction, researchSiteAction, setWebsiteAction, uploadSitePagesAction, viewAsClientAction } from "../../actions";

// Saving the website audits it during the request.
export const maxDuration = 60;

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ link?: string }> }) {
  const { id } = await params;
  const { link } = await searchParams;
  const client = await db.client.findUnique({
    where: { id },
    include: {
      concepts: { where: { status: { not: "ARCHIVED" } }, include: { sections: { orderBy: { position: "asc" } } } },
      events: { orderBy: { createdAt: "desc" }, take: 30 },
      orders: { include: { deployment: true, delivery: true } },
      messages: { orderBy: { createdAt: "desc" } },
      sources: true,
      audits: { orderBy: { createdAt: "desc" }, take: 1 },
      portal: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!client) notFound();
  const summary = await feedbackSummary(db, id);
  const drafts = client.concepts.filter((c) => c.status === "DRAFT");
  const invite = client.messages.find((m) => m.kind === "PORTAL_INVITE");
  const portalUrl = invite ? portalUrlFrom(invite.body) : undefined;

  return (
    <>
      <p className="crumb"><Link href="/admin">← All clients</Link></p>
      <header className="client-head">
        <div>
          <h1>{client.businessName}</h1>
          <p className="muted">{[client.contactName, client.email, client.phone, client.industry, [client.city, client.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</p>
          <p><StagePill stage={client.stage} />{client.unsubscribedAt && <> <span className="pill owner">unsubscribed {client.unsubscribedAt.toISOString().slice(0, 10)}</span></>}</p>
        </div>
        <div className="head-actions">
          {["NEW", "CONCEPTS_IN_REVIEW", "READY_TO_INVITE"].includes(client.stage) && (
            <form action={requestConceptsAction.bind(null, id)}><button className="primary">{client.stage === "NEW" ? "Generate concepts" : "Regenerate concepts"}</button></form>
          )}
          {client.concepts.some((c) => c.status === "APPROVED") && (
            <form action={viewAsClientAction.bind(null, id)}><button>View portal as client</button></form>
          )}
          <form action={holdClientAction.bind(null, id)}><button>Put on hold</button></form>
        </div>
      </header>
      {nextStep(client.stage) && <div className={`next-step ${needsOwner(client.stage) ? "you" : ""}`}><strong>Next:</strong> {nextStep(client.stage)}</div>}

      <div className="cols">
        <div className="col-main">
          {link && (
            <div className="card" style={{ borderColor: "var(--ok)" }}>
              <h3 style={{ marginTop: 0 }}>Portal link to share</h3>
              <p><a href={`/p/${link}`} target="_blank">{`${getConfig().appUrl}/p/${link}`}</a></p>
              <p className="muted">Text it or read it out on the phone. It&apos;s private to {client.businessName} and expires in {getConfig().portalLinkDays} days. Copy it now: it isn&apos;t shown again.</p>
            </div>
          )}

          {drafts.length > 0 && (
            <form action={approveConceptsAction.bind(null, id)} className="card">
              <h3>Concepts waiting for your approval</h3>
              <p className="muted">Approved concepts become visible in the client's portal and an invite email is drafted for your review.</p>
              {drafts.map((c) => (
                <label key={c.id} style={{ display: "block" }}>
                  <input type="checkbox" name="conceptId" value={c.id} defaultChecked style={{ width: "auto" }} /> {c.name}{" "}
                  <a href={`/admin/preview/${c.id}`} target="_blank">preview</a> <span className="muted">{c.styleDirection}</span>
                </label>
              ))}
              <p><button className="primary">Approve selected</button></p>
            </form>
          )}

          {["READY_TO_INVITE", "INVITED", "REVIEWING"].includes(client.stage) && !client.messages.some((m) => m.kind === "PORTAL_INVITE" && ["PENDING_APPROVAL", "APPROVED", "SENT"].includes(m.status)) && !client.unsubscribedAt && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Invite them to see their designs</h3>
              {!client.email && <p className="muted">No email on file{client.phone ? <>. Call them at <a href={`tel:${client.phone}`}>{client.phone}</a></> : ""}: &ldquo;Hi, this is {getConfig().agencyName}. We noticed {client.businessName} doesn&apos;t have a website, so we designed a few options for you, free to look at. Can I text or email you the private link?&rdquo;</p>}
              <div className="form-row">
                <form action={draftInviteAction.bind(null, id)} className="form-row">
                  {!client.email && <input name="email" type="email" placeholder="Their email" required style={{ width: 240 }} />}
                  <button className="primary">Draft invite email</button>
                </form>
                <form action={shareLinkAction.bind(null, id)}><button>Get a link to text them</button></form>
              </div>
            </div>
          )}

          {summary.length > 0 && (
            <div className="card">
              <h3>Client feedback</h3>
              {summary.map((c) => (
                <div key={c.concept} style={{ marginBottom: 12 }}>
                  <strong>{c.concept}</strong>{client.favoriteConceptId && client.concepts.find((x) => x.id === client.favoriteConceptId)?.name === c.concept ? " ★ favorite" : ""}
                  <span className="muted"> · {c.approved} of {c.total} approved{c.changes ? `, ${c.changes} need changes` : ""}</span>
                  {c.overall && (c.overall.verdict || c.overall.comment) && <div className="muted">Overall: {c.overall.verdict === "APPROVED" ? "✓ looks good" : c.overall.verdict === "CHANGES" ? "✎ needs changes" : ""} {c.overall.comment}</div>}
                  <table><tbody>{c.sections.map((s) => (
                    <tr key={s.section}><td>{s.section}</td>
                      <td>{s.verdict === "APPROVED" ? <span style={{ color: "var(--ok)" }}>✓ Looks good</span> : s.verdict === "CHANGES" ? <span style={{ color: "var(--warn)" }}>✎ Needs changes</span> : s.rating ? `${s.rating}/5` : <span className="muted">not reviewed</span>}</td>
                      <td>{s.comment ?? ""}</td></tr>
                  ))}{c.site.map((s) => (
                    <tr key={s.section}><td>{s.section} <span className="muted">(on the site)</span></td>
                      <td>{s.verdict === "APPROVED" ? <span style={{ color: "var(--ok)" }}>✓ Looks good</span> : s.verdict === "CHANGES" ? <span style={{ color: "var(--warn)" }}>✎ Needs changes</span> : <span className="muted">note</span>}</td>
                      <td>{s.comment ?? ""}</td></tr>
                  ))}</tbody></table>
                </div>
              ))}
            </div>
          )}

          {client.orders.length > 0 && (
            <div className="card">
              <h3>Orders</h3>
              {client.orders.map((o) => (
                <div key={o.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "4px 0" }}>
                  <span>{OFFER_NAMES[o.offer as OfferKind] ?? o.offer}{o.addons.length ? ` + ${o.addons.map((a) => ADDON_NAMES[a as AddonKind] ?? a).join(", ")}` : ""} · {o.status} · ${(o.oneTimeCents / 100).toFixed(2)}{o.monthlyCents ? ` + $${(o.monthlyCents / 100).toFixed(2)}/mo` : ""}</span>
                  {o.deployment?.siteUrl && <a href={o.deployment.siteUrl}>{o.deployment.siteUrl}</a>}
                  {o.offer === "CUSTOM_BUILD" && o.status === "FULFILLING" && <form action={launchOrderAction.bind(null, o.id, id)}><button className="primary">Build finished: launch site</button></form>}
                  {o.offer === "THEME_TWEAKS" && o.status === "FULFILLING" && (
                    <form action={finishTweaksAction.bind(null, o.id, id)} className="row">
                      <label>Changed theme (.zip, optional) <input type="file" name="theme" accept=".zip,application/zip" /></label>
                      <button className="primary">Tweaks done: send the theme</button>
                    </form>
                  )}
                </div>
              ))}
            </div>
          )}

          {client.concepts.some((c) => conceptHasSite({ ...c, client })) && (
            <div className="card">
              <h3>Full websites</h3>
              <p className="muted">The real WordPress sites built for each concept, every page clickable. The contact form here goes to the thank-you page and sends nothing.</p>
              <p style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {client.concepts.filter((c) => conceptHasSite({ ...c, client })).map((c) => (
                  <a key={c.id} className="btn primary" href={`/admin/site/${c.id}/`} target="_blank">Open {c.name} website</a>
                ))}
              </p>
            </div>
          )}

          {(() => {
            const p = parseProfile(client.profile);
            const last = client.events.find((e) => ["SITE_RESEARCHED", "RESEARCH_BLOCKED", "RESEARCH_FAILED"].includes(e.type));
            const d: any = last?.data ?? {};
            const manual = p && (!p.source || p.source.kind === "manual");
            const fromListing = p?.source?.kind === "google";
            return (
              <div className="card">
                <h3>What we know from their site</h3>
                {manual ? <p className="muted">Hand-written research profile. The engine fills the house styles from it.</p>
                  : p ? (
                    <>
                      <p>{p.shortName} · {p.phone || "no phone found"} · {p.serviceGroups.reduce((n, g) => n + g.groups.length, 0)} services · {p.team.length} people ({p.team.filter((m) => m.photo).length} with photos) · {p.testimonials.length} reviews · {p.photos.length} photos</p>
                      {p.toConfirm.length > 0 && <p className="muted">{p.toConfirm.join(". ")}.</p>}
                      {(() => {
                        const label: Record<string, string> = { site: "their site", archive: "the Internet Archive's copy of their site", upload: "pages you uploaded", google: "their Google listing" };
                        const by = new Map<string, string[]>();
                        for (const [fact, f] of Object.entries(p.facts)) by.set(f.source, [...(by.get(f.source) ?? []), fact]);
                        return by.size ? (
                          <ul className="muted" style={{ fontSize: 13, margin: "4px 0" }}>
                            {[...by].map(([src, list]) => {
                              const first = Object.values(p.facts).find((f) => f.source === src);
                              return <li key={src}>From {first?.url ? <a href={first.url} target="_blank" rel="noreferrer">{label[src]}</a> : label[src]}{src === "archive" && first?.at ? ` (${first.at.slice(0, 10)})` : ""}: {list.join(", ")}</li>;
                            })}
                          </ul>
                        ) : null;
                      })()}
                      {fromListing ? <p className="muted" style={{ fontSize: 13 }}>They have no website, so this first draft comes from their Google listing{p.source?.url ? <> (<a href={p.source.url} target="_blank" rel="noreferrer">open it</a>)</> : null}. Generate concepts to see the three house styles filled with it; once they have a site or send their details, save it under Current website to replace this.</p> : <p className="muted" style={{ fontSize: 13 }}>Read from {p.source?.pages.length ?? 0} pages{p.source?.at ? ` on ${p.source.at.slice(0, 10)}` : ""}. Generate concepts to see Civic, Gallery and Main Street filled with it.</p>}
                    </>
                  ) : <p className="muted">Nothing yet. Save their website under Current website and it's read automatically.</p>}
                {last?.type === "RESEARCH_BLOCKED" && (
                  <p><strong>Their site blocks automated reading</strong> (a "Verify you are human" check), and the Internet Archive has no readable copy of it. Open each page in your browser, save it (File › Save Page As, “Webpage, HTML only”), and upload the files below: the home page first, then About, Attorneys, Practice areas and Testimonials.</p>
                )}
                {last?.type === "RESEARCH_FAILED" && <p className="muted">Last try failed: {String(d.error ?? "")}</p>}
                {!manual && (
                  <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "end" }}>
                    {client.website && <form action={researchSiteAction.bind(null, id)}><button>Read their site again</button></form>}
                    <form action={uploadSitePagesAction.bind(null, id)} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <label htmlFor="pages">Or upload saved pages</label>
                      <input id="pages" type="file" name="pages" accept=".html,.htm,text/html" multiple required />
                      <button>Read uploaded pages</button>
                    </form>
                  </div>
                )}
              </div>
            );
          })()}

          {client.audits[0] && (() => {
            const r: any = client.audits[0].report;
            return (
              <div className="card">
                <h3>Current site audit <span className="muted" style={{ fontSize: 13 }}>{client.audits[0].createdAt.toISOString().slice(0, 10)}</span></h3>
                <p className="muted">PHP {r.stack.php.version ?? "?"} ({r.stack.php.status}) · WordPress {r.stack.wordpress ?? "?"} · theme {r.stack.theme.name ?? r.stack.theme.slug ?? "?"} · {r.summary.critical} critical, {r.summary.high} high, {r.summary.medium} medium, {r.summary.low} low</p>
                <ul>{r.findings.slice(0, 8).map((f: any) => <li key={f.id}><strong>{f.severity}</strong>: {f.title}</li>)}</ul>
              </div>
            );
          })()}
        </div>
        <aside className="col-side">
          <form action={setWebsiteAction.bind(null, id)} className="card site-form">
            <h3><label htmlFor="website">Current website</label></h3>
            <input id="website" name="website" inputMode="url" defaultValue={client.website ?? ""} placeholder="theirfirm.com" required />
            <button>{client.website ? "Save and re-audit" : "Save and audit"}</button>
            {client.website && <a href={client.website.startsWith("http") ? client.website : `https://${client.website}`} target="_blank" rel="noreferrer">Open</a>}
            {(() => {
              const v: any = (client.audits[0]?.report as any)?.voice;
              const failed = client.events.find((e) => e.type === "SITE_AUDIT_FAILED" || e.type === "SITE_AUDITED");
              if (failed?.type === "SITE_AUDIT_FAILED") return <span className="muted" style={{ width: "100%" }}>Couldn't reach the site on the last try: {String((failed.data as any)?.error ?? "")}</span>;
              if (!client.audits[0]) return <span className="muted" style={{ width: "100%" }}>Not audited yet. Concepts will use plain wording until it is.</span>;
              return <span className="muted" style={{ width: "100%" }}>{v?.offerCta || v?.offer ? <>Their lead offer: <strong>{v.offerCta ?? v.offer}</strong>{v.headline ? <> · headline: “{v.headline}”</> : null}. Concepts lead with it.</> : "No lead offer found on their site; concepts use plain wording."}</span>;
            })()}
          </form>

          {portalUrl && (
            <div className="card">
              <h3>Client portal link</h3>
              <p><a href={portalUrl} target="_blank">{portalUrl}</a></p>
              <p className="muted">This is the link in the invite email ({invite!.status.replaceAll("_", " ").toLowerCase()}). Anyone with it can see the approved concepts and leave reviews. Opening it yourself counts as client activity; use View portal as client instead.</p>
            </div>
          )}

          {client.portal.length > 0 && (() => {
            const now = new Date();
            const live = client.portal.filter((a) => !a.revokedAt && a.expiresAt > now);
            const views = client.portal.reduce((n, a) => n + a.viewCount, 0);
            return (
              <div className="card">
                <h3 style={{ marginTop: 0 }}>Preview links</h3>
                <p className="muted" style={{ fontSize: 13 }}>
                  {live.length ? `${live.length} live, open until ${new Date(Math.max(...live.map((a) => +a.expiresAt))).toISOString().slice(0, 10)}` : "None live: the client sees “Link expired”"} · {views} views{client.portal.find((a) => a.lastViewedAt) ? `, last ${client.portal.filter((a) => a.lastViewedAt).sort((a, b) => +b.lastViewedAt! - +a.lastViewedAt!)[0].lastViewedAt!.toISOString().slice(0, 16).replace("T", " ")} UTC` : ""}.
                  Link codes: {client.portal.map((a) => watermarkCode(a.id)).slice(0, 4).join(", ")}.
                </p>
                <div className="form-row">
                  <form action={extendLinksAction.bind(null, id)}><button>Give them 14 more days</button></form>
                  {live.length > 0 && <form action={revokeLinksAction.bind(null, id)}><button>Turn off all links</button></form>}
                </div>
              </div>
            );
          })()}

          <div className="card history">
            <h3>History</h3>
            {client.events.map((e) => (
              <div key={e.id} className="ev"><span className="muted">{e.createdAt.toISOString().slice(0, 16).replace("T", " ")}</span> {e.type.replaceAll("_", " ").toLowerCase()}{e.toStage ? ` → ${stageLabel(e.toStage)}` : ""} <span className="muted">({e.actor})</span></div>
            ))}
          </div>
        </aside>
      </div>
    </>
  );
}
