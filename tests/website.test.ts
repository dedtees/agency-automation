import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateConcepts } from "../src/services/concepts";
import { normalizeWebsite, setClientWebsite } from "../src/services/research";
import { db, resetDb } from "./helpers";

const home = readFileSync("case-studies/central-jersey-law/snapshot/home.html", "utf8");

beforeEach(async () => { await resetDb(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("current website on a new client", () => {
  it("normalizes what the owner types", () => {
    expect(normalizeWebsite("theirfirm.com")).toBe("https://theirfirm.com");
    expect(normalizeWebsite(" https://www.theirfirm.com/ ")).toBe("https://www.theirfirm.com");
    expect(normalizeWebsite("http://theirfirm.com/about")).toBe("http://theirfirm.com/about");
    expect(normalizeWebsite("")).toBeUndefined();
    expect(() => normalizeWebsite("not a site")).toThrow();
  });

  it("saves it, audits it, and the concepts lead with the offer found there", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      seen.push(url);
      return url === "https://example-firm.com/" ? new Response(home, { status: 200, headers: { "content-type": "text/html" } }) : new Response("", { status: 404 });
    });
    const c = await db.client.create({ data: { businessName: "Example Firm", industry: "law firm", city: "Somerville", stage: "NEW" } });
    const res = await setClientWebsite(db, c.id, "example-firm.com");
    expect(res).toMatchObject({ website: "https://example-firm.com", audited: true });
    expect(seen[0]).toBe("https://example-firm.com/");

    const after = await db.client.findUniqueOrThrow({ where: { id: c.id }, include: { audits: true } });
    expect(after.website).toBe("https://example-firm.com");
    expect(after.stage).toBe("NEW"); // saving a website never moves the pipeline
    expect((after.audits[0].report as any).voice).toMatchObject({ offerCta: "Get Free Consultation" });

    await db.client.update({ where: { id: c.id }, data: { stage: "CONCEPTS_QUEUED" } });
    await generateConcepts(db, c.id, "library");
    const hero = await db.section.findFirstOrThrow({ where: { concept: { clientId: c.id }, kind: "HERO" } });
    expect(hero.content).toMatchObject({ cta: "Get Free Consultation", headline: "New Jersey Business and Individual Services Attorneys" });
  });

  it("keeps the URL when the site can't be reached, and says so", async () => {
    vi.stubGlobal("fetch", async () => { throw new Error("ENOTFOUND"); });
    const c = await db.client.create({ data: { businessName: "Offline Co" } });
    const res = await setClientWebsite(db, c.id, "offline.example");
    expect(res).toMatchObject({ website: "https://offline.example", audited: false });
    expect((await db.client.findUniqueOrThrow({ where: { id: c.id } })).website).toBe("https://offline.example");
    expect(await db.pipelineEvent.count({ where: { clientId: c.id, type: "SITE_AUDIT_FAILED" } })).toBe(1);
  });
});
