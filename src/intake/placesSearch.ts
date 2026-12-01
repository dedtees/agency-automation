// Finds local businesses with no website, through Google's official Places API
// (New) Text Search: "plumber in Somerville, NJ". Nothing here scrapes Google
// Maps or gets past a bot check; it's the documented API with Eric's key.
//
// A listing counts as "no website" when it has no website at all, or when its
// only link is a social or directory page (Facebook, Instagram, Yelp, a
// Linktree, a dead Google "business.site" page). Those are the businesses most
// likely to buy a real site.
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface PlaceListing {
  placeId: string;
  name: string;
  category?: string;
  phone?: string;
  address?: { street: string; city: string; state: string; zip: string };
  mapsUrl?: string;
  website?: string;
  rating?: number;
  ratingCount?: number;
  hours?: string[];
  status?: string;
}

export interface NoSiteLead extends PlaceListing {
  /** Set when their only web presence is a social or directory page. */
  socialUrl?: string;
  score: number;
}

const FIELDS = [
  "id", "displayName", "primaryTypeDisplayName", "nationalPhoneNumber", "websiteUri", "addressComponents",
  "googleMapsUri", "rating", "userRatingCount", "regularOpeningHours.weekdayDescriptions", "businessStatus",
].map((f) => `places.${f}`).concat("nextPageToken").join(",");

/** Hosts that are a social profile or directory listing, not the business's own website. */
const NOT_A_WEBSITE = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|linktr\.ee|yelp\.com|nextdoor\.com|business\.site|tiktok\.com|twitter\.com|x\.com|linkedin\.com|g\.page|google\.com|goo\.gl|youtube\.com|pinterest\.com|thumbtack\.com|angi\.com|homeadvisor\.com|houzz\.com|bbb\.org|yellowpages\.com|doordash\.com|grubhub\.com|ubereats\.com|toasttab\.com|booksy\.com|vagaro\.com|styleseat\.com|square\.site|wixsite\.com|godaddysites\.com|weebly\.com)$/i;

export function isSocialOnly(url?: string) {
  if (!url) return false;
  try { return NOT_A_WEBSITE.test(new URL(url).hostname.replace(/^www\./, "")); } catch { return false; }
}

/**
 * 0–100: how worth a call this lead is. An established business (many
 * reviews, good rating, a phone number, posted hours) with no site of its
 * own scores highest; a brand-new listing with nothing on it scores lowest.
 */
export function scoreLead(p: PlaceListing, socialOnly: boolean) {
  let s = socialOnly ? 30 : 40;
  s += Math.min(30, Math.round(15 * Math.log10((p.ratingCount ?? 0) + 1)));
  if ((p.rating ?? 0) >= 4.5) s += 15; else if ((p.rating ?? 0) >= 4) s += 10; else if ((p.rating ?? 0) >= 3.5) s += 4;
  if (p.phone) s += 10;
  if (p.hours?.length) s += 5;
  return Math.max(0, Math.min(100, s));
}

function toListing(p: any): PlaceListing {
  const part = (t: string, short = false) => {
    const c = (p.addressComponents ?? []).find((a: any) => a.types?.includes(t));
    return (short ? c?.shortText : c?.longText) ?? "";
  };
  const street = [part("street_number"), part("route")].filter(Boolean).join(" ");
  const city = part("locality") || part("sublocality") || part("postal_town");
  return {
    placeId: p.id,
    name: p.displayName?.text ?? "",
    category: p.primaryTypeDisplayName?.text,
    phone: p.nationalPhoneNumber,
    address: street || city ? { street, city, state: part("administrative_area_level_1", true), zip: part("postal_code") } : undefined,
    mapsUrl: p.googleMapsUri,
    website: p.websiteUri,
    rating: p.rating,
    ratingCount: p.userRatingCount,
    hours: p.regularOpeningHours?.weekdayDescriptions,
    status: p.businessStatus,
  };
}

/** One Text Search, up to `pages` pages of 20. Returns every listing Google gave. */
export async function searchPlaces(query: string, key: string, opts: { pages?: number; fetch?: FetchLike } = {}): Promise<PlaceListing[]> {
  const f = opts.fetch ?? fetch;
  const out: PlaceListing[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < (opts.pages ?? 3); i++) {
    const r = await f("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key, "x-goog-fieldmask": FIELDS },
      body: JSON.stringify({ textQuery: query, pageSize: 20, ...(pageToken ? { pageToken } : {}) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`Google Places answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j = await r.json();
    out.push(...(j.places ?? []).map(toListing).filter((p: PlaceListing) => p.placeId && p.name));
    pageToken = j.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

/** Of the listings, the open businesses with no website of their own, best first. */
export function noSiteLeads(listings: PlaceListing[]): NoSiteLead[] {
  return listings
    .filter((p) => !p.status || p.status === "OPERATIONAL")
    .filter((p) => !p.website || isSocialOnly(p.website))
    .map((p) => {
      const social = isSocialOnly(p.website);
      return { ...p, socialUrl: social ? p.website : undefined, website: undefined, score: scoreLead(p, social) };
    })
    .sort((a, b) => b.score - a.score);
}
