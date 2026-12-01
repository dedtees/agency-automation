// Reads a client's current website (home page plus a few of its own pages) into
// a ClientProfile draft: contact details, services, team with headshots, reviews,
// results, photos, logo and brand color. Pure: give it the pages, it never fetches.
// What it can't find stays empty; nothing is made up. A later pass (Claude, or the
// owner in the admin) can tidy the copy, but the facts come from here.
import { parse, type HTMLElement } from "node-html-parser";
import type { ClientProfile } from "./profile";
import { deShout, extractSiteVoice } from "./voice";

export interface Page { url: string; html: string }

const clean = (s: string | undefined | null) =>
  (s ?? "")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&#8217;|&rsquo;/g, "’").replace(/&#8216;|&lsquo;/g, "‘")
    .replace(/&quot;|&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"').replace(/&#8211;|&ndash;/g, "–").replace(/&#8212;|&mdash;/g, "—")
    .replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();
const text = (el: HTMLElement | null | undefined) => clean(el?.textContent);
const abs = (href: string | undefined, base: string) => { try { return href ? new URL(href.trim(), base).href : undefined; } catch { return undefined; } };
const uniq = <T,>(xs: T[], key: (x: T) => string = (x) => String(x)) => { const seen = new Set<string>(); return xs.filter((x) => { const k = key(x).toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };

export function formatPhone(raw: string) {
  const d = raw.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : clean(raw);
}

// ---- structured data ------------------------------------------------------

function jsonLd(root: HTMLElement): any[] {
  const out: any[] = [];
  for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const v = JSON.parse(s.textContent);
      const walk = (x: any) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === "object") { out.push(x); if (x["@graph"]) walk(x["@graph"]); } };
      walk(v);
    } catch { /* broken JSON-LD is common; skip it */ }
  }
  return out;
}
const BUSINESS = /LegalService|Attorney|LocalBusiness|ProfessionalService|Organization|Dentist|Physician|MedicalBusiness|HomeAndConstructionBusiness|Store|Restaurant/i;
const typeOf = (x: any) => [].concat(x?.["@type"] ?? []).join(" ");

// ---- people ---------------------------------------------------------------

const ROLE = /\b(managing partner|founding partner|senior partner|name partner|partner|of counsel|senior associate|associate|counsel|attorney|lawyer|paralegal|legal assistant|office manager|owner|founder|co-founder|principal|president|president-elect|vice president|first vice president|second vice president|treasurer|secretary|trustee|chair|chairperson|co-chair|executive director|director|manager|dds|dmd|md|cpa|esq\.?)\b/i;
const NAME = /^(?:(?:dr|mr|mrs|ms)\.?\s+)?[A-Z][a-zA-Z’'\-]+(?:\s+(?:[A-Z]\.|[A-Z][a-zA-Z’'\-]+|de|del|van|von|da|di|la|le)){1,4}(?:,?\s+(?:Jr\.?|Sr\.?|II|III|IV|Esq\.?))?$/;
const NOT_NAME = /^(our|the|meet|contact|about|practice|areas?|read|learn|view|more|free|call|home|attorneys?|lawyers?|team|people|staff|services?|testimonials?|reviews?|results?|news|blog|privacy|terms|get|schedule|request|book)\b/i;
const NOT_PERSON = /\b(we|you|your|our|for|with|and|the|of|law|legal|justice|group|firm|office|offices|results|free|consultation|injury|attorneys?|lawyers?|services?|center|county|court|street|avenue|new|jersey|york|membership|members?|dues|renewal|newsletter|calendar|events?|programs?|forum|sponsors?|reception|annual|bar|association|committee|foundation|gallery|banking|photo|album|welcome)\b/i;
export const looksLikeName = (s: string) => s.length <= 48 && NAME.test(s) && !NOT_NAME.test(s) && !NOT_PERSON.test(s.replace(/,?\s+(Jr|Sr|Esq)\.?$/i, "")) && !/\d/.test(s);

