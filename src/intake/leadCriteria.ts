// What makes a lead worth pitching, beyond "no website": Eric sets these on a
// search or a schedule. All of them use data Google's Places API already
// returns, so they cost nothing extra except the radius, which looks up the
// town's center once per run.
import { z } from "zod";

/** National and regional chains: they have corporate websites and don't buy one from us. Matched against the start of the business name. */
export const CHAINS = [
  "Great Clips", "Supercuts", "Sport Clips", "Fantastic Sams", "Cost Cutters", "SmartStyle", "Regis", "Hair Cuttery", "Ulta",
  "Floyd's 99", "The Lash Lounge", "European Wax Center", "Drybar", "Massage Envy", "Hand & Stone", "Elements Massage",
  "Roto-Rooter", "Mr. Rooter", "Benjamin Franklin Plumbing", "Mr. Electric", "Mister Sparky", "One Hour Heating", "ARS",
  "Molly Maid", "Merry Maids", "The Maids", "Stanley Steemer", "Chem-Dry", "ServiceMaster", "Servpro", "Two Men and a Truck",
  "Jiffy Lube", "Valvoline", "Meineke", "Midas", "Firestone", "Pep Boys", "Monro", "Mavis", "Precision Tune",
  "Subway", "Dunkin", "Starbucks", "McDonald's", "Domino's", "Pizza Hut", "Papa John's", "Little Caesars", "Jersey Mike's",
  "Anytime Fitness", "Planet Fitness", "Orangetheory", "Crunch Fitness", "The UPS Store", "FedEx", "H&R Block", "Jackson Hewitt",
  "State Farm", "Allstate", "Edward Jones", "RE/MAX", "Keller Williams", "Coldwell Banker", "Century 21", "Kumon", "Mathnasium",
  "Banfield", "VCA", "PetSmart", "Petco", "CVS", "Walgreens", "Rite Aid",
];

export const PRICE_LEVELS = ["", "$", "$$", "$$$", "$$$$"];

export const LeadCriteriaSchema = z.object({
  /** Google stars, 1 to 5 in half steps. Listings without a rating are left out. */
  minRating: z.number().min(1).max(5).optional(),
  minReviews: z.number().int().min(1).max(10_000).optional(),
  /** Miles from the town's center, instead of whatever Google counts as "in" the town. */
  radiusMiles: z.number().min(1).max(50).optional(),
  requirePhone: z.boolean().optional(),
  requireHours: z.boolean().optional(),
  skipChains: z.boolean().optional(),
  /** Extra names to skip (matched anywhere in the name, ignoring case). */
  skipNames: z.array(z.string().min(2).max(80)).max(100).optional(),
  /** 1 = $ ... 4 = $$$$. Listings with no price level on Google are kept, since most small shops have none. */
  minPriceLevel: z.number().int().min(1).max(4).optional(),
});
export type LeadCriteria = z.infer<typeof LeadCriteriaSchema>;

export function parseCriteria(v: unknown): LeadCriteria {
  const r = LeadCriteriaSchema.safeParse(v ?? {});
  return r.success ? r.data : {};
}

/** The criteria fields of a Leads page form (see app/admin/leads/CriteriaFields.tsx). */
export function criteriaFromForm(form: FormData): LeadCriteria {
  const num = (k: string) => { const v = Number(String(form.get(k) ?? "").trim()); return String(form.get(k) ?? "").trim() && Number.isFinite(v) && v > 0 ? v : undefined; };
  const on = (k: string) => (form.get(k) ? true : undefined);
  const skipNames = String(form.get("skipNames") ?? "").split(/[\n,]+/).map((s) => s.trim()).filter((s) => s.length >= 2).slice(0, 100);
  const c: LeadCriteria = {
    minRating: num("minRating"), minReviews: num("minReviews") && Math.round(num("minReviews")!), radiusMiles: num("radiusMiles"),
    requirePhone: on("requirePhone"), requireHours: on("requireHours"), skipChains: on("skipChains"),
    skipNames: skipNames.length ? skipNames : undefined, minPriceLevel: num("minPriceLevel") && Math.round(num("minPriceLevel")!),
  };
  const r = LeadCriteriaSchema.safeParse(JSON.parse(JSON.stringify(c)));
  if (!r.success) throw new Error(`Check the lead criteria: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  return r.data;
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9&' ]+/g, " ").replace(/\s+/g, " ").trim();
const CHAIN_KEYS = CHAINS.map(norm);

export function isChain(name: string) {
  const n = norm(name);
  return CHAIN_KEYS.some((c) => n === c || n.startsWith(`${c} `));
}

export type CriteriaListing = { name: string; rating?: number; ratingCount?: number; phone?: string; hours?: string[]; priceLevel?: number; distanceMiles?: number };

/** Why a listing doesn't fit, or null when it does. */
export function failsCriteria(p: CriteriaListing, c: LeadCriteria): string | null {
  if (c.minRating && (p.rating ?? 0) < c.minRating) return "rating";
  if (c.minReviews && (p.ratingCount ?? 0) < c.minReviews) return "reviews";
  if (c.radiusMiles && p.distanceMiles !== undefined && p.distanceMiles > c.radiusMiles) return "distance";
  if (c.requirePhone && !p.phone) return "phone";
  if (c.requireHours && !p.hours?.length) return "hours";
  if (c.skipChains && isChain(p.name)) return "chain";
  if (c.skipNames?.some((s) => norm(p.name).includes(norm(s)))) return "name";
  if (c.minPriceLevel && p.priceLevel !== undefined && p.priceLevel < c.minPriceLevel) return "price";
  return null;
}

/** "4★+ · 20+ reviews · within 10 mi · phone · hours · no chains · $$+" */
export function describeCriteria(c: LeadCriteria) {
  return [
    c.minRating && `${c.minRating}★+`,
    c.minReviews && `${c.minReviews}+ reviews`,
    c.radiusMiles && `within ${c.radiusMiles} mi`,
    c.requirePhone && "has phone",
    c.requireHours && "has hours",
    c.skipChains && "no chains",
    c.skipNames?.length && `skips ${c.skipNames.length} name${c.skipNames.length === 1 ? "" : "s"}`,
    c.minPriceLevel && `${PRICE_LEVELS[c.minPriceLevel]}+`,
  ].filter(Boolean).join(" · ");
}

/** Miles between two points. */
export function milesBetween(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 3958.8, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude), dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** A box around a point, for Google's locationRestriction (Text Search takes a rectangle). */
export function boxAround(c: { latitude: number; longitude: number }, miles: number) {
  const dLat = miles / 69.0, dLng = miles / (69.17 * Math.cos((c.latitude * Math.PI) / 180));
  return { low: { latitude: c.latitude - dLat, longitude: c.longitude - dLng }, high: { latitude: c.latitude + dLat, longitude: c.longitude + dLng } };
}
