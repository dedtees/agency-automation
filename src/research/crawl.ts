// Fetches a client's home page and the handful of their own pages worth reading
// (about, team, services, reviews, results, contact) for extractProfile.
// Sites behind a bot check (Cloudflare "Verify you are human") can't be read
// this way; that comes back as SiteBlockedError so the owner can upload saved
// pages instead. We never try to get past such a check. The crawler names
// itself, honours robots.txt and reads one page at a time with a short pause.
import { parse } from "node-html-parser";
import type { Page } from "./extract";

export class SiteBlockedError extends Error {
  constructor(public url: string, public reason: string) { super(`${url} blocks automated reading (${reason}). Save its pages from your browser and upload them instead.`); }
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
export const RESEARCH_UA = "Mozilla/5.0 (compatible; AgencySiteResearch/1.0; reads public pages for a website redesign)";
const UA = RESEARCH_UA;
const PAUSE_MS = process.env.NODE_ENV === "test" ? 0 : 400;
const WORTH = /about|firm|who-we-are|our-story|attorney|lawyer|team|people|staff|professionals|practice|service|areas|testimonial|review|result|verdict|settlement|contact|location|office|membership|board|trustee|officer|leadership|executive|committee/i;
const SKIP = /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?)(\?|$)|\/(wp-admin|wp-login|feed|tag|category|author|cart|checkout|login)\b|#|mailto:|tel:/i;

/** Blog pagination (/blog/page/2), unless the link's label says it's a real page (/page/177 "Executive Committee"). */
const PAGINATION = /\/page\/\d+\/?(\?|$)/i;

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
  const links = parse(html).querySelectorAll("a[href]").map((a) => ({ h: a.getAttribute("href")!.trim(), label: a.textContent.replace(/\s+/g, " ").trim() })).filter(({ h, label }) => h && !SKIP.test(h) && !(PAGINATION.test(h) && !WORTH.test(label)));
  const urls = new Set<string>();
  // Some sites use opaque addresses (/page/177), so a link counts when its address or its label says what it is.
  const labelOf = new Map<string, string>();
  for (const { h, label } of links) {
    try {
      const u = new URL(h, base);
      if (u.hostname.replace(/^www\./, "") !== host || !/^https?:$/.test(u.protocol)) continue;
      u.hash = ""; u.search = "";
      if (u.pathname === "/" || !(WORTH.test(u.pathname) || (label.length < 40 && WORTH.test(label)))) continue;
      urls.add(u.href);
      if (!WORTH.test(u.pathname)) labelOf.set(u.href, label);
    } catch { /* bad href */ }
  }
  const depth = (u: string) => new URL(u).pathname.split("/").filter(Boolean).length;
  // A couple of pages per kind, so ten practice-area pages don't crowd out the team page.
  const kind = (u: string) => ((new URL(u).pathname.match(WORTH) ?? labelOf.get(u)?.match(WORTH))?.[0] ?? "").toLowerCase().replace(/s$/, "");
  const perKind = new Map<string, number>();
  return [...urls].sort((a, b) => depth(a) - depth(b)).filter((u) => {
    const k = kind(u); const n = perKind.get(k) ?? 0;
    if (n >= (/attorney|lawyer|team|people|board|trustee|officer|leadership|executive/.test(k) ? 3 : 2)) return false;
    perKind.set(k, n + 1); return true;
  }).slice(0, max);
}

/** Paths robots.txt closes to every crawler or to ours. Only Disallow lines are honoured, longest-prefix style. */
export function robotsDisallows(txt: string) {
  const out: string[] = [];
  let applies = false, inAgents = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([\w-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const [k, v] = [m[1].toLowerCase(), m[2].trim()];
    if (k === "user-agent") { if (!inAgents) applies = false; inAgents = true; if (v === "*" || /agencysiteresearch/i.test(v)) applies = true; continue; }
    inAgents = false;
    if (k === "disallow" && applies && v) out.push(v);
  }
  return out;
}
const allowed = (path: string, rules: string[]) => !rules.some((r) => path.startsWith(r.replace(/\*.*$/, "")));

const PEOPLE = /attorney|lawyer|team|people|staff|professional|board|trustee|officer|leadership|executive/i;

/**
 * Pages about people that sit one level down (About › Executive Committee),
 * read from the first round's pages. Only people pages, a few at most.
 */
export function secondHop(homeUrl: string, pages: { url: string; html: string }[], max = 3) {
  const have = new Set(pages.map((p) => p.url.replace(/\/$/, "")));
  const out: string[] = [];
  for (const p of pages.slice(1)) {
    for (const u of pickLinks(homeUrl, p.html, 30)) {
      if (out.length >= max) return out;
      const key = u.replace(/\/$/, "");
      if (have.has(key)) continue;
      const label = parse(p.html).querySelectorAll("a[href]").find((a) => { try { return new URL(a.getAttribute("href")!, homeUrl).href.replace(/\/$/, "") === key; } catch { return false; } })?.textContent ?? "";
      if (!PEOPLE.test(new URL(u).pathname) && !PEOPLE.test(label)) continue;
      have.add(key); out.push(u);
    }
  }
  return out;
}

export async function crawlSite(url: string, f: FetchLike = fetch, pauseMs = PAUSE_MS): Promise<Page[]> {
  const robots = await get(f, new URL("/robots.txt", url).href).catch(() => null);
  const rules = robots && robots.status < 400 && !isChallenge(robots.status, robots.body) && /disallow|user-agent/i.test(robots.body) ? robotsDisallows(robots.body) : [];
  if (!allowed(new URL(url).pathname || "/", rules)) throw new SiteBlockedError(url, "robots.txt asks crawlers to stay out");
  const home = await get(f, url).catch((e) => { throw new Error(`Could not reach ${url}: ${e?.message ?? e}`); });
  if (isChallenge(home.status, home.body)) throw new SiteBlockedError(url, "a bot check");
  if (home.status >= 400) throw new Error(`${url} answered ${home.status}`);
  const pages: Page[] = [{ url: home.url, html: home.body }];
  for (const u of pickLinks(home.url, home.body)) {
    if (!allowed(new URL(u).pathname, rules)) continue;
    await new Promise((r) => setTimeout(r, pauseMs));
    const p = await get(f, u).catch(() => null);
    if (p && p.status < 400 && /html/i.test(p.type || "text/html") && !isChallenge(p.status, p.body)) pages.push({ url: p.url, html: p.body });
  }
  for (const u of secondHop(home.url, pages)) {
    if (!allowed(new URL(u).pathname, rules)) continue;
    await new Promise((r) => setTimeout(r, pauseMs));
    const p = await get(f, u).catch(() => null);
    if (p && p.status < 400 && /html/i.test(p.type || "text/html") && !isChallenge(p.status, p.body)) pages.push({ url: p.url, html: p.body });
  }
  return pages;
}
