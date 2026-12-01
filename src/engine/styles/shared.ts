// Pieces every house style shares: document head, reset, and the accessibility
// floor (skip link, visible keyboard focus, reduced motion), per the Web
// Interface Guidelines audit the engine checks against.
import { esc, t, type SiteContent } from "../content";

export const baseCss = `
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
body{-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
a{color:inherit;text-decoration:none;text-underline-offset:3px}
img{display:block;max-width:100%;height:auto}
[id]{scroll-margin-top:24px}
.wrap{max-width:var(--wrap);margin:0 auto;padding:0 var(--gut)}
:focus-visible{outline:2px solid var(--focus,#2563EB);outline-offset:3px}
.skip{position:absolute;left:12px;top:-60px;z-index:100;background:#fff;color:#000;padding:10px 14px;font-weight:600}
.skip:focus{top:12px}
.arrow{display:inline-block;width:14px;height:10px;background:currentColor;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 10'%3E%3Cpath d='M0 5h12M8 1l4 4-4 4' fill='none' stroke='black' stroke-width='1.6'/%3E%3C/svg%3E") center/contain no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 10'%3E%3Cpath d='M0 5h12M8 1l4 4-4 4' fill='none' stroke='black' stroke-width='1.6'/%3E%3C/svg%3E") center/contain no-repeat}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}}
`;

export const head = (c: SiteContent, css: string, theme = "#0C2340") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="${theme}">
<title>${t(c.name)} | ${t(c.descriptor)}</title>
<meta name="description" content="${esc(c.intro || c.hero.lede)}">
<style>${css}</style>
</head>
<body>`;

export const tail = `</body>
</html>`;
