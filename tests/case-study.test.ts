import { beforeEach, describe, expect, it, vi } from "vitest";
import { findPreview, findSiteDir } from "../src/research/previews";
import { caseStudyDir, runCaseStudy } from "../src/services/caseStudy";
import { db, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  vi.stubEnv("CONCEPT_PROVIDER", "library"); // case studies must ignore this and use "researched"
  vi.stubEnv("TEMPLATE_PROVIDER", "fake"); // what a hosted deploy uses
});

describe("bundled case study", () => {
  it("loads Central Jersey Law up to the approval gate, then gives a portal link once approved", async () => {
    const first = await runCaseStudy(db, caseStudyDir("central-jersey-law"), { actor: "owner" });
    expect(first.stage).toBe("CONCEPTS_IN_REVIEW");
    expect(first.concepts.map((c) => c.name)).toEqual(["Civic", "Gallery", "Main Street"]);
    expect(first.invite).toBeNull();
    expect((first.audit.report as any).summary.critical).toBe(1);

    const again = await runCaseStudy(db, caseStudyDir("central-jersey-law"), { approve: true });
    expect(again.client.id).toBe(first.client.id); // merged, not duplicated
    expect(again.invite?.status).toBe("PENDING_APPROVAL");
    expect(again.portalUrl).toMatch(/\/p\/[\w-]+$/);
  });

  it("reloading before the invite is sent replaces the approved concepts and withdraws the drafted invite", async () => {
    const approved = await runCaseStudy(db, caseStudyDir("central-jersey-law"), { approve: true });
    expect(approved.stage).toBe("READY_TO_INVITE");
    const reloaded = await runCaseStudy(db, caseStudyDir("central-jersey-law"));
    expect(reloaded.stage).toBe("CONCEPTS_IN_REVIEW");
    expect(reloaded.concepts.every((c) => c.status === "DRAFT")).toBe(true);
    expect(await db.concept.count({ where: { clientId: reloaded.client.id, status: "APPROVED" } })).toBe(0);
    expect(await db.outboundMessage.count({ where: { clientId: reloaded.client.id, status: "PENDING_APPROVAL" } })).toBe(0);
  });

  it("ships a full homepage and screenshots for each house style", () => {
    for (const slug of ["savo-schalk-civic", "savo-schalk-gallery", "savo-schalk-main-street"]) {
      expect(findSiteDir(slug)).toMatch(new RegExp(`previews/sites/${slug}$`));
      for (const view of ["desktop", "desktop-fold", "mobile"] as const) expect(findPreview(slug, view)).toBeDefined();
    }
  });

  it("rejects unknown case studies", () => {
    expect(() => caseStudyDir("../etc")).toThrow();
  });

  it("finds committed theme screenshots and refuses odd slugs", () => {
    expect(findPreview("savo-schalk-modern-counsel", "desktop-fold")).toMatch(/previews\/savo-schalk-modern-counsel-desktop-fold\.jpg$/);
    expect(findPreview("../etc/passwd", "desktop")).toBeUndefined();
  });
});
