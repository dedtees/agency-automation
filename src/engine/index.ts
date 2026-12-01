// The design engine: hand-designed house styles filled from any client's
// profile. A concept whose templateKey is one of these renders on request, so a
// new client gets a full designed home page without anyone hand-building it.
// Hand-built sites in previews/sites/ still win when they exist.
import { join, resolve } from "node:path";
import { parseProfile } from "../research/profile";
import { buildSiteContent, type SiteContent } from "./content";
import { renderCivic } from "./styles/civic";
import { renderGallery } from "./styles/gallery";
import { renderMainStreet } from "./styles/mainStreet";

export const ENGINE_STYLES: Record<string, (c: SiteContent) => string> = {
  "law-civic": renderCivic,
  "law-gallery": renderGallery,
  "law-main-street": renderMainStreet,
};

export const engineAssetsDir = () => resolve(process.cwd(), "engine-assets");
export const hasEngineStyle = (templateKey: string) => templateKey in ENGINE_STYLES;

/** The concept's home page, or undefined when the engine can't render it (no style, no usable profile). */
export function renderEngineSite(concept: { templateKey: string; client: { profile: unknown } }) {
  const render = ENGINE_STYLES[concept.templateKey];
  const profile = parseProfile(concept.client.profile);
  if (!render || !profile) return undefined;
  return render(buildSiteContent(profile));
}

export const engineFontPath = (name: string) => join(engineAssetsDir(), "fonts", name);
