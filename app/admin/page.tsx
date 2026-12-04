import Link from "next/link";
import { db } from "@/core/db";
import { CASE_STUDIES } from "@/services/caseStudy";
import { addClientAction, draftInviteAction, importFileAction, loadCaseStudyAction, loadSampleDataAction, requestConceptsAction, shareLinkAction } from "./actions";
import { PHASES, needsOwner, stageLabel } from "./stages";
import { RowLink } from "./RowLink";
import { AutoRefresh } from "./AutoRefresh";
import { MOVER_LABEL, TRACK, dailyTotals, eventActivity, feedTime, feedbackActivity, greeting, mergeActivity, move, sparkPoints, trackIndex } from "./dashboard";

// Adding a client with a website audits that site during the request.
export const maxDuration = 60;

const money = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const ago = (d: Date) => {
  const m = Math.round((Date.now() - +d) / 60000);
  return m < 60 ? `${Math.max(m, 1)}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The order the queue lists owner tasks in: the closest to a sale first. */
const QUEUE_ORDER = ["READY_TO_INVITE", "CONCEPTS_IN_REVIEW", "NEW"];
const NUDGE_AFTER_MS = 24 * 3600e3;

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ phase?: string; q?: string }> }) {
  const { phase, q } = await searchParams;
  const now = new Date();
  const [clients, pendingEmails, lastImports, events, feedback] = await Promise.all([
    db.client.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        portal: { select: { viewCount: true, lastViewedAt: true } },
        orders: { select: { status: true, oneTimeCents: true, monthlyCents: true, paidAt: true } },
        concepts: { select: { id: true, name: true } },
        _count: { select: { feedback: true } },
      },
    }),
    db.outboundMessage.count({ where: { status: "PENDING_APPROVAL" } }),
    db.importRun.findMany({ orderBy: { startedAt: "desc" }, take: 3 }),
    db.pipelineEvent.findMany({ orderBy: { createdAt: "desc" }, take: 80, include: { client: { select: { businessName: true } } } }),
    db.feedback.findMany({
      orderBy: { updatedAt: "desc" }, take: 10,
      include: { client: { select: { businessName: true } }, concept: { select: { name: true } }, section: { select: { title: true } } },
    }),
  ]);
  const paid = (o: { status: string }) => !["PENDING", "CANCELED"].includes(o.status);
  const allOrders = clients.flatMap((c) => c.orders).filter(paid);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const thisMonth = allOrders.filter((o) => o.paidAt && o.paidAt >= monthStart);
  const salesLine = dailyTotals(allOrders.filter((o) => o.paidAt).map((o) => ({ at: o.paidAt!, cents: o.oneTimeCents })), now);
  const withClient = clients.filter((c) => ["INVITED", "REVIEWING", "FAVORITE_SELECTED", "CHECKOUT_STARTED"].includes(c.stage));
  const opened = withClient.filter((c) => c.portal.some((a) => a.viewCount > 0)).length;
  const needYou = clients.filter((c) => needsOwner(c.stage));
  /** Clients still moving through the pipeline (not delivered, on hold or lost), for the Need you meter. */
  const working = clients.filter((c) => trackIndex(c.stage) >= 0 && c.stage !== "DELIVERED").slice(0, 12);
  const byStage = (s: string) => needYou.filter((c) => c.stage === s).length;
  const needBits = [
    byStage("CONCEPTS_IN_REVIEW") && plural(byStage("CONCEPTS_IN_REVIEW"), "design set") + " to approve",
    byStage("READY_TO_INVITE") && plural(byStage("READY_TO_INVITE"), "invite") + " to send",
    byStage("NEW") && plural(byStage("NEW"), "client") + " to design for",
  ].filter(Boolean);
  const nudges = clients.filter((c) => c.stage === "CHECKOUT_STARTED" && +now - +c.updatedAt > NUDGE_AFTER_MS);
  const queue = [...needYou].sort((a, b) => QUEUE_ORDER.indexOf(a.stage) - QUEUE_ORDER.indexOf(b.stage) || +a.updatedAt - +b.updatedAt);
  const activity = mergeActivity([...events.map(eventActivity), ...feedback.map(feedbackActivity)], 10);

  const active = PHASES.find((p) => p.key === phase);
  const term = q?.trim().toLowerCase();
  const shown = clients.filter((c) =>
    (!active || active.stages.includes(c.stage as never)) &&
    (!term || [c.businessName, c.contactName, c.email, c.city, c.industry].some((v) => v?.toLowerCase().includes(term))));
  const href = (p?: string) => {
    const qs = [p && `phase=${p}`, q && `q=${encodeURIComponent(q)}`].filter(Boolean).join("&");
    return `/admin${qs ? `?${qs}` : ""}#clients`;
  };
  const todo = queue.length + (pendingEmails ? 1 : 0) + nudges.length;

  return (
    <>
      <AutoRefresh />
      <div className="page-head">
        <div>
          <h1>PAWA</h1>
          <p className="muted">
            {greeting(now)}. {todo ? `${plural(todo, "thing needs", "things need")} you.` : "Nothing needs you right now."}{" "}
            {clients.length > needYou.length ? "Everything else is moving on its own." : ""}
          </p>
        </div>
        <a href="#add" className="btn primary">Add clients</a>
      </div>

      <div className="kpis">
        <Link href={href("prepare")} className={`kpi ${needYou.length ? "hot" : ""}`}>
          <span>Need you</span><strong>{needYou.length}</strong>
          <em>{needBits.length ? needBits.join(" · ") : "nothing to make, approve or send"}</em>
          {working.length > 0 && <div className="meter" aria-hidden>{working.map((c, i) => <i key={c.id} className={i < needYou.length ? "f" : ""} />)}</div>}
        </Link>
        <Link href="/admin/outbox" className={`kpi ${pendingEmails ? "hot" : ""}`}><span>Emails to approve</span><strong>{pendingEmails}</strong><em>nothing sends until you do</em></Link>
        <Link href={href("client")} className="kpi">
          <span>With clients</span><strong>{withClient.length}</strong>
          <em>{withClient.length ? `${opened} of ${withClient.length} opened their link` : "no one is reviewing yet"}</em>
          {withClient.length > 0 && <div className="meter" aria-hidden>{withClient.map((c, i) => <i key={c.id} className={i < opened ? "f" : ""} />)}</div>}
        </Link>
        <Link href={href("paid")} className="kpi">
          <span>Sold this month</span><strong>{money(thisMonth.reduce((n, o) => n + o.oneTimeCents, 0))}</strong>
          <em>{thisMonth.length ? plural(thisMonth.length, "order") : allOrders.length ? `${money(allOrders.reduce((n, o) => n + o.oneTimeCents, 0))} all time` : "no orders yet"}{allOrders.some((o) => o.monthlyCents) ? ` · ${money(allOrders.reduce((n, o) => n + (o.monthlyCents ?? 0), 0))}/mo recurring` : ""}</em>
          {salesLine.some((v) => v > 0) && <svg className="spark" width="72" height="26" aria-label="Sales over the last 30 days"><polyline points={sparkPoints(salesLine, 72, 26)} /></svg>}
        </Link>
      </div>

      <section className="flow" aria-label="Pipeline">
        <div className="flow-head"><h2><span className="num">01</span>Pipeline</h2><span className="muted sm">Click a stage to filter the list below</span></div>
        <div className="stages">
          {PHASES.map((p) => {
            const inPhase = clients.filter((c) => p.stages.includes(c.stage as never));
            const mine = inPhase.filter((c) => needsOwner(c.stage)).length;
            return (
              <Link key={p.key} href={active?.key === p.key ? href() : href(p.key)} className={`st ${active?.key === p.key ? "on" : ""}`}>
                <div className="n">{inPhase.length}{mine > 0 && <small>{mine} need{mine === 1 ? "s" : ""} you</small>}</div>
                <div className="lbl">{p.label}</div>
                <div className="chips">
                  {inPhase.slice(0, 3).map((c) => <span key={c.id} className={`chip ${needsOwner(c.stage) ? "you" : ""}`}>{c.businessName}</span>)}
                  {inPhase.length > 3 && <span className="chip more">+{inPhase.length - 3} more</span>}
                  {inPhase.length === 0 && <span className="muted sm">none</span>}
                </div>
                <div className="bar"><b style={{ width: `${clients.length ? Math.round((inPhase.length / clients.length) * 100) : 0}%` }} /></div>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="dash-cols">
        <section className="panel">
          <div className="ph"><h2><span className="num">02</span>Your queue</h2><span className={`status ${todo ? "" : "calm"}`}>{todo ? `${todo} WAITING ON YOU` : "ALL CLEAR"}</span></div>
          {todo === 0 && <p className="muted sm q-empty">Nothing waiting on you. New designs, replies and payments will show up here.</p>}
          {queue.slice(0, 6).map((c, i) => (
            <div key={c.id} className="q">
              <span className="i">{i + 1}</span>
              <div className="q-text">
                <Link href={`/admin/clients/${c.id}`} className="q-name">{c.businessName}</Link>
                <div className="why">{
                  c.stage === "CONCEPTS_IN_REVIEW" ? `${plural(c.concepts.length, "design")} built. Approve the ones to show ${c.contactName?.split(" ")[0] ?? "them"}.`
                  : c.stage === "READY_TO_INVITE" ? (c.email ? "Designs approved. Draft the invite, or text them a link." : "Designs approved. No email on file, so text them a link.")
                  : "No designs yet."
                } <span className="muted">Waiting {ago(c.updatedAt).replace(" ago", "")}.</span></div>
              </div>
              <div className="acts">
                {c.stage === "CONCEPTS_IN_REVIEW" && <Link href={`/admin/clients/${c.id}`} className="btn primary">Review designs</Link>}
                {c.stage === "READY_TO_INVITE" && <>
                  <form action={shareLinkAction.bind(null, c.id)}><button>Get a link</button></form>
                  {c.email && <form action={draftInviteAction.bind(null, c.id)}><button className="primary">Draft invite</button></form>}
                </>}
                {c.stage === "NEW" && <form action={requestConceptsAction.bind(null, c.id)}><button className="primary">Generate designs</button></form>}
              </div>
            </div>
          ))}
          {queue.length > 6 && <Link href={href("prepare")} className="q-more">+{queue.length - 6} more in the client list</Link>}
          {nudges.map((c) => (
            <div key={c.id} className="q">
              <span className="i alt">$</span>
              <div className="q-text"><Link href={`/admin/clients/${c.id}`} className="q-name">{c.businessName}</Link>
                <div className="why">Started checkout {ago(c.updatedAt)} and hasn&apos;t paid. A quick call or text often closes it.</div></div>
              <div className="acts"><Link href={`/admin/clients/${c.id}`} className="btn">Open</Link></div>
            </div>
          ))}
          {pendingEmails > 0 && (
            <div className="q">
              <span className="i alt">✉</span>
              <div className="q-text"><span className="q-name">{plural(pendingEmails, "email")} to approve</span>
                <div className="why">Invites and follow-ups wait for you. Nothing sends until you approve it.</div></div>
              <div className="acts"><Link href="/admin/outbox" className="btn">Open Outbox</Link></div>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="ph"><h2><span className="num">03</span>Live activity</h2><span className="status live" title="This page refreshes itself every minute">LIVE</span></div>
          {activity.length === 0 ? <p className="muted sm q-empty">Client visits, notes, payments and finished designs will show here.</p> : (
            <ol className="feed">
              {activity.map((a, i) => (
                <li key={i} className="ev">
                  <time dateTime={a.at.toISOString()}>{feedTime(a.at, now)}</time>
                  <span className={`d ${a.tone}`} aria-hidden />
                  <span className="t"><Link href={`/admin/clients/${a.clientId}`}>{a.clientName}</Link> {a.text}{a.quote && <em>: &ldquo;{a.quote}&rdquo;</em>}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <div className="list-head" id="clients">
        <h2><span className="num">04</span>{active ? active.label : "All clients"} <span className="muted sm">· {shown.length}{active ? <> · <Link href={href()}>show all</Link></> : null}</span></h2>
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
            <thead><tr><th>Business</th><th>Progress</th><th>Next</th><th>Their link</th><th>Value</th><th>Updated</th></tr></thead>
            <tbody>
              {shown.map((c) => {
                const views = c.portal.reduce((n, a) => n + a.viewCount, 0);
                const last = c.portal.map((a) => a.lastViewedAt).filter((d): d is Date => !!d).sort((a, b) => +b - +a)[0];
                const sold = c.orders.filter(paid);
                const fav = c.concepts.find((x) => x.id === c.favoriteConceptId);
                const at = trackIndex(c.stage);
                const m = move(c.stage);
                const notes = c._count.feedback;
                return (
                  <RowLink key={c.id} href={`/admin/clients/${c.id}`} className={`row-link ${needsOwner(c.stage) ? "you" : ""}`}>
                    <td><Link href={`/admin/clients/${c.id}`} className="biz">{c.businessName}</Link>
                      <div className="muted sm">{[c.contactName, c.industry, c.city].filter(Boolean).join(" · ") || c.email || ""}</div></td>
                    <td>
                      <div className={`track ${at < 0 ? "off" : ""}`} role="img" aria-label={`${stageLabel(c.stage)}${at >= 0 ? `, step ${at + 1} of ${TRACK.length}` : ""}`}>
                        {TRACK.map((s, i) => <i key={s} className={i < at ? "f" : i === at ? `now ${m.who}` : ""} />)}
                      </div>
                      <div className="trk-l">{stageLabel(c.stage)}{fav ? ` · ★ ${fav.name}` : ""}{notes ? ` · ${plural(notes, "note")}` : ""}</div>
                    </td>
                    <td className="act sm">{m.who === "you" ? <><b>You:</b> {m.short}</> : m.who === "client" ? <>Them: {m.short}</> : m.who === "auto" ? <>Nothing to do. PAWA is {m.short}.</> : <span className="muted">{MOVER_LABEL[m.who]}: {m.short}</span>}</td>
                    <td className="sm">{c.portal.length ? (views ? <>{plural(views, "view")}{last && <div className="muted">last {ago(last)}</div>}</> : <span className="muted">not opened</span>) : <span className="muted">none yet</span>}</td>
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
