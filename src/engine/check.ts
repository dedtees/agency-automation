// Mechanical checks on an engine-rendered page, from the Web Interface
// Guidelines and the craft floor the engine is held to. They catch what a
// template can get wrong with real content: leftover placeholders, missing alt
// text, broken heading order, empty sections. A failing page is flagged to the
// owner instead of being shown to the client.
import { parse } from "node-html-parser";

export interface Issue { rule: string; detail: string }

export function checkPage(html: string): Issue[] {
  const root = parse(html);
  const issues: Issue[] = [];
  const add = (rule: string, detail: string) => issues.push({ rule, detail });
  const body = root.querySelector("body")?.textContent ?? "";

  if (!/<meta name="viewport" content="width=device-width, initial-scale=1">/.test(html)) add("viewport", "missing or zoom-blocking viewport meta");
  if (/user-scalable=no|maximum-scale=1/.test(html)) add("viewport", "blocks zoom");
  if (!root.querySelector("title")?.textContent.trim()) add("title", "empty <title>");
  if (!root.querySelector('a.skip[href="#main"]') || !root.querySelector("main#main")) add("skip-link", "no skip link to main content");
  if (!/:focus-visible\{outline/.test(html)) add("focus", "no visible keyboard focus style");
  if (!/prefers-reduced-motion/.test(html)) add("motion", "reduced motion not respected");
  if (/transition:\s*all/.test(html)) add("motion", "transition: all");

  const h1s = root.querySelectorAll("h1");
  if (h1s.length !== 1) add("headings", `${h1s.length} h1 elements`);
  let prev = 1;
  for (const h of root.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
    const lvl = Number(h.tagName[1]);
    if (!h.textContent.trim()) add("headings", `empty <${h.tagName.toLowerCase()}>`);
    if (lvl > prev + 1) add("headings", `<${h.tagName.toLowerCase()}> "${h.textContent.trim().slice(0, 40)}" skips a level`);
    prev = lvl;
  }
  for (const img of root.querySelectorAll("img")) {
    if (img.getAttribute("alt") === undefined) add("images", `img without alt: ${img.getAttribute("src")?.slice(0, 60)}`);
    if (!img.getAttribute("src")) add("images", "img without src");
  }
  for (const a of root.querySelectorAll("a")) {
    if (!a.getAttribute("href")) add("links", `link without href: "${a.textContent.trim().slice(0, 40)}"`);
    if (!a.textContent.trim() && !a.getAttribute("aria-label") && !a.querySelector("img[alt]")) add("links", `link without a name: ${a.getAttribute("href")}`);
  }
  if (/lorem ipsum|\[replace|\[customer|service one/i.test(body) || /\b(undefined|null|NaN)\b|\[object Object\]/.test(body)) add("placeholder", "placeholder or broken value in the copy");
  if (/\.\.\.(?!\.)/.test(body)) add("typography", 'three dots instead of "…"');
  for (const s of root.querySelectorAll("section")) {
    if (!s.textContent.trim() && !s.querySelector("[style*=background-image]")) add("empty", `empty section ${s.getAttribute("id") ?? ""}`);
  }
  return issues;
}
