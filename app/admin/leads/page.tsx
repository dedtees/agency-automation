import Link from "next/link";
import { getConfig } from "@/core/config";
import { db } from "@/core/db";
import { TRADES } from "@/intake/industries";
import { describeCriteria, parseCriteria } from "@/intake/leadCriteria";
import { CriteriaFields } from "./CriteriaFields";
import { LEAD_DETAIL_DAYS } from "@/services/leads";
import { MAX_PER_RUN, SCHEDULE_TZ, WEEKDAYS, describeRun, describeSchedule } from "@/services/schedules";
import {
  approveLeadAction, createLeadSearchAction, createScheduleAction, deleteScheduleAction, pauseScheduleAction, rejectLeadAction,
  rerunLeadSearchAction, resumeScheduleAction, runScheduleNowAction, stopLeadSearchAction,
} from "../actions";

// A search reads up to three pages of Google results during the request.
export const maxDuration = 60;

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

const when = (d: Date) => d.toLocaleString("en-US", { timeZone: SCHEDULE_TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).replace(":00", "");
const ACTION_LABEL: Record<string, string> = {
  find: "Add them to my review list",
  build: "Approve the best ones and build their designs for my review",
  ready: "Approve the best ones and their designs, ready to contact",
};

export default async function Leads({ searchParams }: { searchParams: Promise<{ problem?: string; scheduled?: string }> }) {
  const { problem, scheduled } = await searchParams;
  const hasKey = !!getConfig().googlePlacesKey;
  const [schedules, toContact, searches, leads, approved, counts] = await Promise.all([
    db.leadSchedule.findMany({ orderBy: { createdAt: "asc" } }),
    db.client.findMany({ where: { stage: "READY_TO_INVITE", email: null, leads: { some: {} } }, orderBy: { updatedAt: "desc" }, take: 50 }),
    db.leadSearch.findMany({ where: { scheduleId: null }, orderBy: { createdAt: "desc" }, take: 20 }),
    db.lead.findMany({ where: { status: "NEW" }, orderBy: [{ score: "desc" }, { createdAt: "asc" }], take: 100, include: { search: true } }),
    db.lead.findMany({ where: { status: "APPROVED" }, orderBy: { updatedAt: "desc" }, take: 10, include: { client: true } }),
    db.lead.groupBy({ by: ["status"], _count: true }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;

  return (
    <>
      <h1>Leads</h1>
      <p className="muted">Local businesses with no website of their own, from Google&apos;s official Places API. Approve the ones worth pitching: each becomes a client, and three design options are built from their Google listing for your review. Nothing is sent to anyone from here.</p>

      {!hasKey && (
        <div className="card" style={{ borderColor: "var(--warn)" }}>
          <strong>Add a Google Places API key to start finding leads.</strong>
          <ol style={{ margin: "8px 0 0", paddingLeft: 20 }}>
            <li>In Google Cloud Console, create a project, turn on billing, and enable <strong>Places API (New)</strong>.</li>
            <li>Create an API key under APIs &amp; Services › Credentials, and restrict it to Places API (New).</li>
            <li>In Vercel, add it as <code>GOOGLE_PLACES_API_KEY</code> (Production and Preview), then redeploy.</li>
          </ol>
        </div>
      )}

      <h2 id="schedules" className="section-title" style={{ marginTop: 28 }}>Schedules</h2>
      <p className="muted sm">Have the search run by itself, for example 15 hair salons every other Monday. Each run looks through your towns in order until it has enough businesses with no website. Nothing is ever sent: invites wait in the <Link href="/admin/outbox">Outbox</Link> for you.</p>
      {problem && <div className="next-step" style={{ background: "#fbf1dc", color: "#7a5200" }}>{problem}</div>}
      {scheduled && <div className="next-step">Schedule saved. It runs on its own from now on.</div>}
      {schedules.map((s) => {
        const ran = describeRun(s);
        return (
          <div key={s.id} className="card schedule">
            <div className="schedule-head">
              <div>
                <strong>{s.count} × {s.industry}</strong> <span className="muted">in {s.towns.join("; ")}</span>
                <div className="sm">{describeSchedule(s)} · {ACTION_LABEL[s.action] ?? s.action}</div>
                {describeCriteria(parseCriteria(s.criteria)) && <div className="muted sm">Only: {describeCriteria(parseCriteria(s.criteria))}</div>}
                <div className="muted sm">
                  {s.active && s.nextRunAt ? <>Next run <strong>{when(s.nextRunAt)}</strong></> : <span className="pill">paused</span>}
                  {s.lastRunAt && <> · Last run {when(s.lastRunAt)}{ran ? `: ${ran}` : ""}</>}
                </div>
                {s.lastError && <div className="sm" style={{ color: "var(--warn)" }}>{s.lastError}</div>}
              </div>
              <div className="btn-row">
                <form action={runScheduleNowAction.bind(null, s.id)}><button disabled={!hasKey}>Run now</button></form>
                {s.active
                  ? <form action={pauseScheduleAction.bind(null, s.id)}><button>Pause</button></form>
                  : <form action={resumeScheduleAction.bind(null, s.id)}><button>Resume</button></form>}
                <form action={deleteScheduleAction.bind(null, s.id)}><button>Delete</button></form>
              </div>
            </div>
          </div>
        );
      })}
      <form action={createScheduleAction} className="card schedule-form">
        <h3>New schedule</h3>
        <div className="form-row">
          <label style={{ flex: "0 0 90px" }}>How many
            <input name="count" type="number" min={1} max={MAX_PER_RUN} defaultValue={15} required />
          </label>
          <label style={{ flex: "1 1 200px" }}>Type of business
            <input name="industry" list="trades" placeholder="hair salon" required />
          </label>
          <label style={{ flex: "2 1 280px" }}>Towns, one per line (searched in order)
            <textarea name="towns" rows={2} placeholder={"Somerville, NJ\nBridgewater, NJ"} required />
          </label>
        </div>
        <div className="form-row" style={{ marginTop: 8 }}>
          <label>Every
            <select name="everyWeeks" defaultValue="2"><option value="1">week</option><option value="2">other week</option><option value="3">3 weeks</option><option value="4">4 weeks</option></select>
          </label>
          <label>On
            <select name="weekday" defaultValue="1">{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
          </label>
          <label>At (Eastern)
            <select name="hour" defaultValue="9">{Array.from({ length: 15 }, (_, i) => i + 6).map((h) => <option key={h} value={h}>{h % 12 || 12} {h < 12 ? "AM" : "PM"}</option>)}</select>
          </label>
          <label>Starting
            <input name="startDate" type="date" />
          </label>
          <label style={{ flex: "1 1 300px" }}>Then
            <select name="action" defaultValue="build">{Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <button className="primary" disabled={!hasKey}>Save schedule</button>
        </div>
        <CriteriaFields />
        <p className="muted sm" style={{ margin: "8px 0 0" }}>Leave Starting empty to begin on the next matching day. Google doesn&apos;t give email addresses, so businesses that are ready to contact are listed below with their phone number. Open one to text them their link, or add an email to draft an invite.</p>
      </form>

      {toContact.length > 0 && (
        <div className="card">
          <h3>Ready to contact <span className="muted" style={{ fontWeight: 400 }}>designs approved, no email yet</span></h3>
          <table className="contact-list"><tbody>{toContact.map((c) => (
            <tr key={c.id}>
              <td><Link href={`/admin/clients/${c.id}`}><strong>{c.businessName}</strong></Link><div className="muted sm">{[c.industry, c.city].filter(Boolean).join(" · ")}</div></td>
              <td className="phone">{c.phone ? <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}>{c.phone}</a> : <span className="muted">no phone</span>}</td>
              <td style={{ textAlign: "right" }}><Link href={`/admin/clients/${c.id}`} className="btn">Open</Link></td>
            </tr>
          ))}</tbody></table>
        </div>
      )}

      <h2 id="quick" className="section-title">Quick search</h2>
      <form action={createLeadSearchAction} className="card">
        <div className="form-row">
        <label style={{ flex: "1 1 200px" }}>Type of business
          <input name="industry" list="trades" placeholder="plumber, hair salon, pizza…" required />
        </label>
        <datalist id="trades">{TRADES.map((t) => <option key={t.label} value={t.label.toLowerCase()} />)}</datalist>
        <label style={{ flex: "1 1 200px" }}>Town
          <input name="town" placeholder="Somerville, NJ" required />
        </label>
        <label style={{ display: "flex", gap: 6, alignItems: "center", flex: "0 0 auto" }}>
          <input type="checkbox" name="repeat" style={{ width: "auto" }} /> Look again every week
        </label>
        <button className="primary" disabled={!hasKey}>Find businesses without a website</button>
        </div>
        <CriteriaFields />
      </form>

      {searches.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Searches</h3>
          <table><tbody>{searches.map((s) => (
            <tr key={s.id}>
              <td><strong>{s.industry}</strong> in {s.town}{describeCriteria(parseCriteria(s.criteria)) && <div className="muted sm">{describeCriteria(parseCriteria(s.criteria))}</div>}</td>
              <td className="muted">{s.lastRunAt ? `${s.found} of ${s.scanned} listings had no website · ${s.lastRunAt.toISOString().slice(0, 10)}` : "not run yet"}
                {s.lastError && <div style={{ color: "var(--warn)" }}>{s.lastError}</div>}</td>
              <td style={{ textAlign: "right" }}>
                {s.repeatDays ? <form action={stopLeadSearchAction.bind(null, s.id)} style={{ display: "inline" }}><span className="pill">weekly</span> <button>Stop</button></form> : null}{" "}
                <form action={rerunLeadSearchAction.bind(null, s.id)} style={{ display: "inline" }}><button disabled={!hasKey}>Run again</button></form>
              </td>
            </tr>
          ))}</tbody></table>
        </div>
      )}

      <h2>To review <span className="muted" style={{ fontSize: 15 }}>{count("NEW")} new · {count("APPROVED")} approved · {count("REJECTED")} passed</span></h2>
      <p className="muted" style={{ fontSize: 13 }}>Best first: established businesses (many Google reviews, good rating, a phone number) with no site of their own. Google doesn&apos;t give email addresses; add one if you have it, or call them. Details of leads you don&apos;t act on are dropped after {LEAD_DETAIL_DAYS} days, as Google&apos;s terms require.</p>
      {leads.length === 0 && <p>No leads waiting. Run a search above.</p>}
      {leads.map((l) => (
        <div key={l.id} className="card lead">
          <div className="lead-head">
            <div>
              <strong>{l.businessName}</strong> <span className="pill" title="Lead score: reviews, rating, phone and hours, with no website">{l.score}</span>
              <div className="muted" style={{ fontSize: 13 }}>
                {[l.category, [l.street, l.city, l.state].filter(Boolean).join(", "), l.phone].filter(Boolean).join(" · ")}
              </div>
              <div className="muted" style={{ fontSize: 13 }}>
                {l.rating ? `★ ${l.rating.toFixed(1)} from ${l.ratingCount ?? 0} Google reviews · ` : "No Google reviews yet · "}
                {l.socialUrl ? <>only online at <a href={l.socialUrl} target="_blank" rel="noreferrer">{host(l.socialUrl)}</a></> : "no website"}
                {l.mapsUrl && <> · <a href={l.mapsUrl} target="_blank" rel="noreferrer">Google Maps</a></>}
                {l.search && <> · from “{l.search.industry} in {l.search.town}”</>}
              </div>
            </div>
          </div>
          <form action={approveLeadAction.bind(null, l.id)} className="form-row" style={{ marginTop: 8 }}>
            <input name="contactName" placeholder="Owner's name (optional)" style={{ flex: "1 1 160px" }} />
            <input name="email" type="email" placeholder="Email (optional)" style={{ flex: "1 1 200px" }} />
            <button className="primary">Approve and build options</button>
            <button formAction={rejectLeadAction.bind(null, l.id)}>Pass</button>
          </form>
        </div>
      ))}

      {approved.length > 0 && (
        <>
          <h3>Recently approved</h3>
          <table><tbody>{approved.map((l) => (
            <tr key={l.id}><td>{l.client ? <Link href={`/admin/clients/${l.client.id}`}>{l.client.businessName}</Link> : l.businessName}</td><td className="muted">{l.client?.stage.replaceAll("_", " ").toLowerCase()}</td></tr>
          ))}</tbody></table>
        </>
      )}
    </>
  );
}
