import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSiteContent, contrastOnWhite, readableOnWhite } from "../src/engine/content";
import { checkPage } from "../src/engine/check";
import { ENGINE_STYLES, renderEngineSite } from "../src/engine";
import { isChallenge, pickLinks } from "../src/research/crawl";
import { extractProfile, looksLikeName } from "../src/research/extract";
import { ClientProfileSchema } from "../src/research/profile";
import { researchClientSite } from "../src/services/research";
import { serveConceptSite } from "../src/services/siteExport";
import { db, resetDb } from "./helpers";

const cjHome = readFileSync("case-studies/central-jersey-law/snapshot/home.html", "utf8");
const cjProfile = () => ClientProfileSchema.parse(JSON.parse(readFileSync("case-studies/central-jersey-law/profile.json", "utf8")));

// A small firm site, the way most of them are built.
const firm = {
  home: `<!doctype html><html><head><title>Rivera &amp; Cole, LLC | Trenton Injury Lawyers</title>
    <meta name="description" content="Rivera & Cole represents injured people across Mercer County.">
    <meta name="theme-color" content="#7A1F2B">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"LegalService","name":"Rivera & Cole, LLC","telephone":"+1-609-555-0142","email":"office@riveracole.example","address":{"@type":"PostalAddress","streetAddress":"12 West State Street, Suite 4","addressLocality":"Trenton","addressRegion":"NJ","postalCode":"08608"}}</script>
    </head><body><header><a class="logo" href="/"><img src="/img/logo.png" alt="Rivera & Cole logo"></a>
    <nav><ul><li><a href="/about/">About</a></li><li><a href="/practice-areas/">Practice Areas</a><ul>
      <li><a href="/practice-areas/car-accidents/">Car Accidents</a></li><li><a href="/practice-areas/slip-and-fall/">Slip and Fall</a></li>
      <li><a href="/practice-areas/workers-compensation/">Workers' Compensation</a></li><li><a href="/practice-areas/wrongful-death/">Wrongful Death</a></li></ul></li>
      <li><a href="/attorneys/">Attorneys</a></li><li><a href="/contact/">Contact</a></li></ul></nav>
      <a class="btn" href="/contact/">Free Case Evaluation</a></header>
    <main><h1>INJURED? WE FIGHT FOR YOU.</h1>
    <p>For over twenty years Rivera &amp; Cole has stood up to insurance companies for injured workers and families in Mercer County, and we never charge a fee unless we win.</p>
    <img src="/wp-content/uploads/office-front.jpg" alt="Our office on West State Street" width="1600" height="900">
    <a href="/contact/">Free Case Evaluation</a><a href="tel:6095550142">(609) 555-0142</a>
    <blockquote>Ms. Rivera got me back on my feet after my accident and kept me informed every step of the way.<cite>— Dana P.</cite></blockquote>
    <p>Se habla español</p></main>
    <footer><p>Attorney advertising. Prior results do not guarantee a similar outcome.</p></footer></body></html>`,
  attorneys: `<html><body><main><h1>Our Attorneys</h1>
    <div class="member"><img src="/wp-content/uploads/maria-rivera.jpg" alt="Maria Rivera"><h3>Maria Rivera</h3><p>Founding Partner</p></div>
    <div class="member"><img src="/wp-content/uploads/tom-cole.jpg" alt=""><h3>Thomas J. Cole</h3><p>Partner</p></div>
    <div class="member"><img src="/wp-content/uploads/badge-superlawyers.png" alt="Super Lawyers"><h3>Super Lawyers 2025</h3></div>
    </main></body></html>`,
};
const firmPages = () => [
  { url: "https://riveracole.example/", html: firm.home },
  { url: "https://riveracole.example/attorneys/", html: firm.attorneys },
];

