import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFromArchive } from "../src/research/archive";
import { crawlSite, robotsDisallows } from "../src/research/crawl";
import { lookupPlace } from "../src/research/places";
import { ClientProfileSchema } from "../src/research/profile";
import { researchClientSite, researchPendingClients } from "../src/services/research";
import { firm } from "./fixtures/firm";
import { db, resetDb } from "./helpers";

const CHALLENGE = "<html><head><title>Just a moment...</title></head><body><div id=cf-chl-widget>Verify you are human</div></body></html>";
const html = (body: string, status = 200, url?: string) => {
  const r = new Response(body, { status, headers: { "content-type": "text/html" } });
  if (url) Object.defineProperty(r, "url", { value: url });
  return r;
};

/** The live site answers with a bot check; the Internet Archive has copies (the newest one is a bot-check page it captured). */
function blockedSiteWithArchive(log: string[] = []) {
  return async (url: string, init?: RequestInit) => {
    log.push(url);
    const u = new URL(url);
    if (u.hostname === "riveracole.example") return html(CHALLENGE, 403);
    if (u.pathname.startsWith("/cdx/")) return new Response(JSON.stringify([["timestamp"], ["20250301000000"], ["20250901000000"], ["20251101000000"]]));
    const m = u.pathname.match(/^\/web\/(\d{14})id_\/(.+)$/);
    if (m) {
      const original = new URL(m[2]);
      if (m[1] === "20251101000000") return html(CHALLENGE, 200, url);
      const at = `https://web.archive.org/web/20250901123456id_/${original.href}`;
      if (original.pathname === "/") return html(firm.home, 200, at);
      if (original.pathname === "/attorneys/") return html(firm.attorneys, 200, at);
      if (original.pathname === "/about/") return html("<html><body><p>Old about page</p></body></html>", 200, `https://web.archive.org/web/20200101000000id_/${original.href}`);
      return html("not archived", 404);
    }
    if (u.hostname === "places.googleapis.com") {
      expect((init?.headers as any)["x-goog-api-key"]).toBe("test-key");
      return new Response(JSON.stringify({ places: [
        { id: "other", displayName: { text: "Rivera Law" }, websiteUri: "https://someone-else.example/", nationalPhoneNumber: "(212) 555-0000" },
        { id: "ChIJrivera", displayName: { text: "Rivera & Cole, LLC" }, websiteUri: "https://www.riveracole.example/", nationalPhoneNumber: "(609) 555-0142",
          regularOpeningHours: { weekdayDescriptions: ["Monday: 9:00 AM – 5:00 PM", "Saturday: Closed"] }, googleMapsUri: "https://maps.google.com/?cid=1" },
      ] }));
    }
    return html("", 404);
  };
}

