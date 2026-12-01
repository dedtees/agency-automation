// Ticks from the review bars on the preview website (services/siteReview).
// Same rules as the portal page: only this client's approved concepts.
import { z } from "zod";
import { db } from "@/core/db";
import { SECTION_KINDS, SECTION_VERDICTS } from "@/core/types";
import { PortalAccessError, resolvePortal, submitFeedback } from "@/services/portal";

const Body = z.object({ conceptId: z.string(), kind: z.enum(SECTION_KINDS), verdict: z.enum(SECTION_VERDICTS).nullable().optional(), comment: z.string().max(4000).optional() });

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  const b = parsed.data;
  try {
    const { clientId } = await resolvePortal(db, token);
    const section = await db.section.findFirst({ where: { kind: b.kind, concept: { id: b.conceptId, clientId, status: "APPROVED" } }, orderBy: { position: "asc" } });
    if (!section) return Response.json({ error: "not found" }, { status: 404 });
    await submitFeedback(db, token, { conceptId: b.conceptId, sectionId: section.id, verdict: b.verdict ?? undefined, comment: b.comment || undefined });
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof PortalAccessError) return Response.json({ error: e.message }, { status: 403 });
    throw e;
  }
}