function imgSrc(img: HTMLElement, base: string) {
  const set = img.getAttribute("data-srcset") ?? img.getAttribute("srcset");
  if (set) {
    const best = set.split(",").map((p) => p.trim().split(/\s+/)).map(([u, w]) => ({ u, w: parseInt(w) || 0 })).sort((a, b) => b.w - a.w)[0];
    if (best?.u) return abs(best.u, base);
  }
  const src = img.getAttribute("data-src") ?? img.getAttribute("data-lazy-src") ?? img.getAttribute("src");
  return src && !src.startsWith("data:") ? abs(src, base) : undefined;
}

function people(page: Page, root: HTMLElement) {
  const found: { name: string; role: string; photo?: string }[] = [];
  for (const img of root.querySelectorAll("img")) {
    const src = imgSrc(img, page.url);
    if (!src || /logo|icon|badge|award|avvo|superlawyer|martindale|seal|\.svg/i.test(src)) continue;
    // Walk up a few levels to the card that holds this headshot and its caption.
    let card: HTMLElement | null = img.parentNode as HTMLElement;
    for (let i = 0; i < 4 && card; i++) {
      const lines = card.structuredText.split("\n").map(clean).filter(Boolean);
      const alt = clean(img.getAttribute("alt")).replace(/\s*(headshot|photo|portrait|image)\b.*$/i, "");
      const name = lines.find(looksLikeName) ?? (looksLikeName(alt) ? alt : undefined);
      if (name && lines.length <= 8) {
        const role = lines.find((l) => l !== name && ROLE.test(l) && l.length < 60) ?? "";
        found.push({ name: name.replace(/,?\s+Esq\.?$/i, ""), role: clean(role), photo: src });
        break;
      }
      card = card.parentNode as HTMLElement;
    }
  }
  return found;
}

/** People listed as text ("President: Jane Doe", "Jane Doe, Esq. – Treasurer"), as on leadership and board pages. */
function rosterPeople(root: HTMLElement) {
  const found: { name: string; role: string }[] = [];
  const lines = root.querySelectorAll("li, p, td, tr, h3, h4, div").filter((e) => !e.querySelector("li, p, tr, div")).map((e) => clean(e.structuredText.replace(/\n/g, " ")));
  for (const l of lines) {
    if (l.length > 90) continue;
    let m = l.match(/^([A-Za-z\- ]{3,40}?)\s*[:–—-]\s+(.+)$/);
    if (m && ROLE.test(m[1]) && !looksLikeName(m[1])) {
      const name = m[2].replace(/,?\s+Esq\.?$/i, "").trim();
      if (looksLikeName(name)) { found.push({ name, role: m[1].trim() }); continue; }
    }
    m = l.match(/^(.+?),?\s+(?:Esq\.?\s*)?[,–—-]\s+([A-Za-z\- ]{3,40})$/);
    if (m && ROLE.test(m[2])) {
      const name = m[1].replace(/,?\s+Esq\.?$/i, "").trim();
      if (looksLikeName(name)) found.push({ name, role: m[2].trim() });
    }
  }
  return found;
}

/** The site's main menu: the first list of own-site links near the top that includes Home. Top items with their submenus. */
function mainMenu(root: HTMLElement) {
  const lists = root.querySelectorAll("nav ul, header ul, ul").filter((ul) => {
    if (ul.closest("footer")) return false;
    const items = ul.childNodes.filter((n): n is HTMLElement => (n as HTMLElement).tagName === "LI");
    return items.length >= 4 && items.length <= 14 && items.filter((li) => li.querySelector("a")).length >= 4
      && items.some((li) => /^home$/i.test(text(li.querySelector("a"))) || li.querySelector("a")?.getAttribute("href") === "/");
  });
  const ul = lists[0];
  if (!ul) return [];
  return ul.childNodes.filter((n): n is HTMLElement => (n as HTMLElement).tagName === "LI").map((li) => ({
    name: text(li.querySelector("a,span")),
    covers: li.querySelectorAll("ul a").map(text).filter((t) => t.length > 1 && t.length < 60),
  })).filter((x) => x.name.length > 2 && x.name.length < 50);
}

// ---- the extractor --------------------------------------------------------

