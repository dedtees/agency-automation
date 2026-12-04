// GET /downloads?f=<package>.zip&exp=<unix>&sig=<hmac> — purchased theme zips.
// The link is signed and expires (services/downloads.ts). It also stops working
// as soon as the order is refunded. On Vercel the built zip may be gone from
// /tmp, so it is rebuilt from the concept in the database: same theme, same file.
// A hand-tweaked theme is stored with its delivery and served from there.
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { db } from "@/core/db";
import { packageFor } from "@/integrations/templates/wpBlockTheme";
import { verifyDownload } from "@/services/downloads";

export const dynamic = "force-dynamic";
// A full researched site can take a few seconds to rebuild.
export const maxDuration = 60;

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const path = verifyDownload(params);
  if (!path) return new Response("This download link is invalid or has expired.", { status: 403 });
  const sig = params.get("sig")!;
  const delivery = await db.templateDelivery.findFirst({ where: { downloadUrl: { contains: `sig=${sig}` } }, include: { order: true } });
  if (delivery && (delivery.order.status === "REFUNDED" || (delivery.expiresAt && delivery.expiresAt <= new Date()))) {
    return new Response("This download link is no longer active. Reply to your receipt email if you need help.", { status: 403 });
  }
  const name = basename(path);
  // A theme Eric changed by hand (minor tweaks) is kept with the delivery.
  let data: Buffer | Uint8Array | null = delivery?.packageData && delivery.packageName === name ? delivery.packageData : await readFile(path).catch(() => null);
  if (!data) {
    const concept = await db.concept.findFirst({ where: { packagePath: `packages/${name}` }, include: { sections: { orderBy: { position: "asc" } }, client: true } });
    if (!concept) return new Response("Not found", { status: 404 });
    const built = packageFor(concept);
    if (built.name !== name) return new Response("Not found", { status: 404 });
    data = built.zip;
  }
  return new Response(data as BodyInit, { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store" } });
}
