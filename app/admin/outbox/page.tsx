import Link from "next/link";
import { db } from "@/core/db";
import { getConfig } from "@/core/config";
import { COMMERCIAL_KINDS, type MessageKind } from "@/core/types";
import { approveMessageAction, rejectMessageAction } from "../actions";

const label = (kind: string, step: number | null) =>
  kind === "PORTAL_INVITE" ? "Email 1 of 3: the invite" : kind === "FOLLOW_UP" && step ? `Email ${step} of 3: ${step === 2 ? "follow-up" : "last note"}` : kind.replaceAll("_", " ").toLowerCase();

export default async function Outbox() {
  const [pending, recent] = await Promise.all([
    db.outboundMessage.findMany({ where: { status: "PENDING_APPROVAL" }, include: { client: true }, orderBy: { createdAt: "asc" } }),
    db.outboundMessage.findMany({ where: { status: { not: "PENDING_APPROVAL" } }, include: { client: true }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  return (
    <>
      <div className="page-head"><div>
      <h1>Outbox</h1>
      <p className="muted">Nothing is emailed to a client until you approve it here. Edit the text before approving if you like. Follow-ups are drafted automatically when someone hasn&apos;t opened their link after {getConfig().followUpDays[0]} and {getConfig().followUpDays[1]} days, and stop as soon as they do.</p>
      </div></div>
      {!getConfig().agencyPostalAddress && pending.some((m) => COMMERCIAL_KINDS.includes(m.kind as MessageKind)) && (
        <div className="card" style={{ borderColor: "var(--warn)" }}>
          <strong>Add your mailing address before sending.</strong> US law (CAN-SPAM) requires a postal address in every marketing email. In Vercel, set <code>AGENCY_POSTAL_ADDRESS</code> (a street address, PO box or registered mailbox), then redeploy. Until then these emails can&apos;t be approved.
        </div>
      )}
      {pending.length === 0 && <div className="card empty"><strong>All caught up.</strong> <span className="muted">No emails waiting for you.</span></div>}
      {pending.map((m) => (
        <form key={m.id} action={approveMessageAction.bind(null, m.id)} className="card mail">
          <div className="mail-head"><span><span className="pill owner">{label(m.kind, m.step)}</span> to <Link href={`/admin/clients/${m.clientId}`}><strong>{m.client.businessName}</strong></Link> <span className="muted">&lt;{m.toEmail}&gt;</span></span><span className="muted sm">drafted {m.createdAt.toISOString().slice(0, 10)}</span></div>
          <input name="subject" defaultValue={m.subject} />
          <textarea name="body" rows={12} defaultValue={m.body} />
          {COMMERCIAL_KINDS.includes(m.kind as MessageKind) && (
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>Added when it sends: {getConfig().agencyName}, {getConfig().agencyPostalAddress ?? "[your postal address]"}, why they&apos;re getting it, and an unsubscribe link.</p>
          )}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="primary">Approve & send</button>
            <button formAction={rejectMessageAction.bind(null, m.id)}>Reject</button>
          </div>
        </form>
      ))}
      <h2 className="section-title">Recently sent</h2>
      <div className="table-card"><table><tbody>{recent.map((m) => (
        <tr key={m.id}><td>{m.client.businessName}</td><td>{m.subject}</td><td><span className="pill">{m.status}</span>{m.error ? <span className="muted" style={{ fontSize: 12 }}> {m.error}</span> : null}</td><td className="muted">{m.sentAt?.toISOString().slice(0, 16) ?? ""}</td></tr>
      ))}</tbody></table></div>
    </>
  );
}
