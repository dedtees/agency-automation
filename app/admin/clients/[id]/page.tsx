import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/core/db";
import { themeSlug } from "@/integrations/templates/wp/theme";
import { findSiteDir } from "@/research/previews";
import { portalUrlFrom } from "@/services/caseStudy";
import { feedbackSummary } from "@/services/portal";
import { approveConceptsAction, holdClientAction, requestConceptsAction, setWebsiteAction, viewAsClientAction } from "../../actions";

// Saving the website audits it during the request.
export const maxDuration = 60;

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const client = await db.client.findUnique({
    where: { id },
    include: {
      concepts: { where: { status: { not: "ARCHIVED" } }, include: { sections: { orderBy: { position: "asc" } } } },
      events: { orderBy: { createdAt: "desc" }, take: 30 },
      orders: { include: { deployment: true, delivery: true } },
      messages: { orderBy: { createdAt: "desc" } },
      sources: true,
      audits: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!client) notFound();
  const summary = await feedbackSummary(db, id);
  const drafts = client.concepts.filter((c) => c.status === "DRAFT");
  const invite = client.messages.find((m) => m.kind === "PORTAL_INVITE");
  const portalUrl = invite ? portalUrlFrom(invite.body) : undefined;

  return (
    <>
      <p><Link href="/admin">← Clients</Link></p>
      <h1>{client.businessName} <span className="pill">{client.stage}</span></h1>
      <p className="muted">{[client.contactName, client.email, client.phone, client.industry, [client.city, client.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</p>

      <form action={setWebsiteAction.bind(null, id)} className="card" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <label htmlFor="website"><strong>Current website</strong></label>
        <input id="website" name="website" inputMode="url" defaultValue={client.website ?? ""} placeholder="theirfirm.com" style={{ minWidth: 260 }} required />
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

      <div className="card" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {["NEW", "CONCEPTS_IN_REVIEW", "READY_TO_INVITE"].includes(client.stage) && (
          <form action={requestConceptsAction.bind(null, id)}><button className="primary">{client.stage === "NEW" ? "Generate concepts" : "Regenerate concepts"}</button></form>
        )}
        {client.concepts.some((c) => c.status === "APPROVED") && (
          <form action={viewAsClientAction.bind(null, id)}><button>View portal as client</button></form>
        )}
        <form action={holdClientAction.bind(null, id)}><button>Put on hold</button></form>
      </div>

      {client.concepts.some((c) => findSiteDir(themeSlug({ name: c.name, client }))) && (
        <div className="card">
          <h3>Full websites</h3>
          <p className="muted">The real WordPress sites built for each concept, every page clickable. The contact form here goes to the thank-you page and sends nothing.</p>
          <p style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {client.concepts.filter((c) => findSiteDir(themeSlug({ name: c.name, client }))).map((c) => (
              <a key={c.id} className="btn primary" href={`/admin/site/${c.id}/`} target="_blank">Open {c.name} website</a>
            ))}
          </p>
        </div>
      )}

      {portalUrl && (
        <div className="card">
          <h3>Client portal link</h3>
          <p><a href={portalUrl} target="_blank">{portalUrl}</a></p>
          <p className="muted">This is the link in the invite email ({invite!.status.replaceAll("_", " ").toLowerCase()}). Anyone with it can see the approved concepts and leave reviews. Opening it yourself counts as client activity; use View portal as client instead.</p>
        </div>
      )}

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

      {summary.length > 0 && (
        <div className="card">
          <h3>Client feedback</h3>
          {summary.map((c) => (
            <div key={c.concept} style={{ marginBottom: 12 }}>
              <strong>{c.concept}</strong>{client.favoriteConceptId && client.concepts.find((x) => x.id === client.favoriteConceptId)?.name === c.concept ? " ★ favorite" : ""}
              {c.overall && <div className="muted">Overall: {c.overall.rating ?? "-"}/5 {c.overall.comment}</div>}
              <table><tbody>{c.sections.map((s) => (
                <tr key={s.section}><td>{s.section}</td><td>{s.rating ? `${s.rating}/5` : "-"}</td><td>{s.comment ?? ""}</td></tr>
              ))}</tbody></table>
            </div>
          ))}
        </div>
      )}

      {client.orders.length > 0 && (
        <div className="card">
          <h3>Orders</h3>
          {client.orders.map((o) => (
            <div key={o.id}>{o.offer} · {o.status} · ${(o.oneTimeCents / 100).toFixed(2)}{o.monthlyCents ? ` + $${(o.monthlyCents / 100).toFixed(2)}/mo` : ""}
              {o.deployment?.siteUrl && <> · <a href={o.deployment.siteUrl}>{o.deployment.siteUrl}</a></>}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h3>History</h3>
        {client.events.map((e) => (
          <div key={e.id} style={{ fontSize: 13 }}><span className="muted">{e.createdAt.toISOString().slice(0, 16).replace("T", " ")}</span> {e.type}{e.toStage ? ` → ${e.toStage}` : ""} <span className="muted">({e.actor})</span></div>
        ))}
      </div>
    </>
  );
}
