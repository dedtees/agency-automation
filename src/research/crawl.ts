// Fetches a client's home page and the handful of their own pages worth reading
// (about, team, services, reviews, results, contact) for extractProfile.
// Sites behind a bot check (Cloudflare "Verify you are human") can't be read
// this way; that comes back as SiteBlockedError so the owner can upload saved
// pages instead. We never try to get past such a check.
import { parse } from "node-html-parser";
import type { Page } from "./extract";

export class SiteBlockedError extends Error {
  constructor(public url: string, public reason: string) { super(`${url} blocks automated reading (${reason}). Save its pages from your browser and upload them instead.`); }
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const UA = "Mozilla/5.0 (compatible; AgencySiteResearch/1.0)";
const WORTH = /about|firm|who-we-are|our-story|attorney|lawyer|team|people|staff|professionals|practice|service|areas|testimonial|review|result|verdict|settlement|contact|location|office/i;
const SKIP = /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?)(\?|$)|\/(wp-admin|wp-login|feed|tag|category|author|page\/\d+|cart|checkout|login)\b|#|mailto:|tel:/i;

export function isChallenge(status: number, body: string) {
  return (status === 403 || status === 503 || status === 429) && /cf-chl|challenge-platform|just a moment|verify you are human|attention required|captcha|ddos protection/i.test(body)
    || /<title>\s*just a moment/i.test(body);
}

async function get(f: FetchLike, url: string) {
  const r = await f(url, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(10_000) });
  const body = (await r.text()).slice(0, 1_500_000);
  return { status: r.status, url: r.url || url, body, type: r.headers.get("content-type") ?? "" };
}

/** Picks the client's own pages worth reading from the home page's links, shallow ones first. */
export function pickLinks(homeUrl: string, html: string, max = 11) {
  const base = new URL(homeUrl);
  const host = base.hostname.replace(/^www\./, "");
  const links = parse(html).querySelectorAll("a[href]").map((a) => a.getAttribute("href")!.trim()).filter((h) => h && !SKIP.test(h));
  const urls = new Set<string>();
  for (const h of links) {
    try {
      const u = new URL(h, base);
      if (u.hostname.replace(/^www\./, "") !== host || !/^https?:$/.test(u.protocol)) continue;
      u.hash = ""; u.search = "";
      if (u.pathname === "/" || !WORTH.test(u.pathname)) continue;
      urls.add(u.href);
    } catch { /* bad href */ }
  }
  const depth = (u: string) => new URL(u).pathname.split("/").filter(Boolean).length;
  // A couple of pages per kind, so ten practice-area pages don't crowd out the team page.
  const kind = (u: string) => (new URL(u).pathname.match(WORTH)?.[0] ?? "").toLowerCase().replace(/s$/, "");
  const perKind = new Map<string, number>();
  return [...urls].sort((a, b) => depth(a) - depth(b)).filter((u) => {
    const k = kind(u); const n = perKind.get(k) ?? 0;
    if (n >= (/attorney|lawyer|team|people/.test(k) ? 3 : 2)) return false;
    perKind.set(k, n + 1); return true;
  }).slice(0, max);
}

export async function crawlSite(url: string, f: FetchLike = fetch): Promise<Page[]> {
  const home = await get(f, url).catch((e) => { throw new Error(`Could not reach ${url}: ${e?.message ?? e}`); });
  if (isChallenge(home.status, home.body)) throw new SiteBlockedError(url, "a bot check");
  if (home.status >= 400) throw new Error(`${url} answered ${home.status}`);
  const pages: Page[] = [{ url: home.url, html: home.body }];
  for (const u of pickLinks(home.url, home.body)) {
    const p = await get(f, u).catch(() => null);
    if (p && p.status < 400 && /html/i.test(p.type || "text/html") && !isChallenge(p.status, p.body)) pages.push({ url: p.url, html: p.body });
  }
  return pages;
}
