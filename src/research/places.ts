// Third source: the firm's Google Business Profile, through Google's official
// Places API (New). Used only to fill the plain facts their site didn't give
// us (phone, address, opening hours), and only when GOOGLE_PLACES_API_KEY is
// set. Google's terms don't allow keeping Places content long term or reusing
// its reviews and photos on another site, so we take no reviews or photos,
// and every fact taken is flagged for the client to confirm before launch.
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface PlaceFacts {
  placeId: string;
  name: string;
  phone?: string;
  address?: { street: string; city: string; state: string; zip: string };
  hours?: string[];
  mapsUrl?: string;
}

const host = (u?: string) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };
const FIELDS = ["id", "displayName", "nationalPhoneNumber", "websiteUri", "addressComponents", "regularOpeningHours.weekdayDescriptions", "googleMapsUri"]
  .map((f) => `places.${f}`).join(",");

/** Finds the business whose Google listing points at their website. Undefined when none matches. */
export async function lookupPlace(name: string, website: string, key: string, f: FetchLike = fetch): Promise<PlaceFacts | undefined> {
  const r = await f("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key, "x-goog-fieldmask": FIELDS },
    body: JSON.stringify({ textQuery: `${name} ${host(website)}`, pageSize: 5 }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Google Places answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const places: any[] = (await r.json()).places ?? [];
  // Only a listing that links to their own site counts; a name match alone could be another firm.
  const p = places.find((x) => host(x.websiteUri) && host(x.websiteUri) === host(website));
  if (!p) return undefined;
  const part = (t: string, short = false) => {
    const c = (p.addressComponents ?? []).find((a: any) => a.types?.includes(t));
    return (short ? c?.shortText : c?.longText) ?? "";
  };
  const street = [part("street_number"), part("route")].filter(Boolean).join(" ");
  return {
    placeId: p.id,
    name: p.displayName?.text ?? name,
    phone: p.nationalPhoneNumber,
    address: street ? { street, city: part("locality") || part("sublocality"), state: part("administrative_area_level_1", true), zip: part("postal_code") } : undefined,
    hours: p.regularOpeningHours?.weekdayDescriptions,
    mapsUrl: p.googleMapsUri,
  };
}
