// The client's own words for the things a homepage leads with: the offer they
// put up front (free consultation, free estimate, book online...) and their
// main heading. Pulled verbatim from the current homepage so new concepts keep
// the client's phrasing instead of inventing new copy.

const OFFERS = [
  /free\s+(initial\s+)?consultations?/i,
  /free\s+case\s+(evaluation|review)/i,
  /free\s+(estimates?|quotes?|inspections?|assessments?|trial|first\s+visit)/i,
  /book\s+(an?\s+|your\s+)?(appointment|consultation|visit|now|online)/i,
  /schedule\s+(an?\s+|your\s+)?(appointment|consultation|visit)/i,
  /request\s+(an?\s+)?(quote|estimate|appointment|consultation)/i,
];

export interface SiteVoice {
  /** Button or link text for the lead offer, exactly as on the site ("Get Free Consultation"). */
  offerCta?: string;
  /** Short name of the offer in sentence case ("Free consultation"). */
  offer?: string;
  /** Main heading, de-shouted if it was set in capitals. */
  headline?: string;
}

const decode = (s: string) =>
  s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#8217;|&rsquo;/g, "’").replace(/&#039;|&#39;/g, "'").replace(/&quot;/g, '"');
const text = (html: string) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const SMALL = new Set(["and", "or", "of", "the", "a", "an", "in", "on", "for", "to", "at", "by"]);
/** "NEW JERSEY BUSINESS ATTORNEYS" -> "New Jersey Business Attorneys"; mixed case is kept as written. */
export function deShout(s: string) {
  if (s !== s.toUpperCase() || !/[A-Z]/.test(s)) return s;
  return s.toLowerCase().split(" ").map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
}
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

export function extractSiteVoice(html: string): SiteVoice {
  const body = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, "");
  const voice: SiteVoice = {};

  // Links and buttons first (that is the wording people click), then headings.
  const candidates = [
    ...[...body.matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => text(m[2])),
    ...[...body.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)].map((m) => text(m[1])),
  ].filter((t) => t && t.length <= 60);
  for (const re of OFFERS) {
    const hits = candidates.filter((t) => re.test(t));
    if (!hits.length) continue;
    // The most repeated wording wins; ties go to the first one on the page.
    const count = new Map<string, number>();
    for (const h of hits) count.set(h, (count.get(h) ?? 0) + 1);
    const cta = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0].replace(/[:\s]+$/, "");
    voice.offerCta = deShout(cta);
    voice.offer = sentence(cta.match(re)![0].replace(/\s+/g, " "));
    break;
  }

  const h1 = body.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1 && text(h1[1])) voice.headline = deShout(text(h1[1]));
  return voice;
}
