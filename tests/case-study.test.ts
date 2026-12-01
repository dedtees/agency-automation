import { beforeEach, describe, expect, it, vi } from "vitest";
import { findPreview, findSiteDir } from "../src/research/previews";
import { caseStudyDir, refreshCaseStudy, runCaseStudy } from "../src/services/caseStudy";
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

  it("on deploy, replaces a loaded case study's outdated concepts even after the invite went out, and keeps it approved", async () => {
    expect((await refreshCaseStudy(db, "central-jersey-law")).status).toBe("not-loaded");
    const r = await runCaseStudy(db, caseStudyDir("central-jersey-law"), { approve: true });
    expect((await refreshCaseStudy(db, "central-jersey-law")).status).toBe("current");

    // What production had: the earlier two directions, approved, invite sent.
    const old = await db.concept.findMany({ where: { clientId: r.client.id, status: "APPROVED" }, orderBy: { createdAt: "asc" } });
    await db.concept.update({ where: { id: old[0].id }, data: { name: "Heritage" } });
    await db.concept.update({ where: { id: old[1].id }, data: { name: "Modern Counsel" } });
    await db.concept.update({ where: { id: old[2].id }, data: { status: "ARCHIVED" } });
    await db.client.update({ where: { id: r.client.id }, data: { stage: "INVITED" } });

    const res = await refreshCaseStudy(db, "central-jersey-law");
    expect(res.status).toBe("refreshed");
    const now = await db.concept.findMany({ where: { clientId: r.client.id, status: { in: ["DRAFT", "APPROVED"] } }, orderBy: { createdAt: "asc" } });
    expect(now.map((c) => [c.name, c.status])).toEqual([["Civic", "APPROVED"], ["Gallery", "APPROVED"], ["Main Street", "APPROVED"]]);
    expect((await db.client.findUniqueOrThrow({ where: { id: r.client.id } })).stage).toBe("READY_TO_INVITE");
    expect((await refreshCaseStudy(db, "central-jersey-law")).status).toBe("current");
  });

  it("leaves a paid case study alone", async () => {
    const r = await runCaseStudy(db, caseStudyDir("central-jersey-law"), { approve: true });
    await db.concept.updateMany({ where: { clientId: r.client.id }, data: { name: "Heritage" } });
    await db.client.update({ where: { id: r.client.id }, data: { stage: "PAID" } });
    expect((await refreshCaseStudy(db, "central-jersey-law")).status).toBe("locked");
  });

  it("rejects unknown case studies", () => {
    expect(() => caseStudyDir("../etc")).toThrow();
  });

  it("finds committed theme screenshots and refuses odd slugs", () => {
    expect(findPreview("savo-schalk-modern-counsel", "desktop-fold")).toMatch(/previews\/savo-schalk-modern-counsel-desktop-fold\.jpg$/);
    expect(findPreview("../etc/passwd", "desktop")).toBeUndefined();
  });
});
