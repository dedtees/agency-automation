// The pipeline as an explicit state machine. Every stage change goes through
// `transition()` in engine.ts, which checks this table and writes an audit event.
import type { PipelineStage } from "../core/types";

export type PipelineEventType =
  | "REQUEST_CONCEPTS"
  | "CONCEPTS_GENERATED"
  | "CONCEPTS_APPROVED"
  | "INVITE_SENT"
  | "PORTAL_ACTIVITY"
  | "FAVORITE_CHOSEN"
  | "CHECKOUT_CREATED"
  | "PAYMENT_CONFIRMED"
  | "FULFILLMENT_STARTED"
  | "FULFILLMENT_COMPLETE"
  | "HOLD"
  | "MARK_LOST"
  | "REOPEN"
  | "CASE_STUDY_RESET";

/** Stages where the client can have a live portal link. A link can be texted to them
 * before any invite email goes out (READY_TO_INVITE), so everything the client does in
 * the portal must work from any of these. */
const CLIENT_CAN_ACT: PipelineStage[] = ["READY_TO_INVITE", "INVITED", "REVIEWING", "FAVORITE_SELECTED", "CHECKOUT_STARTED"];

/** event -> allowed source stages -> target stage */
export const TRANSITIONS: Record<PipelineEventType, { from: PipelineStage[] | "*"; to: PipelineStage }> = {
  REQUEST_CONCEPTS:     { from: ["NEW", "CONCEPTS_IN_REVIEW", "READY_TO_INVITE"], to: "CONCEPTS_QUEUED" }, // until the invite is sent
  CONCEPTS_GENERATED:   { from: ["CONCEPTS_QUEUED"], to: "CONCEPTS_IN_REVIEW" },
  CONCEPTS_APPROVED:    { from: ["CONCEPTS_IN_REVIEW"], to: "READY_TO_INVITE" },
  INVITE_SENT:          { from: ["READY_TO_INVITE"], to: "INVITED" },
  PORTAL_ACTIVITY:      { from: ["READY_TO_INVITE", "INVITED"], to: "REVIEWING" },
  FAVORITE_CHOSEN:      { from: CLIENT_CAN_ACT, to: "FAVORITE_SELECTED" },
  CHECKOUT_CREATED:     { from: CLIENT_CAN_ACT, to: "CHECKOUT_STARTED" },
  // A payment is never refused: money taken must always be recorded and fulfilled.
  PAYMENT_CONFIRMED:    { from: [...CLIENT_CAN_ACT, "ON_HOLD", "LOST"], to: "PAID" },
  FULFILLMENT_STARTED:  { from: ["PAID"], to: "FULFILLING" },
  FULFILLMENT_COMPLETE: { from: ["FULFILLING"], to: "DELIVERED" },
  HOLD:                 { from: "*", to: "ON_HOLD" },
  MARK_LOST:            { from: "*", to: "LOST" },
  REOPEN:               { from: ["ON_HOLD", "LOST"], to: "NEW" },
  // Bundled demo clients only (services/caseStudy): back to review so new concepts can replace old ones.
  CASE_STUDY_RESET:     { from: ["CONCEPTS_QUEUED", "READY_TO_INVITE", "INVITED", "REVIEWING", "FAVORITE_SELECTED", "CHECKOUT_STARTED", "ON_HOLD"], to: "CONCEPTS_IN_REVIEW" },
};

export function nextStage(current: PipelineStage, event: PipelineEventType): PipelineStage | null {
  const t = TRANSITIONS[event];
  if (t.from === "*" || t.from.includes(current)) return t.to;
  return null;
}

/** Stages where the pipeline is waiting on Eric rather than the client or a job. */
export const NEEDS_OWNER: PipelineStage[] = ["NEW", "CONCEPTS_IN_REVIEW", "READY_TO_INVITE"];
