// Plain-English names for pipeline stages, what happens next at each, and how
// they group into the phases shown on the dashboard.
import { NEEDS_OWNER } from "@/pipeline/stages";
import type { PipelineStage } from "@/core/types";

const STAGES: Record<PipelineStage, { label: string; next?: string; tone: "you" | "wait" | "client" | "money" | "done" | "off" }> = {
  NEW: { label: "New", next: "Generate the three design options.", tone: "you" },
  CONCEPTS_QUEUED: { label: "Building designs", next: "The designs are being built. Nothing to do yet.", tone: "wait" },
  CONCEPTS_IN_REVIEW: { label: "Designs to approve", next: "Look over the designs and approve the ones to show the client.", tone: "you" },
  READY_TO_INVITE: { label: "Ready to invite", next: "Send the invite email, or get a link to text them.", tone: "you" },
  INVITED: { label: "Invited", next: "Waiting for them to open their link. Follow-ups are drafted automatically.", tone: "client" },
  REVIEWING: { label: "Reviewing", next: "They're looking at the designs. Their notes show below as they leave them.", tone: "client" },
  FAVORITE_SELECTED: { label: "Picked a favorite", next: "They have a favorite. A quick call now often closes it.", tone: "client" },
  CHECKOUT_STARTED: { label: "At checkout", next: "They started checkout but haven't paid. Worth a nudge.", tone: "client" },
  PAID: { label: "Paid", next: "Paid. Fulfillment starts automatically.", tone: "money" },
  FULFILLING: { label: "In progress", next: "Being delivered. For a custom build, launch the site when it's ready.", tone: "money" },
  DELIVERED: { label: "Delivered", tone: "done" },
  ON_HOLD: { label: "On hold", tone: "off" },
  LOST: { label: "Lost", tone: "off" },
};

export const stageLabel = (s: string) => STAGES[s as PipelineStage]?.label ?? s.replaceAll("_", " ").toLowerCase();
export const nextStep = (s: string) => STAGES[s as PipelineStage]?.next;
export const needsOwner = (s: string) => NEEDS_OWNER.includes(s as PipelineStage);

export function StagePill({ stage }: { stage: string }) {
  return <span className={`stage ${STAGES[stage as PipelineStage]?.tone ?? "off"}`}>{stageLabel(stage)}</span>;
}

/** The dashboard's phases, left to right. */
export const PHASES: { key: string; label: string; stages: PipelineStage[] }[] = [
  { key: "prepare", label: "Preparing", stages: ["NEW", "CONCEPTS_QUEUED", "CONCEPTS_IN_REVIEW"] },
  { key: "invite", label: "To invite", stages: ["READY_TO_INVITE"] },
  { key: "client", label: "With the client", stages: ["INVITED", "REVIEWING", "FAVORITE_SELECTED", "CHECKOUT_STARTED"] },
  { key: "paid", label: "Paid and in progress", stages: ["PAID", "FULFILLING"] },
  { key: "done", label: "Delivered", stages: ["DELIVERED"] },
  { key: "off", label: "On hold or lost", stages: ["ON_HOLD", "LOST"] },
];