beforeEach(async () => { await resetDb(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("reading a client's site politely", () => {
  it("names itself, honours robots.txt and skips closed pages", async () => {
    expect(robotsDisallows("User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /wp-admin/\nDisallow: /attorneys/\nAllow: /")).toEqual(["/wp-admin/", "/attorneys/"]);
    const seen: { url: string; ua: string }[] = [];
    const f = async (url: string, init?: RequestInit) => {
      seen.push({ url, ua: (init?.headers as any)["user-agent"] });
      const path = new URL(url).pathname;
      if (path === "/robots.txt") return new Response("User-agent: *\nDisallow: /attorneys/");
      return html(path === "/" ? firm.home : "<html><body><p>Page</p></body></html>");
    };
    const pages = await crawlSite("https://riveracole.example/", f, 0);
    expect(pages.map((p) => p.url)).not.toContain("https://riveracole.example/attorneys/");
    expect(seen.every((s) => /AgencySiteResearch/.test(s.ua))).toBe(true);
    await expect(crawlSite("https://riveracole.example/", async () => new Response("User-agent: *\nDisallow: /"), 0)).rejects.toThrow(/robots\.txt/);
  });
});

describe("when the live site blocks automated reading", () => {
  it("reads the newest Internet Archive copy that isn't a bot-check page", async () => {
    const copy = await readFromArchive("https://riveracole.example/", blockedSiteWithArchive() as any);
    expect(copy?.capturedAt).toBe("2025-09-01");
    expect(copy?.pages.map((p) => p.url)).toEqual(["https://riveracole.example/", "https://riveracole.example/attorneys/"]);
    expect(copy?.snapshots[0]).toBe("https://web.archive.org/web/20250901123456/https://riveracole.example/");
    expect(copy?.stale).toEqual([{ url: "https://riveracole.example/about/", archivedOn: "2020-01-01" }]);
  });

  it("falls back to the archive automatically, keeps images readable and records where each fact came from", async () => {
    const log: string[] = [];
    const c = await db.client.create({ data: { businessName: "Rivera & Cole", website: "https://riveracole.example/" } });
    const r = await researchClientSite(db, c.id, { fetch: blockedSiteWithArchive(log) as any });
    expect(r).toMatchObject({ status: "researched", from: "archive", archivedOn: "2025-09-01", sources: ["archive"] });
    // One polite request to the live site's robots.txt and home page, nothing that tries to get past the check.
    expect(log.filter((u) => u.includes("riveracole.example") && !u.includes("archive.org"))).toEqual(["https://riveracole.example/robots.txt", "https://riveracole.example/"]);
    const p = ClientProfileSchema.parse((await db.client.findUniqueOrThrow({ where: { id: c.id } })).profile);
    expect(p.source).toMatchObject({ kind: "archive" });
    expect(p.facts.phone).toMatchObject({ source: "archive", at: "2025-09-01" });
    expect(p.facts.team.url).toMatch(/^https:\/\/web\.archive\.org\/web\/20250901123456\//);
    expect(p.team.find((m) => m.name === "Maria Rivera")?.photo).toBe("https://web.archive.org/web/20250901123456im_/https://riveracole.example/wp-content/uploads/maria-rivera.jpg");
    expect(p.toConfirm[0]).toMatch(/Internet Archive's copy of their site from 2025-09-01/);
    const types = (await db.pipelineEvent.findMany({ where: { clientId: c.id }, orderBy: { createdAt: "asc" } })).map((e) => e.type);
    expect(types).toEqual(["RESEARCH_BLOCKED", "SITE_RESEARCHED"]);
  });

  it("asks for an upload only when the archive has nothing either", async () => {
    const c = await db.client.create({ data: { businessName: "McBA", website: "https://blocked.example/" } });
    const r = await researchClientSite(db, c.id, { fetch: async () => html(CHALLENGE, 403) });
    expect(r).toMatchObject({ status: "blocked" });
    expect((r as any).reason).toMatch(/Internet Archive has no readable copy/);
  });

  it("fills hours from their Google listing when a Places key is set, from the listing that links to their site", async () => {
    vi.stubEnv("GOOGLE_PLACES_API_KEY", "test-key");
    const place = await lookupPlace("Rivera & Cole", "https://riveracole.example/", "test-key", blockedSiteWithArchive() as any);
    expect(place).toMatchObject({ placeId: "ChIJrivera", phone: "(609) 555-0142" });
    const c = await db.client.create({ data: { businessName: "Rivera & Cole", website: "https://riveracole.example/" } });
    const r = await researchClientSite(db, c.id, { fetch: blockedSiteWithArchive() as any });
    expect(r).toMatchObject({ status: "researched", sources: ["archive", "google"] });
    const p = ClientProfileSchema.parse((await db.client.findUniqueOrThrow({ where: { id: c.id } })).profile);
    expect(p.hours).toEqual(["Monday: 9:00 AM – 5:00 PM", "Saturday: Closed"]);
    expect(p.facts.hours).toMatchObject({ source: "google", url: "https://maps.google.com/?cid=1" });
    expect(p.facts.phone.source).toBe("archive"); // their own site's number wins
    expect(p.googlePlaceId).toBe("ChIJrivera");
    expect(p.toConfirm).toContain("Opening hours taken from their Google listing");
  });

  it("re-reads clients that were never read on deploy, and leaves hand-written profiles alone", async () => {
    vi.stubGlobal("fetch", blockedSiteWithArchive());
    const pending = await db.client.create({ data: { businessName: "Rivera & Cole", website: "https://riveracole.example/" } });
    await db.client.create({ data: { businessName: "Hand-written", website: "https://riveracole.example/", profile: { ...ClientProfileSchema.parse({ legalName: "X", shortName: "X", industry: "law", summary: "s", phone: "1", address: {}, about: ["a"], serviceGroups: [{ audience: "a", groups: [] }] }) } as any } });
    await db.client.create({ data: { businessName: "No site" } });
    expect(await researchPendingClients(db)).toEqual([expect.objectContaining({ client: "Rivera & Cole", status: "researched", from: "archive" })]);
    expect(await researchPendingClients(db)).toEqual([]);
    expect(pending.id).toBeTruthy();
  });
});

describe("an association rather than a firm", () => {
  it("reads its offerings from the menu, its officers from the roster, and words the site for an association", async () => {
    const { assoc, assocPages } = await import("./fixtures/association");
    const { pickLinks } = await import("../src/research/crawl");
    const { extractProfile } = await import("../src/research/extract");
    const { buildSiteContent } = await import("../src/engine/content");
    const { ENGINE_STYLES } = await import("../src/engine");
    const { checkPage } = await import("../src/engine/check");
    expect(pickLinks("https://ecba.example/", assoc.home)).toEqual(expect.arrayContaining(["https://ecba.example/page/177", "https://ecba.example/page/BoardofTrustees", "https://ecba.example/page/BarMembership2"]));
    const { profile, missing } = extractProfile(assocPages());
    expect(profile.industry).toBe("bar association");
    expect(profile.serviceGroups![0].groups.map((g) => g.name)).toEqual(["Membership", "Calendar", "24/7 CLE", "Newsletter", "Find a Lawyer", "Bar Foundation"]);
    expect(profile.team).toEqual(expect.arrayContaining([{ name: "Jane Q. Doe", role: "President", photo: undefined }, { name: "Alicia Gomez", role: "Treasurer", photo: undefined }]));
    expect(profile.phone).toBe("(732) 555-0199");
    expect(profile.address).toMatchObject({ street: "87 Main Street, Suite 2", city: "Springfield", state: "NJ" });
    expect(missing).not.toContain("services");
    const c = buildSiteContent(ClientProfileSchema.parse(profile));
    expect(c.law).toBe(false);
    expect(c.words).toMatchObject({ services: "What we offer", team: "Leadership" });
    for (const render of Object.values(ENGINE_STYLES)) {
      const html = render(c);
      expect(checkPage(html)).toEqual([]);
      expect(html).not.toMatch(/attorney advertising|prior results|our attorneys/i);
    }
  });
});

describe("people pages one level down", () => {
  it("follows About › Executive Committee, and doesn't take a menu item for a person", async () => {
    const { secondHop } = await import("../src/research/crawl");
    const { extractProfile } = await import("../src/research/extract");
    const about = `<html><body><ul><li><a href="/page/177">Executive Committee</a></li><li><a href="/page/29">Photo Gallery</a></li><li><a href="/page/BoardofTrustees">Board of Trustees</a></li></ul></body></html>`;
    expect(secondHop("https://ecba.example/", [{ url: "https://ecba.example/", html: "" }, { url: "https://ecba.example/page/About", html: about }]))
      .toEqual(["https://ecba.example/page/177", "https://ecba.example/page/BoardofTrustees"]);
    const card = `<html><body><div><img src="/dues.jpg" alt=""><p>Membership Dues Renewal</p></div></body></html>`;
    expect(extractProfile([{ url: "https://ecba.example/", html: card }]).profile.team).toEqual([]);
  });
});

describe("contact details that belong to the client", () => {
  it("uses the email on their own domain or home page, never a member's personal one", async () => {
    const { extractProfile } = await import("../src/research/extract");
    const home = `<html><body><p>Welcome</p></body></html>`;
    const officers = `<html><head><title>Executive Committee</title></head><body><a href="mailto:jane@doe-law.example">Email Jane</a><a href="mailto:office@ecba.example">Office</a></body></html>`;
    expect(extractProfile([{ url: "https://ecba.example/", html: home }, { url: "https://ecba.example/page/177", html: officers }]).profile.email).toBe("office@ecba.example");
    expect(extractProfile([{ url: "https://ecba.example/", html: home }, { url: "https://ecba.example/page/177", html: officers.replace(/<a href="mailto:office[^]*?<\/a>/, "") }]).profile.email).toBeUndefined();
  });
});