beforeEach(async () => { await resetDb(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("research from a client's site", () => {
  it("reads contact details, services, team with headshots, reviews, photos and brand color", () => {
    const { profile, missing } = extractProfile(firmPages());
    expect(profile).toMatchObject({
      legalName: "Rivera & Cole, LLC", shortName: "Rivera & Cole", industry: "law firm",
      phone: "(609) 555-0142", email: "office@riveracole.example",
      address: { street: "12 West State Street, Suite 4", city: "Trenton", state: "NJ", zip: "08608" },
      languages: ["English", "Spanish"],
      brand: { color: "#7A1F2B", logo: "https://riveracole.example/img/logo.png" },
      voice: { offer: "Free case evaluation" },
    });
    expect(profile.serviceGroups![0].groups.map((g) => g.name)).toEqual(["Car Accidents", "Slip and Fall", "Workers' Compensation", "Wrongful Death"]);
    expect(profile.team).toEqual([
      { name: "Maria Rivera", role: "Founding Partner", photo: "https://riveracole.example/wp-content/uploads/maria-rivera.jpg" },
      { name: "Thomas J. Cole", role: "Partner", photo: "https://riveracole.example/wp-content/uploads/tom-cole.jpg" },
    ]);
    expect(profile.testimonials).toEqual([{ quote: expect.stringMatching(/^Ms\. Rivera got me back on my feet/), author: "Dana P." }]);
    expect(profile.photos).toEqual([{ src: "https://riveracole.example/wp-content/uploads/office-front.jpg", alt: "Our office on West State Street", width: 1600, height: 900 }]);
    expect(missing).toEqual([]);
  });

  it("gets the core facts from Central Jersey's real saved home page", () => {
    const { profile } = extractProfile([{ url: "https://centraljerseylaw.com/", html: cjHome }]);
    expect(profile.shortName).toBe("Savo Schalk");
    expect(profile.phone).toBe("(908) 526-0707");
    expect(profile.team!.length).toBeGreaterThanOrEqual(14);
    expect(profile.team!.map((m) => m.name)).toContain("Charles Z. Schalk");
    expect(profile.team!.map((m) => m.name)).not.toContain("We Fight For Justice");
    expect(profile.serviceGroups![0].groups.length).toBeGreaterThanOrEqual(10);
    expect(profile.voice).toMatchObject({ offerCta: "Get Free Consultation" });
  });

  it("tells people apart from slogans", () => {
    for (const n of ["Charles Z. Schalk", "John F. Bracaglia, Jr.", "Kelly M. Carey", "Maria de la Cruz"]) expect(looksLikeName(n)).toBe(true);
    for (const n of ["We Fight For Justice", "Free Consultation", "Our Attorneys", "Practice Areas", "New Jersey Courts"]) expect(looksLikeName(n)).toBe(false);
  });

  it("recognizes a bot check and picks the pages worth reading", () => {
    expect(isChallenge(403, "<title>Just a moment...</title>")).toBe(true);
    expect(isChallenge(200, "<html><title>Rivera & Cole</title></html>")).toBe(false);
    expect(pickLinks("https://riveracole.example/", firm.home)).toEqual([
      "https://riveracole.example/about/", "https://riveracole.example/practice-areas/", "https://riveracole.example/attorneys/",
      "https://riveracole.example/contact/", "https://riveracole.example/practice-areas/car-accidents/",
    ]);
  });

  it("crawls, saves the profile, keeps a hand-written one, and reports a blocked site", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      const path = new URL(url).pathname;
      const html = path === "/" ? firm.home : path === "/attorneys/" ? firm.attorneys : "<html><body><p>…</p></body></html>";
      return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
    });
    const c = await db.client.create({ data: { businessName: "Rivera & Cole", website: "https://riveracole.example/" } });
    expect(await researchClientSite(db, c.id)).toMatchObject({ status: "researched", missing: [] });
    const saved = ClientProfileSchema.parse((await db.client.findUniqueOrThrow({ where: { id: c.id } })).profile);
    expect(saved.source).toMatchObject({ kind: "crawl", url: "https://riveracole.example/" });
    expect(saved.team).toHaveLength(2);

    const manual = await db.client.create({ data: { businessName: "Savo Schalk", website: "https://centraljerseylaw.com/", profile: cjProfile() as any } });
    expect(await researchClientSite(db, manual.id)).toMatchObject({ status: "kept" });

    vi.stubGlobal("fetch", async () => new Response("<html><title>Just a moment...</title><div id=cf-chl-widget></div></html>", { status: 403 }));
    const blocked = await db.client.create({ data: { businessName: "McBA", website: "https://blocked.example/" } });
    expect(await researchClientSite(db, blocked.id)).toMatchObject({ status: "blocked" });
    expect(await db.pipelineEvent.count({ where: { clientId: blocked.id, type: "RESEARCH_BLOCKED" } })).toBe(1);

    // ...and reads the pages the owner saved from their browser instead.
    expect(await researchClientSite(db, blocked.id, { pages: firmPages() })).toMatchObject({ status: "researched" });
  });
});

