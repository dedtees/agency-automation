// Outbound email. Every message is stored first; with approval on (default),
// it waits as PENDING_APPROVAL until Eric approves it in the outbox.
import { getConfig } from "../core/config";
import type { Db } from "../core/db";
import { COMMERCIAL_KINDS, type MessageKind } from "../core/types";
import { providers } from "../integrations/registry";
import { logEvent, transition } from "../pipeline/engine";
import { createPortalLink } from "./portal";

export async function queueMessage(db: Db, args: { clientId: string; kind: MessageKind; subject: string; body: string; step?: number; requireApproval?: boolean }) {
  const client = await db.client.findUniqueOrThrow({ where: { id: args.clientId } });
  if (!client.email) throw new Error(`${client.businessName} has no email address`);
  // Marketing email always waits for Eric, whatever OUTREACH_REQUIRES_APPROVAL says.
  const needsApproval = COMMERCIAL_KINDS.includes(args.kind) || (args.requireApproval ?? getConfig().outreachRequiresApproval);
  const msg = await db.outboundMessage.create({
    data: { clientId: client.id, kind: args.kind, step: args.step, toEmail: client.email, subject: args.subject, body: args.body, status: needsApproval ? "PENDING_APPROVAL" : "APPROVED" },
  });
  if (!needsApproval) await db.job.create({ data: { type: "SEND_MESSAGE", payload: { messageId: msg.id } } });
  return msg;
}

/**
 * Drafts the "your designs are ready" email (step 1 of the outreach sequence,
 * services/campaigns.ts) with a fresh private portal link. A client with no
 * email address (a lead found on Google) gets no draft: the client page offers
 * a portal link to share by phone or text instead, and an invite once an email is added.
 */
export async function draftPortalInvite(db: Db, clientId: string) {
  const client = await db.client.findUniqueOrThrow({ where: { id: clientId } });
  if (!client.email) {
    await logEvent(db, clientId, "INVITE_NEEDS_EMAIL");
    return null;
  }
  if (client.unsubscribedAt) {
    await logEvent(db, clientId, "INVITE_SKIPPED_UNSUBSCRIBED");
    return null;
  }
  // An older invite still waiting would point at an older link; replace it.
  await db.outboundMessage.updateMany({ where: { clientId, kind: "PORTAL_INVITE", status: "PENDING_APPROVAL" }, data: { status: "REJECTED" } });
  const link = await createPortalLink(db, clientId);
  const { writeInvite } = await import("./campaigns");
  const { subject, body } = await writeInvite(db, client, link);
  return queueMessage(db, { clientId, kind: "PORTAL_INVITE", step: 1, subject, body, requireApproval: true });
}

export async function approveMessage(db: Db, messageId: string, approvedBy = "owner", edits?: { subject?: string; body?: string }) {
  const draft = await db.outboundMessage.findUniqueOrThrow({ where: { id: messageId }, include: { client: true } });
  if (COMMERCIAL_KINDS.includes(draft.kind as MessageKind)) {
    const { complianceFooter } = await import("./campaigns");
    complianceFooter(draft.client); // throws with the fix when AGENCY_POSTAL_ADDRESS is missing
    if (draft.client.unsubscribedAt) throw new Error(`${draft.client.businessName} unsubscribed; this can't be sent.`);
  }
  const msg = await db.outboundMessage.update({
    where: { id: messageId, status: "PENDING_APPROVAL" },
    data: { status: "APPROVED", approvedBy, approvedAt: new Date(), ...edits },
  });
  await db.job.create({ data: { type: "SEND_MESSAGE", payload: { messageId } } });
  return msg;
}

export async function rejectMessage(db: Db, messageId: string) {
  return db.outboundMessage.update({ where: { id: messageId, status: "PENDING_APPROVAL" }, data: { status: "REJECTED" } });
}

/** Called by the worker. Only APPROVED messages can ever be sent. */
export async function sendMessage(db: Db, messageId: string) {
  const msg = await db.outboundMessage.findUniqueOrThrow({ where: { id: messageId } });
  if (msg.status !== "APPROVED") throw new Error(`Message ${messageId} is ${msg.status}, not APPROVED`);
  let text = msg.body, headers: Record<string, string> | undefined;
  if (COMMERCIAL_KINDS.includes(msg.kind as MessageKind)) {
    const client = await db.client.findUniqueOrThrow({ where: { id: msg.clientId } });
    if (client.unsubscribedAt) {
      await db.outboundMessage.update({ where: { id: msg.id }, data: { status: "SUPPRESSED", error: "Client unsubscribed before it was sent" } });
      await logEvent(db, msg.clientId, "EMAIL_SUPPRESSED", { kind: msg.kind, messageId });
      return;
    }
    const { complianceFooter, unsubscribeHeaders } = await import("./campaigns");
    try {
      text = `${msg.body.trimEnd()}\n${complianceFooter(client)}`;
    } catch (e: any) {
      // Missing postal address: fail the message visibly rather than retry a send that can't be compliant.
      await db.outboundMessage.update({ where: { id: msg.id }, data: { status: "FAILED", error: String(e?.message ?? e) } });
      return;
    }
    headers = unsubscribeHeaders(client.id);
  }
  const email = providers.email();
  const { providerMessageId } = await email.send({ to: msg.toEmail, from: getConfig().agencyFromEmail, subject: msg.subject, text, headers });
  await db.outboundMessage.update({ where: { id: msg.id }, data: { status: "SENT", sentAt: new Date(), provider: email.id, providerMessageId } });
  await logEvent(db, msg.clientId, "EMAIL_SENT", { kind: msg.kind, messageId });
  if (msg.kind === "PORTAL_INVITE") await transition(db, msg.clientId, "INVITE_SENT", { allowNoop: true });
}
