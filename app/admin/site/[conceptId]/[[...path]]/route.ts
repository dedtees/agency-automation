// Owner view of a concept's full website, before or after approval (admin is
// behind basic auth in middleware.ts). Same site the client portal serves:
// a hand-built export, or the design engine's page.
import { db } from "@/core/db";
import { conceptHasSite, serveConceptSite, siteFormRedirect, siteNotFound } from "@/services/siteExport";

type Params = { params: Promise<{ conceptId: string; path?: string[] }> };

const conceptFor = (conceptId: string) => db.concept.findUnique({ where: { id: conceptId }, include: { client: true } }).catch(() => null);

export async function GET(_req: Request, { params }: Params) {
  const { conceptId, path = [] } = await params;
  const c = await conceptFor(conceptId);
  return c ? serveConceptSite(c, path, `/admin/site/${conceptId}/`) : siteNotFound();
}

export async function POST(_req: Request, { params }: Params) {
  const { conceptId } = await params;
  const c = await conceptFor(conceptId);
  return c && conceptHasSite(c) ? siteFormRedirect(`/admin/site/${conceptId}/`) : siteNotFound();
}