describe("house styles filled by the engine", () => {
  const rich = () => buildSiteContent(cjProfile());
  const thin = () => buildSiteContent(ClientProfileSchema.parse(extractProfile([{ url: "https://centraljerseylaw.com/", html: cjHome }]).profile));
  const small = () => buildSiteContent(ClientProfileSchema.parse(extractProfile(firmPages()).profile));

  for (const [key, render] of Object.entries(ENGINE_STYLES)) {
    it(`${key} passes the page checks with rich, thin and small-firm content`, () => {
      for (const c of [rich(), thin(), small()]) expect(checkPage(render(c))).toEqual([]);
    });
  }

  it("uses only the client's own words and never invents an offer", () => {
    const c = small();
    expect(c.offer).toMatchObject({ has: true, label: "Free case evaluation", cta: "Free Case Evaluation" });
    const html = ENGINE_STYLES["law-civic"](c);
    expect(html).toContain("Free Case Evaluation");
    expect(html).not.toMatch(/free consultation/i);
    expect(html).toContain("Maria Rivera");
    expect(html).toContain("https://riveracole.example/wp-content/uploads/maria-rivera.jpg");

    const none = buildSiteContent({ ...ClientProfileSchema.parse(extractProfile(firmPages()).profile), voice: {} });
    expect(none.offer).toMatchObject({ has: false, cta: "Contact us" });
    for (const render of Object.values(ENGINE_STYLES)) expect(render(none)).not.toMatch(/free (consultation|case evaluation)/i);
  });

  it("keeps their brand color but darkens it until white text on it is readable", () => {
    expect(contrastOnWhite(readableOnWhite("#F5A623"))).toBeGreaterThanOrEqual(4.5);
    expect(readableOnWhite("#0F4C8A")).toBe("#0F4C8A");
    expect(small().brand).toBe("#7A1F2B");
  });

  it("serves an engine site with its fonts, and leaves hand-built sites alone", async () => {
    const client = { businessName: "Rivera & Cole", profile: ClientProfileSchema.parse(extractProfile(firmPages()).profile) };
    const page = await serveConceptSite({ name: "Civic", templateKey: "law-civic", client }, [], "/admin/site/x/");
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('<base href="/admin/site/x/">');
    expect(html).toContain("Rivera &amp; Cole");
    const font = await serveConceptSite({ name: "Civic", templateKey: "law-civic", client }, ["assets", "fonts", "public-sans.woff2"], "/admin/site/x/");
    expect(font.headers.get("content-type")).toBe("font/woff2");
    expect((await serveConceptSite({ name: "Civic", templateKey: "law-civic", client }, ["about"], "/x/")).status).toBe(404);
    expect((await serveConceptSite({ name: "Civic", templateKey: "law-civic", client }, ["assets", "..", "package.json"], "/x/")).status).toBe(404);
    expect(renderEngineSite({ templateKey: "starter-clean", client })).toBeUndefined();

    const cj = await serveConceptSite({ name: "Civic", templateKey: "law-civic", client: { businessName: "Savo Schalk Corsini Warner Gillespie O'Grodnick & Fisher", profile: cjProfile() } }, [], "/x/");
    expect(await cj.text()).toContain("people/charles-z-schalk.webp"); // the hand-built export still wins
  });
});
