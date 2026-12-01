import { beforeEach, describe, expect, it } from "vitest";
import { POST as reviewPOST } from "../app/p/[token]/review/route";
import { GET as siteGET } from "../app/p/[token]/site/[conceptId]/[[...path]]/route";
import { renderEngineSite } from "../src/engine";
import { generateConcepts } from "../src/services/concepts";
import { changeRequests, createPortalLink, feedbackSummary, submitFeedback } from "../src/services/portal";
import { db, resetDb } from "./helpers";

const profile = {
  legalName: "Bergen Plumbing Co", shortName: "Bergen Plumbing Co", industry: "Plumber", summary: "Leak repair and more.", phone: "(201) 555-0100",
  address: { street: "1 Main St", city: "Hackensack", state: "NJ", zip: "07601" }, about: ["A plumber in Hackensack."],
  serviceGroups: [{ audience: "", groups: [{ name: "Leak repair" }, { name: "Drain cleaning" }] }],
  testimonials: [{ quote: "Fixed it fast.", author: "Pat" }],
};

async function setup() {
  const c = await db.client.create({ data: { businessName: "Bergen Plumbing Co", profile, stage: "CONCEPTS_QUEUED" } });
  await generateConcepts(db, c.id);
  await db.concept.updateMany({ where: { clientId: c.id }, data: { status: "APPROVED" } });
  await db.client.update({ where: { id: c.id }, data: { stage: "INVITED" } });
  const concept = await db.concept.findFirstOrThrow({ where: { clientId: c.id, name: "Civic" }, include: { sections: { orderBy: { position: "asc" } }, client: true } });
  const { token } = await createPortalLink(db, c.id);
  return { c, concept, token };
}
const post = (token: string, body: unknown) => reviewPOST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ token }) });

beforeEach(resetDb);

describe("section review", () => {
  it("every section the client reviews is marked on the engine's page", async () => {
    const { concept } = await setup();
    const html = renderEngineSite(concept)!;
    for (const s of concept.sections) expect(html, s.kind).toContain(`data-review="${s.kind}"`);
  });

  it("ticks save as Looks good / Needs changes with a note, and add up per concept", async () => {
    const { c, concept, token } = await setup();
    const [hero, services] = concept.sections;
    await submitFeedback(db, token, { conceptId: concept.id, sectionId: hero.id, verdict: "APPROVED" });
    await submitFeedback(db, token, { conceptId: concept.id, sectionId: services.id, verdict: "CHANGES", comment: "  Add water heaters  " });
    const civic = (await feedbackSummary(db, c.id)).find((x) => x.concept === "Civic")!;
    expect(civic).toMatchObject({ approved: 1, changes: 1, total: concept.sections.length });
    expect(civic.sections[1]).toMatchObject({ verdict: "CHANGES", comment: "Add water heaters" });
    expect(await changeRequests(db, c.id)).toEqual([{ concept: "Civic", conceptId: concept.id, section: "Services", comment: "Add water heaters" }]);
    expect((await db.client.findUniqueOrThrow({ where: { id: c.id } })).stage).toBe("REVIEWING");
  });

  it("the preview website carries review bars that save to the same place, until they've paid", async () => {
    const { c, concept, token } = await setup();
    const page = await (await siteGET(new Request("http://x"), { params: Promise.resolve({ token, conceptId: concept.id, path: [] }) })).text();
    expect(page).toContain("window.__review=");
    expect(page).toContain(`"endpoint":"/p/${token}/review"`);
    expect(page).toContain('"SERVICES":{"title":"Services","verdict":null');

    const ok = await post(token, { conceptId: concept.id, kind: "TESTIMONIALS", verdict: "CHANGES", comment: "Use a newer review" });
    expect(ok.status).toBe(200);
    expect((await changeRequests(db, c.id))[0]).toMatchObject({ section: "Reviews", comment: "Use a newer review" });
    expect((await post(token, { conceptId: concept.id, kind: "TESTIMONIALS", verdict: "APPROVED" })).status).toBe(200);
    expect(await changeRequests(db, c.id)).toEqual([]);

    expect((await post("bad-token", { conceptId: concept.id, kind: "HERO", verdict: "APPROVED" })).status).toBe(403);
    expect((await post(token, { conceptId: "someone-elses", kind: "HERO", verdict: "APPROVED" })).status).toBe(404);
    expect((await post(token, { conceptId: concept.id, kind: "NOPE" })).status).toBe(400);

    await db.order.create({ data: { clientId: c.id, conceptId: concept.id, offer: "TEMPLATE_DOWNLOAD", oneTimeCents: 1, paymentProvider: "fake", status: "PAID" } });
    const after = await (await siteGET(new Request("http://x"), { params: Promise.resolve({ token, conceptId: concept.id, path: [] }) })).text();
    expect(after).not.toContain("window.__review=");
  });

  it("ticks on hand-built pages save by page and section, come back on reload, and reach Eric and the custom build", async () => {
    const { c, concept, token } = await setup();
    expect((await post(token, { conceptId: concept.id, target: "about#our-story", label: "About · Our story", verdict: "CHANGES", comment: "Add the 1998 founding" })).status).toBe(200);
    expect((await post(token, { conceptId: concept.id, target: "home#why-us", label: "Home · Why us", verdict: "APPROVED" })).status).toBe(200);
    expect((await post(token, { conceptId: concept.id, target: "bad target" })).status).toBe(400);

    const civic = (await feedbackSummary(db, c.id)).find((x) => x.concept === "Civic")!;
    expect(civic.overall).toBeNull();
    expect(civic.site).toEqual([
      { section: "About · Our story", verdict: "CHANGES", comment: "Add the 1998 founding" },
      { section: "Home · Why us", verdict: "APPROVED", comment: null },
    ]);
    expect(await changeRequests(db, c.id)).toEqual([{ concept: "Civic", conceptId: concept.id, section: "About · Our story", comment: "Add the 1998 founding" }]);

    const page = await (await siteGET(new Request("http://x"), { params: Promise.resolve({ token, conceptId: concept.id, path: [] }) })).text();
    expect(page).toContain('"about#our-story":{"verdict":"CHANGES","comment":"Add the 1998 founding"}');
    expect(page).toContain(`"base":"/p/${token}/site/${concept.id}/"`);
    expect(page).toContain("rv-switch"); // the on/off switch for a clean preview
  });
});
