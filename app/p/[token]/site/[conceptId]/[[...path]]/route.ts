// The concept's full website, clickable page by page: a hand-built export
// (services/siteExport) or the design engine's page. Only for an approved
// concept of the client whose portal token this is. The contact form lands on
// the thank-you page, so the client can try it without anything being sent.
import { db } from "@/core/db";
import { getConfig } from "@/core/config";
import { resolvePortal } from "@/services/portal";
import { protectResponse, watermarkCode } from "@/services/protect";
import { injectReview, reviewOverlay } from "@/services/siteReview";
import { conceptHasSite, serveConceptSite, siteFormRedirect, siteNotFound } from "@/services/siteExport";

type Params = { params: Promise<{ token: string; conceptId: string; path?: string[] }> };

async function conceptFor(token: string, conceptId: string) {
  const access = await resolvePortal(db, token);
  const concept = await db.concept.findFirst({ where: { id: conceptId, clientId: access.clientId, status: "APPROVED" }, include: { client: true } });
  return concept ? { concept, access } : null;
}

// Every page is watermarked for this client and link, and served with no-store / noindex / no-framing headers (services/protect).
export async function GET(_req: Request, { params }: Params) {
  const { token, conceptId, path = [] } = await params;
  try {
    const hit = await conceptFor(token, conceptId);
    if (!hit) return siteNotFound();
    let res = await serveConceptSite(hit.concept, path, `/p/${token}/site/${conceptId}/`);
    if ((res.headers.get("content-type") ?? "").startsWith("text/html") && res.ok) {
      await db.portalAccess.update({ where: { id: hit.access.id }, data: { viewCount: { increment: 1 }, lastViewedAt: new Date() } });
      // Review ticks on each section of every page, until they've bought (services/siteReview).
      const html = await res.text();
      const paid = await db.order.count({ where: { clientId: hit.access.clientId, status: { in: ["PAID", "FULFILLING", "FULFILLED"] } } });
      if (!paid && /<body[\s>]/i.test(html)) {
        const sections = await db.section.findMany({ where: { conceptId }, orderBy: { position: "asc" }, include: { feedback: { where: { clientId: hit.access.clientId } } } });
        const targets = await db.feedback.findMany({ where: { clientId: hit.access.clientId, conceptId, sectionId: null, target: { not: null } } });
        const overlay = reviewOverlay({
          endpoint: `/p/${token}/review`, conceptId, base: `/p/${token}/site/${conceptId}/`,
          sections: sections.map((s) => ({ kind: s.kind, title: s.title, verdict: s.feedback[0]?.verdict ?? null, comment: s.feedback[0]?.comment ?? null })),
          targets: targets.map((t) => ({ target: t.target!, verdict: t.verdict, comment: t.comment })),
        });
        res = new Response(injectReview(html, overlay), { status: res.status, headers: res.headers });
      } else res = new Response(html, { status: res.status, headers: res.headers });
    }
    return protectResponse(res, { business: hit.concept.client.businessName, agency: getConfig().agencyName, code: watermarkCode(hit.access.id) });
  } catch {
    return siteNotFound();
  }
}

export async function POST(_req: Request, { params }: Params) {
  const { token, conceptId } = await params;
  try {
    const hit = await conceptFor(token, conceptId);
    return hit && conceptHasSite(hit.concept) ? siteFormRedirect(`/p/${token}/site/${conceptId}/`) : siteNotFound();
  } catch {
    return siteNotFound();
  }
}