const ADDRESS = /(\d{1,6}\s+[A-Za-z0-9.'’\- ]+?\b(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Drive|Dr\.?|Lane|Ln\.?|Way|Place|Pl\.?|Court|Ct\.?|Highway|Hwy\.?|Route|Rte\.?|Pike|Parkway|Pkwy\.?|Turnpike|Plaza|Square|Sq\.?)\b\.?(?:,?\s*(?:Suite|Ste\.?|Floor|Fl\.?|Unit|#)\s*[\w-]+)?),?\s+([A-Za-z .'’]+?),\s*([A-Z]{2})\.?\s+(\d{5})/;
const SKIP_LINK = /^(home|contact( us)?|about( us)?|blog|news|careers|privacy|terms|sitemap|login|pay|payments?|make a payment|español|espanol|more|read more|learn more|view all|all)$/i;
/** Membership organizations: a bar association, chamber, society. Checked before LAW, since a bar association talks about lawyers everywhere. */
const ORG = /\b(bar association|bar foundation|chamber of commerce|association|society|federation|alliance|guild|council)\b/i;
const LAW = /\b(attorney|attorneys|law firm|lawyer|lawyers|esq\.|practice areas?|legal services)\b/i;

export interface Extracted { profile: Partial<ClientProfile> & { legalName: string }; found: string[]; missing: string[] }

