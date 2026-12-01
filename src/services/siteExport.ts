// Serves a concept's exported static site (previews/sites/<slug>/, made by
// scripts/site-preview.ts) page by page under any URL prefix. Pages link
// relative to their own folder, so each page gets a <base> for its prefix.
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".ico": "image/x-icon", ".json": "application/json",
};

export const siteNotFound = () => new Response("Not found", { status: 404 });

/** `prefix` is the URL the site root is served at, ending in "/". */
export async function serveSiteFile(root: string, path: string[], prefix: string): Promise<Response> {
  if (path.some((s) => !s || s === "." || s === ".." || s.includes("\\") || s.includes("\0"))) return siteNotFound();
  let file = resolve(root, ...path);
  if (file !== root && !file.startsWith(root + sep)) return siteNotFound();
  const st = await stat(file).catch(() => null);
  if (!st) return siteNotFound();
  const isPage = st.isDirectory();
  if (isPage) file = join(file, "index.html");
  const type = TYPES[extname(file).toLowerCase()];
  if (!type) return siteNotFound();
  const raw = await readFile(file).catch(() => null);
  if (!raw) return siteNotFound();
  let body: BodyInit = new Uint8Array(raw);
  if (isPage) {
    const base = `${prefix}${path.map(encodeURIComponent).join("/")}${path.length ? "/" : ""}`;
    body = raw.toString("utf8").replace(/<head([^>]*)>/i, `<head$1><base href="${base}"><meta name="robots" content="noindex">`);
  }
  return new Response(body, { headers: { "content-type": type, "cache-control": "private, max-age=300", "x-robots-tag": "noindex" } });
}

/** The preview's contact form posts here; land on the thank-you page without sending anything. */
export const siteFormRedirect = (prefix: string) => new Response(null, { status: 303, headers: { location: `${prefix}contact/thank-you/` } });

// ---- sites rendered by the design engine (src/engine) -----------------------

import { themeSlug } from "../integrations/templates/wp/theme";
import { findSiteDir } from "../research/previews";
import { parseProfile } from "../research/profile";
import { engineAssetsDir, hasEngineStyle, renderEngineSite } from "../engine";

type SiteConcept = { name: string; templateKey: string; client: { businessName: string; profile: unknown } };

/** Whether the concept has a full home page to open: hand-built, or rendered by the engine. */
export function conceptHasSite(c: SiteConcept) {
  return !!findSiteDir(themeSlug(c as any)) || (hasEngineStyle(c.templateKey) && !!parseProfile(c.client.profile));
}
export const conceptSiteIsEngine = (c: SiteConcept) => !findSiteDir(themeSlug(c as any)) && conceptHasSite(c);

/** Serves the concept's site: the hand-built export when there is one, else the engine's page. */
export async function serveConceptSite(c: SiteConcept, path: string[], prefix: string): Promise<Response> {
  const dir = findSiteDir(themeSlug(c as any));
  if (dir) return serveSiteFile(dir, path, prefix);
  if (!hasEngineStyle(c.templateKey)) return siteNotFound();
  if (path[0] === "assets") return serveSiteFile(engineAssetsDir(), path.slice(1), `${prefix}assets/`);
  if (path.length) return siteNotFound();
  const html = renderEngineSite(c);
  if (!html) return siteNotFound();
  const body = html.replace(/<head([^>]*)>/i, `<head$1><base href="${prefix}"><meta name="robots" content="noindex">`);
  return new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, max-age=60", "x-robots-tag": "noindex" } });
}
