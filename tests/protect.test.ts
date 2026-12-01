import { beforeEach, describe, expect, it } from "vitest";
import { GET as siteGET } from "../app/p/[token]/site/[conceptId]/[[...path]]/route";
import { verifyDownload } from "../src/services/downloads";
import { createPortalLink, extendPortalLinks, loadPortal, resolvePortal, revokePortalLinks } from "../src/services/portal";
import { protectHtml, watermarkCode, watermarkText } from "../src/services/protect";
import { db, resetDb } from "./helpers";

const profile = {
  legalName: "Bergen Plumbing Co", shortName: "Bergen Plumbing Co", industry: "Plumber", summary: "Leak repair and more.", phone: "(201) 555-0100",
  address: { street: "1 Main St", city: "Hackensack", state: "NJ", zip: "07601" }, about: ["A plumber in Hackensack."],
  serviceGroups: [{ audience: "", groups: [{ name: "Leak repair" }] }],
};

async function setup() {
  const c = await db.client.create({ data: { businessName: "Bergen Plumbing Co", profile } });
  const concept = await db.concept.create({ data: { clientId: c.id, name: "Civic", templateKey: "law-civic", status: "APPROVED" } });
  const link = await createPortalLink(db, c.id);
  return { c, concept, link };
}
const get = (token: string, conceptId: string, path: string[] = []) => siteGET(new Request("http://x"), { params: Promise.resolve({ token, conceptId, path }) });

beforeEach(resetDb);

describe("preview protection", () => {
  it("watermarks a page with the client's name and the link's code, and turns off copy, save and print", () => {
    const html = protectHtml("<html><head><title>x</title></head><body><h1>Hi</h1></body></html>", { business: "Bergen <Plumbing>", agency: "Studio", code: "AB12CD" });
    expect(html).toContain('<div id="preview-wm"');
    expect(html).toContain("PREVIEW · Bergen &lt;Plumbing&gt; · AB12CD");
    expect(html).toContain("contextmenu");
    expect(html).toMatch(/@media print\{body>\*\{display:none/);
    expect(html.indexOf("preview-guard")).toBeLessThan(html.indexOf("</head>"));
    expect(watermarkText({ business: "B", agency: "S", code: "X" })).toBe("Preview for B · S · X");
  });

  it("the client's site preview is watermarked for their link, never cached or framed, and counts views", async () => {
    const { concept, link } = await setup();
    const res = await get(link.token, concept.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
    const access = await resolvePortal(db, link.token);
    const html = await res.text();
    expect(html).toContain(`PREVIEW · Bergen Plumbing Co · ${watermarkCode(access.id)}`);
    expect(html).toContain("Leak repair");
    expect((await resolvePortal(db, link.token)).viewCount).toBe(1);
    // Fonts and other assets get the headers but no watermark.
    const font = await get(link.token, concept.id, ["assets", "fonts", "public-sans.woff2"]);
    expect(font.headers.get("cache-control")).toContain("no-store");
  });

  it("links expire, can be extended, and can all be turned off", async () => {
    const { c, concept, link } = await setup();
    await db.portalAccess.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await get(link.token, concept.id)).status).toBe(404);
    await expect(loadPortal(db, link.token)).rejects.toThrow(/expired/);
    const until = (await extendPortalLinks(db, c.id, 14))!;
    expect(+until - Date.now()).toBeGreaterThan(13.9 * 86_400_000);
    expect((await get(link.token, concept.id)).status).toBe(200);
    await revokePortalLinks(db, c.id);
    expect((await get(link.token, concept.id)).status).toBe(404);
  });

  it("the theme files can't be fetched without a signed link, which only fulfillment after payment creates", () => {
    expect(verifyDownload(new URLSearchParams({ f: "bergen-plumbing-co-civic.zip" }))).toBeNull();
    expect(verifyDownload(new URLSearchParams({ f: "bergen-plumbing-co-civic.zip", exp: String(Math.floor(Date.now() / 1000) + 600), sig: "guess" }))).toBeNull();
  });
});
