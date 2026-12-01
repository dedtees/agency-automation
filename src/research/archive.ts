// Second source for a client's site when it blocks automated reading: the
// Internet Archive's public copies of their pages (the Wayback Machine). We
// read the newest archived home page that isn't itself a bot-check page, then
// the same key pages pickLinks would choose, as archived nearest to that date.
// Nothing here touches the client's live site.
import type { Page } from "./extract";
import { isChallenge, pickLinks, RESEARCH_UA, secondHop } from "./crawl";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const WAYBACK = "https://web.archive.org";

/** stale: pages whose newest archived copy is over a year older than the home page's, left out because they're likely out of date. */
export interface ArchiveCopy { pages: Page[]; snapshots: string[]; capturedAt: string; stale: { url: string; archivedOn: string }[] }
const STALE_DAYS = 365;

const stampOf = (u: string) => u.match(/\/web\/(\d{14})/)?.[1];
export const stampDate = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
/** Raw archived HTML (no Wayback toolbar or rewritten links) for url, nearest to stamp. */
export const rawUrl = (stamp: string, url: string) => `${WAYBACK}/web/${stamp}id_/${url}`;
/** The archived copy of an image, nearest to stamp. */
export const imageUrl = (stamp: string, url: string) => `${WAYBACK}/web/${stamp}im_/${url}`;

async function get(f: FetchLike, url: string) {
  const r = await f(url, { headers: { "user-agent": RESEARCH_UA }, redirect: "follow", signal: AbortSignal.timeout(15_000) });
  return { status: r.status, url: r.url || url, body: (await r.text()).slice(0, 1_500_000) };
}

/** Newest-first timestamps of the archive's successful captures of the home page. */
async function homeCaptures(f: FetchLike, site: URL) {
  const q = `${WAYBACK}/cdx/search/cdx?url=${encodeURIComponent(site.host + site.pathname)}&output=json&fl=timestamp&filter=statuscode:200&limit=-8`;
  const r = await get(f, q);
  if (r.status >= 400) throw new Error(`the archive's index answered ${r.status}`);
  try {
    const rows = JSON.parse(r.body || "[]") as string[][];
    return rows.slice(1).map((x) => x[0]).filter((s) => /^\d{14}$/.test(s)).reverse();
  } catch { throw new Error("the archive's index sent something unreadable"); }
}

/**
 * Reads the client's key pages from the Internet Archive. Returns undefined
 * when the archive has no readable copy. Pages keep their original addresses,
 * so links and images resolve against the client's own site.
 */
export async function readFromArchive(website: string, f: FetchLike = fetch, deadlineMs = 40_000): Promise<ArchiveCopy | undefined> {
  const until = Date.now() + deadlineMs;
  const site = new URL(website);
  if (site.pathname === "") site.pathname = "/";
  let home: { stamp: string; html: string } | undefined;
  const captures = await homeCaptures(f, site);
  for (const stamp of captures) {
    if (Date.now() > until) break;
    const r = await get(f, rawUrl(stamp, site.href)).catch(() => null);
    if (r && r.status < 400 && r.body.length > 500 && !isChallenge(200, r.body)) { home = { stamp: stampOf(r.url) ?? stamp, html: r.body }; break; }
  }
  if (!home) {
    if (!captures.length) return undefined;
    throw new Error(`none of the archive's ${captures.length} newest copies of the home page could be read`);
  }
  const pages: Page[] = [{ url: site.href, html: home.html }];
  const snapshots = [rawUrl(home.stamp, site.href).replace("id_/", "/")];
  const stale: ArchiveCopy["stale"] = [];
  const read = async (urls: string[]) => {
    for (const u of urls) {
      if (Date.now() > until) break;
      const r = await get(f, rawUrl(home!.stamp, u)).catch(() => null);
      if (!r || r.status >= 400 || isChallenge(200, r.body) || !/<html|<body/i.test(r.body)) continue;
      const stamp = stampOf(r.url) ?? home!.stamp;
      if ((Date.parse(stampDate(home!.stamp)) - Date.parse(stampDate(stamp))) / 86_400_000 > STALE_DAYS) { stale.push({ url: u, archivedOn: stampDate(stamp) }); continue; }
      pages.push({ url: u, html: r.body });
      snapshots.push(r.url.replace("id_/", "/"));
    }
  };
  await read(pickLinks(site.href, home.html));
  await read(secondHop(site.href, pages));
  return { pages, snapshots, capturedAt: stampDate(home.stamp), stale };
}
