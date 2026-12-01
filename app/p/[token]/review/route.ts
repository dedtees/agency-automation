// Ticks from the review bars on the preview website (services/siteReview).
// Same rules as the portal page: only this client's approved concepts.
import { z } from "zod";
import { db } from "@/core/db";
import { SECTION_KINDS, SECTION_VERDICTS } from "@/core/types";
import { PortalAccessError, resolvePortal, submitFeedback } from "@/services/portal";

// A tick names either a section kind (engine pages mark theirs) or a page and section of a hand-built site.
const Body = z.object({
  conceptId: z.string(),
  kind: z.enum(SECTION_KINDS).optional(),
  target: z.string().min(1).max(200).regex(/^[\w./-]*#[\w-]+$/).optional(),
  label: z.string().max(200).optional(),
  verdict: z.enum(SECTION_VERDICTS).nullable().optional(),
  comment: z.string().max(4000).optional(),
}).refine((b) => b.kind || b.target, "kind or target");

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  const b = parsed.data;
  try {
    const { clientId } = await resolvePortal(db, token);
    const answer = { verdict: b.verdict ?? undefined, comment: b.comment || undefined };
    if (b.kind) {
      const section = await db.section.findFirst({ where: { kind: b.kind, concept: { id: b.conceptId, clientId, status: "APPROVED" } }, orderBy: { position: "asc" } });
      if (!section) return Response.json({ error: "not found" }, { status: 404 });
      await submitFeedback(db, token, { conceptId: b.conceptId, sectionId: section.id, ...answer });
    } else {
      await submitFeedback(db, token, { conceptId: b.conceptId, target: b.target, targetLabel: b.label?.trim() || b.target, ...answer });
    }
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof PortalAccessError) return Response.json({ error: e.message }, { status: 403 });
    throw e;
  }
}
