// The concept's full website, clickable page by page: a hand-built export
// (services/siteExport) or the design engine's page. Only for an approved
// concept of the client whose portal token this is. The contact form lands on
// the thank-you page, so the client can try it without anything being sent.
import { db } from "@/core/db";
import { resolvePortal } from "@/services/portal";
import { conceptHasSite, serveConceptSite, siteFormRedirect, siteNotFound } from "@/services/siteExport";

type Params = { params: Promise<{ token: string; conceptId: string; path?: string[] }> };

async function conceptFor(token: string, conceptId: string) {
  const { clientId } = await resolvePortal(db, token);
  return db.concept.findFirst({ where: { id: conceptId, clientId, status: "APPROVED" }, include: { client: true } });
}

export async function GET(_req: Request, { params }: Params) {
  const { token, conceptId, path = [] } = await params;
  try {
    const c = await conceptFor(token, conceptId);
    return c ? await serveConceptSite(c, path, `/p/${token}/site/${conceptId}/`) : siteNotFound();
  } catch {
    return siteNotFound();
  }
}

export async function POST(_req: Request, { params }: Params) {
  const { token, conceptId } = await params;
  try {
    const c = await conceptFor(token, conceptId);
    return c && conceptHasSite(c) ? siteFormRedirect(`/p/${token}/site/${conceptId}/`) : siteNotFound();
  } catch {
    return siteNotFound();
  }
}
