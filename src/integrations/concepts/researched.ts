// Concept generator that writes from the client's researched profile (their
// real services, team, results, reviews and contact details) instead of
// placeholder copy. Falls back to the starter library when no profile exists.
//
// Each "direction" is a different design AND a different information
// architecture, so the client compares two real options rather than two
// colour swaps of one page.
import { parseProfile, type ClientProfile } from "../../research/profile";
import { libraryGenerator } from "./library";
import type { ConceptDraft, ConceptGenerator, SectionDraft } from "./types";

/** A membership organization (bar association, chamber, society) rather than a firm. */
const isOrg = (p: ClientProfile) => /association|society|chamber|federation|alliance|guild|council|foundation/i.test(p.industry);
/** A law firm; anything else (a plumber, a salon) gets plain business wording. */
const isLaw = (p: ClientProfile) => !isOrg(p) && /law|legal|attorney/i.test(p.industry);
/** Section labels in the client's own trade's words. */
const labels = (p: ClientProfile) => isLaw(p)
  ? { services: "Practice areas", team: "Attorneys", teamHeading: "Our attorneys", results: "Results", reviews: "Client testimonials", reviewsHeading: "Testimonials" }
  : isOrg(p)
    ? { services: "What we offer", team: "Leadership", teamHeading: "Leadership", results: "Highlights", reviews: "Testimonials", reviewsHeading: "Testimonials" }
    : { services: "Services", team: "Our team", teamHeading: "Our team", results: "Highlights", reviews: "Reviews", reviewsHeading: "What customers say" };
