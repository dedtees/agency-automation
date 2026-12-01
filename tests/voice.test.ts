import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { researchedGenerator } from "../src/integrations/concepts/researched";
import { deShout, extractSiteVoice } from "../src/research/voice";

describe("client's own wording", () => {
  it("finds the lead offer and headline on the current homepage, verbatim", () => {
    const html = readFileSync("case-studies/central-jersey-law/snapshot/home.html", "utf8");
    expect(extractSiteVoice(html)).toEqual({ offerCta: "Get Free Consultation", offer: "Free consultation", headline: "New Jersey Business and Individual Services Attorneys" });
  });

  it("recognises other common offers and prefers the most repeated wording", () => {
    const html = `<h1>Plumbing you can count on</h1><a href="/q">Request a Quote</a><a>Get a FREE estimate</a><a>Get a FREE estimate</a>`;
    expect(extractSiteVoice(html)).toMatchObject({ offerCta: "Get a FREE estimate", offer: "Free estimate", headline: "Plumbing you can count on" });
    expect(extractSiteVoice("<h1>Hello</h1><a>About</a>").offer).toBeUndefined();
  });

  it("only de-shouts headings set in capitals", () => {
    expect(deShout("NEW JERSEY BUSINESS AND INDIVIDUAL SERVICES ATTORNEYS")).toBe("New Jersey Business and Individual Services Attorneys");
    expect(deShout("Serious Results in Serious Cases")).toBe("Serious Results in Serious Cases");
  });

  it("house-style concepts lead with the client's offer and use their headings", async () => {
    const profile = JSON.parse(readFileSync("case-studies/central-jersey-law/profile.json", "utf8"));
    const drafts = await researchedGenerator.generate({ businessName: "Savo Schalk", profile }, 3);
    for (const d of drafts) {
      const [hero] = d.sections as any[];
      expect(hero.kind).toBe("HERO");
      expect(hero.content.primaryCta.label).toBe("Get Free Consultation");
      expect(JSON.stringify(hero.content)).toMatch(/[Gg]et a free consultation/);
      expect(hero.content.subhead).toContain("We regard the representation of our clients as an honor");
      expect(d.sections.find((s) => s.kind === "CONTACT")!.content.heading).toBe("Contact us today! We are here for you.");
      expect(d.sections.map((s: any) => s.content.heading).filter(Boolean)).toEqual(expect.arrayContaining(["Practice areas", "Results", "Our attorneys", "Testimonials"]));
    }
    expect((drafts[2].sections[0].content as any).headline).toBe("Get a free consultation.");
  });
});
