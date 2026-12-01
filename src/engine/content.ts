// The design engine's content model: a client profile (read off their site, or
// written by hand) reduced to exactly what a house-style template places on the
// page. Every field is real client content or empty; templates drop a section
// rather than fill it with invented copy.
import type { ClientProfile } from "../research/profile";

export const esc = (s: string | undefined | null) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Typographer's quotes and apostrophes in display copy. */
export const typo = (s: string) => s.replace(/(^|[\s(“])'/g, "$1‘").replace(/'/g, "’").replace(/(^|[\s(])"/g, "$1“").replace(/"/g, "”").replace(/\.\.\./g, "…");
export const t = (s: string | undefined | null) => esc(typo(String(s ?? "")));

const STATES: Record<string, string> = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "Washington, D.C.", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming" };

export interface Person { name: string; role: string; focus?: string; photo?: string; initials: string }
export interface Service { name: string; blurb?: string }
export interface SiteContent {
  name: string; legalName: string; law: boolean;
  place: string;               // "Somerville, New Jersey"
  descriptor: string;          // "Attorneys at law in Somerville, New Jersey"
  words: { services: string; team: string; teamOne: string; contact: string };
  phone?: { display: string; href: string };
  fax?: string; email?: string;
  address?: { line1: string; line2: string; mapsUrl: string };
  languages: string[]; spanish: boolean;
  /** Their lead offer in their own words, or a plain "Contact us" when their site has none. */
  offer: { has: boolean; label: string; cta: string; line: string; note?: string };
  hero: { headline: string; lede: string };
  intro: string;
  doors: { title: string; items: Service[] }[]; // services grouped by who they're for, when the site groups them
  services: Service[];                          // every service, flat
  team: Person[];
  stats: { value: string; label: string }[];
  testimonials: { quote: string; author: string }[];
  photos: { src: string; alt: string }[];
  logo?: string;
  brand?: string;
  disclaimer?: string;
  payments?: { label: string; url: string };
  social: { label: string; href: string }[];
}

const initials = (name: string) =>
  name.replace(/,.*$/, "").replace(/\b(Dr|Mr|Mrs|Ms)\.?\s+/g, "").split(/\s+/).filter((w) => /^[A-Z]/.test(w) && !/^(Jr|Sr|II|III|IV)\.?$/.test(w) && !/^[A-Z]\.$/.test(w))
    .map((w) => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join("");
const sentences = (s: string, max: number) => {
  const parts = s.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [s];
  let out = "";
  for (const p of parts) { if ((out + p).length > max && out) break; out += p; }
  return out.trim();
};

/** WCAG relative luminance contrast of a hex color against white. */
export function contrastOnWhite(hex: string) {
  const ch = (i: number) => { const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * ch(0) + 0.7152 * ch(1) + 0.0722 * ch(2);
  return 1.05 / (L + 0.05);
}
/** Darkens a color until white text on it passes 4.5:1. */
export function readableOnWhite(hex: string) {
  let [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let i = 0; i < 20 && contrastOnWhite(`#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`) < 4.5; i++) [r, g, b] = [r, g, b].map((v) => Math.round(v * 0.9));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

export function buildSiteContent(p: ClientProfile): SiteContent {
  const org = /association|society|chamber|federation|alliance|guild|council|foundation/i.test(p.industry);
  const law = !org && /law|legal|attorney/i.test(p.industry);
  const state = STATES[p.address.state?.toUpperCase()] ?? p.address.state;
  const place = [p.address.city, state].filter(Boolean).join(", ");
  const v = p.voice ?? {};
  const has = !!(v.offer || v.offerCta);
  const offerLabel = v.offer ?? (v.offerCta ? v.offerCta.replace(/^(get|request|schedule|book)\s+(a|an|your)?\s*/i, "").replace(/^./, (c) => c.toUpperCase()) : "Contact us");
  const services = p.serviceGroups.flatMap((g) => g.groups.map((x) => ({ name: x.name, blurb: x.blurb })));
  const grouped = p.serviceGroups.filter((g) => g.audience && g.groups.length);
  const headline = p.tagline ?? v.headline ?? (law && p.address.city ? `${p.address.city} attorneys.` : p.shortName);
  const lede = sentences([v.headline && v.headline !== headline ? `${v.headline}.` : "", p.about[0] ?? ""].filter(Boolean).join(" "), 260);
  return {
    name: p.shortName, legalName: p.legalName, law, place,
    descriptor: law ? `Attorneys at law${place ? ` in ${place}` : ""}` : [p.industry.replace(/^./, (c) => c.toUpperCase()), place].filter(Boolean).join(" in "),
    words: law
      ? { services: "Practice areas", team: "Our attorneys", teamOne: "attorney", contact: "Contact us" }
      : org
        ? { services: "What we offer", team: "Leadership", teamOne: "officer", contact: "Contact us" }
        : { services: "Services", team: "Our team", teamOne: "person", contact: "Contact us" },
    phone: p.phone ? { display: p.phone, href: `tel:+1${p.phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "")}` } : undefined,
    fax: p.fax, email: p.email,
    address: p.address.street ? {
      line1: p.address.street, line2: [p.address.city, [p.address.state, p.address.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "),
      mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address.mapsQuery ?? `${p.address.street}, ${p.address.city}, ${p.address.state} ${p.address.zip}`)}`,
    } : undefined,
    languages: p.languages, spanish: p.languages.some((l) => /spanish|español/i.test(l)),
    offer: {
      has, label: offerLabel,
      cta: v.offerCta ?? (v.offer ? `Get ${v.offer.replace(/^free\b/i, "Free")}` : "Contact us"),
      line: v.offerLine ?? (v.offer ? `Get a ${v.offer.toLowerCase()}` : "Call us"),
      note: v.offerNote,
    },
    hero: { headline, lede },
    // The services intro must not repeat the hero lede word for word.
    intro: sentences([p.summary, ...p.about].find((s) => s && !lede.includes(sentences(s, 80).slice(0, 60))) ?? "", 240),
    doors: grouped.length >= 2 ? grouped.slice(0, 3).map((g) => ({ title: g.audience, items: g.groups.slice(0, 6).map((x) => ({ name: x.name, blurb: x.blurb })) })) : [],
    services,
    team: p.team.map((m) => ({ ...m, initials: initials(m.name) })),
    stats: p.stats.slice(0, 4),
    testimonials: p.testimonials.slice(0, 4),
    photos: p.photos.map((x) => ({ src: x.src, alt: x.alt })),
    logo: p.brand?.logo,
    brand: p.brand?.color ? readableOnWhite(p.brand.color) : undefined,
    disclaimer: p.disclaimer,
    payments: p.payments,
    social: p.social,
  };
}

/** Splits a list into n columns of near-equal length. */
export function columns<T>(xs: T[], n: number): T[][] {
  const per = Math.ceil(xs.length / n);
  return Array.from({ length: n }, (_, i) => xs.slice(i * per, (i + 1) * per)).filter((c) => c.length);
}

export const arrow = '<i class="arrow" aria-hidden="true"></i>';