const tel = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;
const maps = (p: ClientProfile) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address.mapsQuery ?? `${p.address.street}, ${p.address.city}, ${p.address.state} ${p.address.zip}`)}`;
const initials = (name: string) => name.replace(/,.*$/, "").split(/\s+/).filter((w) => /^[A-Z]/.test(w) && !/^(Jr|Sr|II|III)\.?$/.test(w)).map((w) => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join("");

function common(p: ClientProfile) {
  const all = p.serviceGroups.flatMap((g) => g.groups.map((x) => x.name));
  return {
    contact: {
      heading: isOrg(p) ? "Get in touch" : isLaw(p) ? "Talk to an attorney" : "Get in touch",
      intro: /free consultation/i.test(p.voice?.offer ?? "") ? "Free initial consultation. Call, email, or stop by the office." : "Call, email, or stop by the office.",
      phone: p.phone, phoneHref: tel(p.phone), fax: p.fax, email: p.email,
      address: `${p.address.street}, ${p.address.city}, ${p.address.state} ${p.address.zip}`,
      addressNote: p.address.note, mapsUrl: maps(p),
      languages: p.languages.length > 1 ? `Se habla español` : undefined,
      payment: p.payments, disclaimer: p.disclaimer,
      form: ["Name", "Email", "Phone", "How can we help?"],
    },
    footer: {
      legalName: p.legalName, address: `${p.address.street}, ${p.address.city}, ${p.address.state} ${p.address.zip}`,
      phone: p.phone, email: p.email, serviceArea: p.serviceArea, disclaimer: p.disclaimer, social: p.social,
      links: !isLaw(p) && !isOrg(p) ? [{ label: "Services", href: "#services" }, { label: "Contact", href: "#contact" }] : isOrg(p) ? [{ label: "What we offer", href: "#practice-areas" }, { label: "Leadership", href: "#attorneys" },{ label: "Contact", href: "#contact" }] : [{ label: "Practice areas", href: "#practice-areas" }, { label: "Attorneys", href: "#attorneys" }, { label: "Results", href: "#results" }, { label: "Contact", href: "#contact" }],
    },
    practiceCount: all.length,
  };
}

function heritage(p: ClientProfile): ConceptDraft {
  const c = common(p);
  const sections: SectionDraft[] = [
    { kind: "HERO", title: "Hero", content: {
      eyebrow: `${p.address.city}, ${p.address.state} · ${p.serviceArea ?? ""}`.replace(/ · $/, ""),
      headline: p.tagline ?? p.shortName, subhead: p.summary,
      primaryCta: { label: `Free consultation: ${p.phone}`, href: tel(p.phone) },
      secondaryCta: p.payments ? { label: p.payments.label, href: p.payments.url } : undefined,
    } },
    { kind: "RESULTS", title: "Results", content: { heading: "Recent results", items: p.results.slice(0, 4), disclaimer: "Prior results do not guarantee a similar outcome." } },
    { kind: "SERVICES", title: "Practice areas", content: {
      heading: "Practice areas", intro: `${c.practiceCount} practice groups, one firm. Every matter is handled by attorneys who focus on that area.`,
      groups: p.serviceGroups.map((g) => ({ audience: g.audience, items: g.groups.map((x) => ({ name: x.name, blurb: x.blurb })) })),
    } },
    { kind: "ABOUT", title: "About the firm", content: { heading: "About the firm", paragraphs: p.about, stats: p.stats } },
    { kind: "TEAM", title: "Attorneys", content: { heading: "Our attorneys", members: p.team.map((m) => ({ ...m, initials: initials(m.name) })) } },
    { kind: "TESTIMONIALS", title: "Client testimonials", content: { heading: "What clients say", quotes: p.testimonials } },
    { kind: "CONTACT", title: "Contact", content: c.contact },
    { kind: "FOOTER", title: "Footer", content: c.footer },
  ];
  return {
    name: "Heritage", templateKey: "law-heritage",
    styleDirection: "Traditional and authoritative: navy and brass, serif headlines, results up front. Feels like the courthouse across the street.",
    palette: { primary: "#1D3557", secondary: "#14213D", accent: "#C9A86A", background: "#FFFFFF", text: "#1B1F2A" },
    sections,
  };
}

function modern(p: ClientProfile): ConceptDraft {
  const c = common(p);
  const sections: SectionDraft[] = [
    { kind: "HERO", title: "Hero", content: {
      eyebrow: p.shortName,
      headline: "How can we help?",
      subhead: `${p.industry === "Law firm" ? "Attorneys" : "Advisors"} for businesses, municipalities and families across ${p.serviceArea ? p.serviceArea[0].toLowerCase() + p.serviceArea.slice(1) : "the region"}. Free first consultation.`,
      primaryCta: { label: `Call ${p.phone}`, href: tel(p.phone) },
      secondaryCta: { label: "Email us", href: `mailto:${p.email ?? ""}` },
      audienceLinks: p.serviceGroups.map((g) => ({ label: g.audience, href: "#practice-areas", blurb: g.groups.slice(0, 3).map((x) => x.name).join(" · ") })),
    } },
    { kind: "SERVICES", title: "Practice areas", content: {
      heading: "Find the right attorney", intro: "Choose the area closest to your situation. Not sure? Call and we'll point you to the right person.",
      groups: p.serviceGroups.map((g) => ({ audience: g.audience, items: g.groups.map((x) => ({ name: x.name, blurb: x.blurb })) })),
    } },
    { kind: "RESULTS", title: "Results", content: { heading: "Serious results in serious cases", items: p.results.slice(0, 6), disclaimer: "Prior results do not guarantee a similar outcome." } },
    { kind: "TESTIMONIALS", title: "Client testimonials", content: { heading: "Clients in their own words", quotes: p.testimonials } },
    { kind: "TEAM", title: "Attorneys", content: { heading: `${p.team.length} attorneys, one team`, members: p.team.map((m) => ({ ...m, initials: initials(m.name) })) } },
    { kind: "ABOUT", title: "About the firm", content: { heading: `Why ${p.shortName}`, paragraphs: p.about.slice(0, 2), stats: p.stats } },
    { kind: "CONTACT", title: "Contact", content: { ...c.contact, heading: "Get a free consultation" } },
    { kind: "FOOTER", title: "Footer", content: c.footer },
  ];
  return {
    name: "Modern Counsel", templateKey: "law-modern",
    styleDirection: "Clean and task-first: deep teal with an amber call button, plain-English headings, practice-area finder at the top. Built for people on their phone looking for help today.",
    palette: { primary: "#0B4F5C", secondary: "#0F172A", accent: "#F2A93B", background: "#FFFFFF", text: "#0F172A" },
    sections,
  };
}

// The three house styles from design-lab/ (Civic, Gallery, Main Street). Each
// is a hand-designed homepage under previews/sites/<client>-<style>/ built from
// the same researched content; the sections below are what the client rates.
//
// Copy rules, so a concept reads like the client and not like us:
// - Lead with the client's own offer (profile.voice: "Get a free consultation"),
//   in their words, with the phone number beside it.
// - Headings use the labels the client's site already uses (Practice areas,
//   Results, Our attorneys, Testimonials); body copy comes from their about text.
// - Only a house style's one signature line may be ours, and only where the
//   client has nothing to say there.

/** The client's lead offer in their words, with plain fallbacks when research found none. */
export function leadOffer(p: ClientProfile) {
  const v = p.voice ?? {};
  // No offer on their site means none on ours: never promise a free consultation they don't give.
  const offer = v.offer ?? "Contact us";
  const line = v.offerLine ?? (v.offer ? `Get a ${v.offer.toLowerCase()}` : "Call us today");
  return {
    offer,
    cta: v.offerCta ?? (v.offer ? `Get ${v.offer}` : "Contact us"),
    line: `${line}: ${p.phone}`,
    note: v.offerNote,
    headline: v.headline,
  };
}

function houseStyle(p: ClientProfile, h: { hero: string; eyebrow?: string }, order: SectionDraft["kind"][]): SectionDraft[] {
  const c = common(p);
  const o = leadOffer(p);
  const intro = [o.headline ? `${o.headline}.` : "", p.about[0]].filter(Boolean).join(" ");
  const L = labels(p);
  const all: Record<string, SectionDraft> = {
    HERO: { kind: "HERO", title: "Hero", content: {
      eyebrow: h.eyebrow ?? o.line, headline: h.hero, subhead: intro,
      primaryCta: { label: o.cta, href: "#contact" },
      secondaryCta: { label: p.phone, href: tel(p.phone) },
    } },
    SERVICES: { kind: "SERVICES", title: L.services, content: {
      heading: L.services, intro: p.summary,
      groups: p.serviceGroups.map((g) => ({ audience: g.audience, items: g.groups.map((x) => ({ name: x.name, blurb: x.blurb })) })),
    } },
    RESULTS: { kind: "RESULTS", title: L.results, content: { heading: L.results, items: p.results.slice(0, 5), ...(isLaw(p) ? { disclaimer: "Prior results do not guarantee a similar outcome." } : {}) } },
    TEAM: { kind: "TEAM", title: L.team, content: { heading: L.teamHeading, members: p.team.map((m) => ({ ...m, initials: initials(m.name) })) } },
    TESTIMONIALS: { kind: "TESTIMONIALS", title: L.reviews, content: { heading: L.reviewsHeading, quotes: p.testimonials } },
    CONTACT: { kind: "CONTACT", title: "Contact", content: { ...c.contact, heading: o.note ?? o.offer, cta: o.cta } },
    FOOTER: { kind: "FOOTER", title: "Footer", content: c.footer },
  };
  // A section with nothing of theirs to show isn't on the page (the engine drops it), so the client isn't asked to review it.
  const empty: Partial<Record<string, boolean>> = { RESULTS: !p.results.length && p.stats.length < 2, TEAM: !p.team.length, TESTIMONIALS: !p.testimonials.length };
  return order.filter((k) => !empty[k]).map((k) => all[k]);
}

function civic(p: ClientProfile): ConceptDraft {
  return {
    name: "Civic", templateKey: "law-civic",
    styleDirection: !isLaw(p) && !isOrg(p) ? "Clear and trustworthy: navy and blue with stone, serif headlines, your phone number and services in the first screen." : isOrg(p) ? "Institutional and trustworthy: navy and blue with stone, Source Serif headlines, what the association offers and its officers in the first screen." : "Institutional and trustworthy: the firm's own navy and blue with stone, Source Serif headlines, the free consultation and the seven name partners in the first screen.",
    palette: { primary: "#0C2340", secondary: "#0F4C8A", accent: "#0F4C8A", background: "#F4F1EA", text: "#14202E" },
    sections: houseStyle(p, { hero: p.tagline ?? p.shortName }, ["HERO", "RESULTS", "SERVICES", "TEAM", "TESTIMONIALS", "CONTACT", "FOOTER"]),
  };
}

function gallery(p: ClientProfile): ConceptDraft {
  return {
    name: "Gallery", templateKey: "law-gallery",
    styleDirection: !isLaw(p) && !isOrg(p) ? "Premium and quiet: near-black and bone, large Caslon type over your own photos, your main service right under the headline." : isOrg(p) ? "Premium and quiet: near-black and bone, large Caslon type over their own photography, their main offering right under the headline." : "Premium and quiet: near-black and bone, large Caslon type over black-and-white photography of the courthouse, the free consultation right under the headline.",
    palette: { primary: "#0F1113", secondary: "#1A1D20", accent: "#B8B2A6", background: "#E9E5DD", text: "#0F1113" },
    sections: houseStyle(p, { hero: p.tagline ?? p.shortName }, ["HERO", "SERVICES", "RESULTS", "TEAM", "TESTIMONIALS", "CONTACT", "FOOTER"]),
  };
}

function mainStreet(p: ClientProfile): ConceptDraft {
  const o = leadOffer(p);
  return {
    name: "Main Street", templateKey: "law-main-street",
    styleDirection: !isLaw(p) && !isOrg(p) ? "Local and approachable: forest green and brick on sand, with every service as a one-tap button and your number always in reach." : isOrg(p) ? "Local and approachable: forest green and brick on sand, with everything the association offers as one-tap buttons." : "Local and approachable: brick, forest green and sand over a warm photo of Main Street. The free consultation is the headline, with the firm's practice areas as one-tap buttons.",
    palette: { primary: "#1E3A2F", secondary: "#A23E27", accent: "#A23E27", background: "#F2EDE5", text: "#1C2420" },
    // The offer itself is the headline here; the firm's tagline moves above it.
    sections: houseStyle(p, { hero: `${o.line.replace(/:.*$/, "")}.`, eyebrow: p.tagline?.replace(/\.$/, "") }, ["HERO", "SERVICES", "RESULTS", "TESTIMONIALS", "TEAM", "CONTACT", "FOOTER"]),
  };
}

/** House styles first: with the default of three concepts per client, those are what clients see. */
const DIRECTIONS = [civic, gallery, mainStreet, heritage, modern];

export const researchedGenerator: ConceptGenerator = {
  id: "researched",
  async generate(brief, count) {
    const profile = parseProfile(brief.profile);
    if (!profile) return libraryGenerator.generate(brief, count);
    if (brief.voice) profile.voice = { ...brief.voice, ...profile.voice };
    return DIRECTIONS.slice(0, Math.max(1, Math.min(count, DIRECTIONS.length))).map((d) => d(profile));
  },
};