export function extractProfile(pages: Page[]): Extracted {
  if (!pages.length) throw new Error("No pages to read");
  const home = pages[0];
  const roots = pages.map((p) => ({ page: p, root: parse(p.html, { comment: false, blockTextElements: { script: true, style: true } }) }));
  const h = roots[0].root;
  const all = roots.map((r) => r.root);
  const ld = roots.flatMap((r) => jsonLd(r.root));
  const biz = ld.find((x) => BUSINESS.test(typeOf(x)) && x.name) ?? {};
  const meta = (n: string) => h.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.getAttribute("content");
  const found: string[] = [];
  const missing: string[] = [];

  // Name
  const title = clean(h.querySelector("title")?.textContent);
  const siteName = clean(meta("og:site_name")) || clean(biz.name) || title.split(/\s+[|–—-]\s+/).sort((a, b) => a.length - b.length)[0] || new URL(home.url).hostname.replace(/^www\./, "");
  const legalName = clean(biz.legalName) || clean(biz.name) || siteName.split(/\s+[|–—-]\s+/)[0];
  const shortName = siteName.split(/\s+[|–—-]\s+/)[0].replace(/,?\s+(LLC|L\.L\.C\.|LLP|P\.C\.|PC|PA|P\.A\.|PLLC|Inc\.?|Attorneys at Law|Law Firm|Law Offices?)\b.*$/i, "").trim() || siteName;

  // Contact
  const telLinks = all.flatMap((r) => r.querySelectorAll('a[href^="tel:"]')).map((a) => a.getAttribute("href")!.slice(4));
  const phoneRaw = clean(biz.telephone) || telLinks.sort((a, b) => telLinks.filter((x) => x === b).length - telLinks.filter((x) => x === a).length)[0] || (h.textContent.match(/\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/) ?? [])[0] || "";
  const phone = phoneRaw ? formatPhone(phoneRaw) : "";
  const faxM = clean(biz.faxNumber) || (all.map((r) => r.textContent).join(" ").match(/fax[:\s]*(\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4})/i) ?? [])[1];
  // Their own address only: one on their domain, else one on the home page. People pages list members' personal emails.
  const siteHost = new URL(home.url).hostname.replace(/^www\./, "");
  const mailtos = (r: HTMLElement) => r.querySelectorAll('a[href^="mailto:"]').map((a) => a.getAttribute("href")!.slice(7).split("?")[0].trim()).filter(Boolean);
  const email = clean(biz.email).replace(/^mailto:/, "") || all.flatMap(mailtos).find((e) => e.toLowerCase().endsWith("@" + siteHost)) || mailtos(h)[0];
  const a = biz.address && typeof biz.address === "object" ? [].concat(biz.address)[0] as any : null;
  const addrM = all.map((r) => clean(r.structuredText.replace(/\n/g, ", "))).join(" ").match(ADDRESS);
  const address = a?.streetAddress
    ? { street: clean(a.streetAddress), city: clean(a.addressLocality), state: clean(a.addressRegion), zip: clean(a.postalCode) }
    : addrM ? { street: clean(addrM[1]), city: clean(addrM[2]).replace(/^.*,\s*/, ""), state: addrM[3], zip: addrM[4] } : { street: "", city: "", state: "", zip: "" };
  (phone ? found : missing).push("phone");
  (address.street ? found : missing).push("address");

  // Words
  const voice = extractSiteVoice(home.html);
  const h1 = deShout(text(h.querySelector("h1")));
  const description = clean(meta("description") ?? meta("og:description") ?? biz.description);
  const paras = uniq(roots
    .filter((r) => r.page === home || /about|firm|who-we-are|our-story|history/i.test(r.page.url))
    .flatMap((r) => r.root.querySelectorAll("main p, article p, .content p, section p, p"))
    .map(text)
    .filter((t) => t.length >= 90 && t.length <= 700 && !/cookie|copyright|©|all rights reserved|disclaimer|attorney advertising|privacy/i.test(t)));
  const about = paras.slice(0, 3);
  if (!about.length && description) about.push(description);
  (about.length ? found : missing).push("about");

  // Services: the submenu under a "Practice Areas"/"Services" nav item, else the services page's headings.
  const svcNav = all.flatMap((r) => r.querySelectorAll("nav li, header li, .menu li"))
    .find((li) => /practice|services|areas of law|what we do|legal services/i.test(text(li.querySelector("a,span"))) && li.querySelector("ul"));
  let groups: { audience: string; groups: { name: string; blurb?: string; covers: string[] }[] }[] = [];
  if (svcNav) {
    const top = svcNav.querySelector("ul")!;
    const nested = top.childNodes.filter((n): n is HTMLElement => (n as HTMLElement).tagName === "LI");
    const hasSub = nested.some((li) => li.querySelector("ul"));
    if (hasSub) {
      groups = nested.map((li) => ({
        audience: text(li.querySelector("a,span")),
        groups: li.querySelectorAll("ul a").map((x) => ({ name: text(x), covers: [] })).filter((g) => g.name && !SKIP_LINK.test(g.name)),
      })).filter((g) => g.groups.length);
    } else {
      groups = [{ audience: "", groups: uniq(top.querySelectorAll("a").map((x) => ({ name: text(x), covers: [] as string[] })), (g) => g.name).filter((g) => g.name.length > 2 && g.name.length < 70 && !SKIP_LINK.test(g.name)) }];
    }
  }
  if (!groups.length || !groups.some((g) => g.groups.length)) {
    const svcPage = roots.find((r) => /practice|services|areas/i.test(r.page.url) && r.page !== home);
    const heads = svcPage ? svcPage.root.querySelectorAll("main h2, main h3, article h2, article h3, h2, h3").map(text) : [];
    const items = uniq(heads.filter((t) => t.length > 2 && t.length < 70 && !SKIP_LINK.test(t) && !/practice areas?|our services|contact|testimonials?|attorneys?/i.test(t)));
    groups = items.length ? [{ audience: "", groups: items.map((name) => ({ name, covers: [] })) }] : [];
  }
  if (!groups.length) {
    // Links that live under a practice-area or services path, wherever they sit on the page.
    const items = uniq(all.flatMap((r) => r.querySelectorAll("a[href]"))
      .filter((x) => /\/(practice[-_]areas?|practice|services|areas-of-practice|what-we-do)\/[^/?#]+/i.test(x.getAttribute("href")!))
      .map(text).filter((t) => t.length > 2 && t.length < 70 && !SKIP_LINK.test(t)));
    if (items.length) groups = [{ audience: "", groups: items.map((name) => ({ name, covers: [] })) }];
  }
  if (!groups.length) {
    // An organization's offerings are its main menu: Membership, Events, CLE, Find a Lawyer...
    const menu = mainMenu(h).filter((x) => !SKIP_LINK.test(x.name) && !/^(about|search|log ?in|sign ?in|join|my account|calendar of events)\b/i.test(x.name) && !/^about\b/i.test(x.name));
    if (menu.length >= 2) groups = [{ audience: "", groups: menu.map((x) => ({ name: x.name, covers: uniq(x.covers) })) }];
  }
  groups = groups.map((g) => ({ ...g, groups: uniq(g.groups, (x) => x.name).slice(0, 16) }));
  (groups.length ? found : missing).push("services");

  // Team
  const teamPages = roots.filter((r) => /attorney|lawyer|team|people|staff|professionals|our-firm|about|board|trustee|officer|leadership|committee|executive/i.test(r.page.url + " " + text(r.root.querySelector("title"))) || r.page === home);
  const team = uniq([
    ...teamPages.flatMap((r) => people(r.page, r.root)),
    ...teamPages.filter((r) => r.page !== home).flatMap((r) => rosterPeople(r.root)),
  ], (p) => p.name).slice(0, 40) as { name: string; role: string; photo?: string }[];
  // A board page's people are trustees even when the page doesn't say so next to each name.
  for (const r of teamPages) {
    if (!/trustee/i.test(r.page.url + " " + text(r.root.querySelector("title")))) continue;
    for (const p of people(r.page, r.root)) { const m = team.find((t) => t.name === p.name.replace(/,?\s+Esq\.?$/i, "")); if (m && !m.role) m.role = "Trustee"; }
  }
  (team.length ? found : missing).push("team");

  // Testimonials
  const testimonials = uniq(all.flatMap((r) => [...r.querySelectorAll("blockquote"), ...r.querySelectorAll('[class*="testimonial"],[class*="review"],[class*="quote"]')])
    .map((el) => {
      const cite = text(el.querySelector('cite,[class*="author"],[class*="name"],footer,strong'));
      const quote = text(el).replace(cite, "").replace(/^[“"]|[”"]$/g, "").trim();
      return { quote, author: cite.replace(/^[–—-]\s*/, "") || "Client" };
    })
    .filter((t) => t.quote.length >= 40 && t.quote.length <= 700), (t) => t.quote.slice(0, 60)).slice(0, 8);
  (testimonials.length ? found : missing).push("testimonials");

  // Results with a number in them
  const results = uniq(roots.filter((r) => /result|verdict|settlement|case|success/i.test(r.page.url) || r.page === home)
    .flatMap((r) => r.root.querySelectorAll("h2,h3,h4,strong,li,p"))
    .map(text)
    .filter((t) => /\$\s?\d[\d,.]*\s*(million|billion|thousand|[MK]\b)?/i.test(t) && /(verdict|settlement|recover|award|won|obtained|secured|judgment)/i.test(t) && t.length < 220))
    .slice(0, 6).map((t) => ({ title: t }));
  const stats = results.map((r) => ({ value: (r.title.match(/\$\s?\d[\d,.]*\s*(million|billion|M|K)?/i) ?? [""])[0].replace(/\s+/g, " ").replace(/ million/i, "M").replace(/ billion/i, "B"), label: r.title })).filter((s) => s.value);

  // Images: logo, then their own large photos (not headshots, not icons).
  const logoEl = h.querySelector('header img[src*="logo"],img[class*="logo"],a[class*="logo"] img,.logo img,[class*="brand"] img,header img');
  const logoImg = abs(clean(typeof biz.logo === "string" ? biz.logo : biz.logo?.url), home.url) || (logoEl ? imgSrc(logoEl, home.url) : undefined);
  const headshots = new Set(team.map((t) => t.photo));
  const photos = uniq(all.flatMap((r, i) => [
    ...r.querySelectorAll("img").map((img) => ({ src: imgSrc(img, pages[i].url), alt: clean(img.getAttribute("alt")), width: parseInt(img.getAttribute("width") ?? "") || undefined, height: parseInt(img.getAttribute("height") ?? "") || undefined })),
    ...[...pages[i].html.matchAll(/background(?:-image)?\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)].map((m) => ({ src: abs(m[1], pages[i].url), alt: "", width: undefined as number | undefined, height: undefined as number | undefined })),
  ]).filter((p): p is { src: string; alt: string; width: number | undefined; height: number | undefined } =>
    !!p.src && !headshots.has(p.src) && p.src !== logoImg && (/\.(jpe?g|webp|avif)(\?|$)/i.test(p.src) || (/\.png(\?|$)/i.test(p.src) && (p.width ?? 0) >= 800)) && !/ul_li|bullet|arrow|logo|icon|badge|award|avvo|superlawyer|martindale|seal|sprite|placeholder|gravatar|\bmap\b|cropped-.*-32x32/i.test(p.src) && (!p.width || p.width >= 500)), (p) => p.src.replace(/-\d+x\d+(?=\.\w+$)/, ""))
    .sort((x, y) => (y.width ?? 900) * (y.height ?? 600) - (x.width ?? 900) * (x.height ?? 600))
    .slice(0, 10)
    .map((p) => ({ src: p.src, alt: p.alt, ...(p.width ? { width: p.width } : {}), ...(p.height ? { height: p.height } : {}) }));

  // Brand color: theme-color, else the most used saturated color in the page's own CSS.
  const color = (() => {
    const tc = meta("theme-color");
    if (tc && /^#[0-9a-f]{6}$/i.test(tc) && saturated(tc)) return tc.toUpperCase();
    const css = h.querySelectorAll("style").map((s) => s.textContent).join(" ") + " " + h.querySelectorAll("[style]").map((e) => e.getAttribute("style")).join(" ");
    const counts = new Map<string, number>();
    for (const m of css.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
      const hex = m[1].length === 3 ? `#${[...m[1]].map((c) => c + c).join("")}` : `#${m[1]}`;
      if (saturated(hex)) counts.set(hex.toUpperCase(), (counts.get(hex.toUpperCase()) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  })();

  const bodyText = all.map((r) => r.textContent).join(" ");
  const languages = /se habla español|hablamos español|se habla espanol|hablamos espanol/i.test(bodyText) ? ["English", "Spanish"] : [];
  const social = uniq(all.flatMap((r) => r.querySelectorAll("a[href]")).map((x) => x.getAttribute("href")!)
    .filter((u) => /(facebook|linkedin|instagram|twitter|x)\.com\/[^/?#]+|youtube\.com\//i.test(u) && !/sharer|share\?|intent\//i.test(u)))
    .slice(0, 6).map((href) => ({ label: (href.match(/(facebook|linkedin|instagram|twitter|youtube|x)\.com/i)?.[1] ?? "Social").replace(/^./, (c) => c.toUpperCase()), href }));
  const disclaimer = clean(h.querySelectorAll("footer p, footer div, footer span").map(text).find((t) => /attorney advertising|prior results|disclaimer|not legal advice/i.test(t) && t.length < 600));
  const orgKind = (siteName + " " + legalName + " " + title).match(ORG)?.[1];
  const law = !orgKind && LAW.test(bodyText);

  const profile: Extracted["profile"] = {
    legalName, shortName,
    tagline: h1 && h1.length <= 90 && h1.toLowerCase() !== shortName.toLowerCase() ? h1 : undefined,
    industry: orgKind ? orgKind.toLowerCase() : law ? "law firm" : clean(biz["@type"] ? typeOf(biz).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase() : "local business"),
    summary: description || about[0] || "",
    phone, fax: faxM ? formatPhone(faxM) : undefined, email: email || undefined,
    address,
    languages,
    about: about.length ? about : [description || `${shortName} serves clients in ${address.city || "the area"}.`],
    stats,
    serviceGroups: groups,
    team: team.map((t) => ({ name: t.name, role: t.role || (law ? "Attorney" : ""), photo: t.photo })),
    testimonials, results,
    social, disclaimer: disclaimer || undefined,
    voice,
    brand: { logo: logoImg || undefined, color },
    photos,
  };
  return { profile, found, missing };
}

function saturated(hex: string) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 510;
  return max - min > 50 && l > 0.12 && l < 0.75;
}
