import Link from "next/link";
import { db } from "@/core/db";
import { CASE_STUDIES } from "@/services/caseStudy";
import { addClientAction, importFileAction, loadCaseStudyAction, loadSampleDataAction } from "./actions";
import { PHASES, StagePill, needsOwner, nextStep } from "./stages";
import { RowLink } from "./RowLink";

// Adding a client with a website audits that site during the request.
export const maxDuration = 60;

const money = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const ago = (d: Date) => {
  const m = Math.round((Date.now() - +d) / 60000);
  return m < 60 ? `${Math.max(m, 1)}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ phase?: string; q?: string }> }) {
  const { phase, q } = await searchParams;
  const [clients, pendingEmails, lastImports] = await Promise.all([
    db.client.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        portal: { select: { viewCount: true, lastViewedAt: true } },
        orders: { select: { status: true, oneTimeCents: true, monthlyCents: true } },
        concepts: { select: { id: true, name: true } },
      },
    }),
    db.outboundMessage.count({ where: { status: "PENDING_APPROVAL" } }),
    db.importRun.findMany({ orderBy: { startedAt: "desc" }, take: 3 }),
  ]);
  const paid = (o: { status: string }) => !["PENDING", "CANCELED"].includes(o.status);
  const allOrders = clients.flatMap((c) => c.orders).filter(paid);
  const withClient = clients.filter((c) => ["INVITED", "REVIEWING", "FAVORITE_SELECTED", "CHECKOUT_STARTED"].includes(c.stage));
  const needYou = clients.filter((c) => needsOwner(c.stage));
  const active = PHASES.find((p) => p.key === phase);
  const term = q?.trim().toLowerCase();
  const shown = clients.filter((c) =>
    (!active || active.stages.includes(c.stage as never)) &&
    (!term || [c.businessName, c.contactName, c.email, c.city, c.industry].some((v) => v?.toLowerCase().includes(term))));
  const href = (p?: string) => {
    const qs = [p && `phase=${p}`, q && `q=${encodeURIComponent(q)}`].filter(Boolean).join("&");
    return `/admin${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>PAWA</h1>
          <p className="muted">Pinpoint Automated Website Agency · every client in the pipeline, most recent activity first</p>
        </div>
        <a href="#add" className="btn primary">Add clients</a>
      </div>

      <div className="kpis">
        <Link href={href("prepare")} className={`kpi ${needYou.length ? "hot" : ""}`}><span>Need you</span><strong>{needYou.length}</strong><em>designs to make, approve or send</em></Link>
        <Link href="/admin/outbox" className={`kpi ${pendingEmails ? "hot" : ""}`}><span>Emails to approve</span><strong>{pendingEmails}</strong><em>nothing sends until you do</em></Link>
        <Link href={href("client")} className="kpi"><span>With clients</span><strong>{withClient.length}</strong><em>{withClient.filter((c) => c.portal.some((a) => a.viewCount > 0)).length} have opened their link</em></Link>
        <Link href={href("paid")} className="kpi"><span>Sold</span><strong>{money(allOrders.reduce((n, o) => n + o.oneTimeCents, 0))}</strong><em>{allOrders.length} order{allOrders.length === 1 ? "" : "s"}{allOrders.some((o) => o.monthlyCents) ? ` · ${money(allOrders.reduce((n, o) => n + (o.monthlyCents ?? 0), 0))}/mo recurring` : ""}</em></Link>
      </div>

      <div className="phases">
        <Link href={href()} className={!active ? "on" : ""}>All <b>{clients.length}</b></Link>
        {PHASES.map((p) => {
          const n = clients.filter((c) => p.stages.includes(c.stage as never)).length;
          return <Link key={p.key} href={href(p.key)} className={active?.key === p.key ? "on" : ""}>{p.label} <b>{n}</b></Link>;
        })}
        <form className="search" action="/admin">
          {phase && <input type="hidden" name="phase" value={phase} />}
          <input name="q" defaultValue={q} placeholder="Search name, email, town…" aria-label="Search clients" />
        </form>
      </div>

      {clients.length === 0 ? (
        <div className="card empty">
          <strong>No clients yet.</strong> Add one below, find some on the <Link href="/admin/leads">Leads</Link> page, or{" "}
          <form action={loadSampleDataAction} style={{ display: "inline" }}><button className="primary">load 4 sample clients</button></form>{" "}
          to try the flow.
        </div>
      ) : (
        <div className="table-card">
          <table className="clients">
            <thead><tr><th>Business</th><th>Stage</th><th>Next step</th><th>Their link</th><th>Value</th><th>Updated</th></tr></thead>
            <tbody>
              {shown.map((c) => {
                const views = c.portal.reduce((n, a) => n + a.viewCount, 0);
                const last = c.portal.map((a) => a.lastViewedAt).filter((d): d is Date => !!d).sort((a, b) => +b - +a)[0];
                const sold = c.orders.filter(paid);
                const fav = c.concepts.find((x) => x.id === c.favoriteConceptId);
                return (
                  <RowLink key={c.id} href={`/admin/clients/${c.id}`} className={`row-link ${needsOwner(c.stage) ? "you" : ""}`}>
                    <td><Link href={`/admin/clients/${c.id}`} className="biz">{c.businessName}</Link>
                      <div className="muted sm">{[c.contactName, c.industry, c.city].filter(Boolean).join(" · ") || c.email || ""}</div></td>
                    <td><StagePill stage={c.stage} />{fav && <div className="muted sm">★ {fav.name}</div>}</td>
                    <td className="sm">{nextStep(c.stage) ?? ""}</td>
                    <td className="sm">{c.portal.length ? (views ? <>{views} view{views === 1 ? "" : "s"}{last && <div className="muted">last {ago(last)}</div>}</> : <span className="muted">not opened</span>) : <span className="muted">none yet</span>}</td>
                    <td className="sm">{sold.length ? money(sold.reduce((n, o) => n + o.oneTimeCents, 0)) : <span className="muted">none yet</span>}</td>
                    <td className="muted sm">{ago(c.updatedAt)}</td>
                  </RowLink>
                );
              })}
              {shown.length === 0 && <tr><td colSpan={6} className="muted">No clients match.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      <h2 id="add" className="section-title">Add clients</h2>
      <div className="grid">
        <div className="card">
          <h3>Add one client</h3>
          <form action={addClientAction} style={{ display: "grid", gap: 8 }}>
            <input name="businessName" placeholder="Business name *" required />
            <input name="contactName" placeholder="Contact name" />
            <input name="email" type="email" placeholder="Email" />
            <input name="website" inputMode="url" placeholder="Current website (e.g. theirfirm.com)" aria-label="Current website" />
            <div className="two"><input name="industry" placeholder="Industry" /><input name="city" placeholder="City" /></div>
            <button className="primary">Add client</button>
            <span className="muted sm">With a website, we audit it right away so the designs lead with the client&apos;s own offer and wording.</span>
          </form>
        </div>
        <div className="card">
          <h3>Import a spreadsheet</h3>
          <form action={importFileAction} style={{ display: "grid", gap: 8 }}>
            <select name="source" defaultValue="discord_sheet">
              <option value="discord_sheet">Discord spreadsheet</option>
              <option value="quickbooks_csv">QuickBooks customer export</option>
            </select>
            <input type="file" name="file" accept=".csv,.xlsx" />
            <button className="primary">Import</button>
          </form>
          {lastImports.map((r) => (
            <div key={r.id} className="muted sm" style={{ marginTop: 6 }}>
              {r.source}: {r.created} new, {r.updated} updated, {r.skipped} unchanged{Array.isArray(r.errors) && r.errors.length ? `, ${r.errors.length} rejected` : ""}
            </div>
          ))}
          <p className="muted sm">The QuickBooks API isn&apos;t connected yet; use its customer export for now.</p>
        </div>
        <div className="card">
          <h3>Find businesses without a website</h3>
          <p className="muted sm">Search Google for a trade and town, then approve the ones worth pitching.</p>
          <Link href="/admin/leads" className="btn">Go to Leads</Link>
          <h3 style={{ marginTop: 18 }}>Case studies</h3>
          <div className="btn-row">
            {CASE_STUDIES.map((c) => (
              <form key={c.slug} action={loadCaseStudyAction.bind(null, c.slug)}><button>Load {c.label}</button></form>
            ))}
          </div>
          <p className="muted sm">Imports the client with its site audit and researched designs, ready for your approval. Nothing is sent.</p>
        </div>
      </div>
    </>
  );
}
