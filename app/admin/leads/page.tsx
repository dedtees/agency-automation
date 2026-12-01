import Link from "next/link";
import { getConfig } from "@/core/config";
import { db } from "@/core/db";
import { TRADES } from "@/intake/industries";
import { LEAD_DETAIL_DAYS } from "@/services/leads";
import { approveLeadAction, createLeadSearchAction, rejectLeadAction, rerunLeadSearchAction, stopLeadSearchAction } from "../actions";

// A search reads up to three pages of Google results during the request.
export const maxDuration = 60;

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

export default async function Leads() {
  const hasKey = !!getConfig().googlePlacesKey;
  const [searches, leads, approved, counts] = await Promise.all([
    db.leadSearch.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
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

      <form action={createLeadSearchAction} className="card form-row">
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
      </form>

      {searches.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Searches</h3>
          <table><tbody>{searches.map((s) => (
            <tr key={s.id}>
              <td><strong>{s.industry}</strong> in {s.town}</td>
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
