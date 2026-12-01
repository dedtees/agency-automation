// Keeps a client's design preview from being handed to another agency for free.
//
// Honest limits: nothing on the web can stop a screenshot or a phone photo of
// the screen. What this does is make the preview worthless to copy and easy to
// trace:
//   - every page is watermarked with the client's name and a code unique to
//     their link, so a leaked screenshot shows whose link it came from;
//   - links expire (PORTAL_LINK_DAYS), and each view is counted;
//   - right-click, text selection, drag, copy, save, print and view-source
//     shortcuts are turned off, and printing shows a notice instead;
//   - pages aren't cached, indexed or framed by other sites;
//   - the installable WordPress theme is never reachable from a preview: it is
//     only ever sent as a signed download link after payment (services/downloads).

export interface WatermarkInfo {
  business: string;
  agency: string;
  /** Short code unique to this portal link. */
  code: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** A short, stable code for a portal link, printed in its watermark. */
export const watermarkCode = (accessId: string) => accessId.slice(-6).toUpperCase();

export const watermarkText = (w: WatermarkInfo) => `Preview for ${w.business} · ${w.agency} · ${w.code}`;

/** A tiling SVG, as a CSS background, of the watermark text on a diagonal. */
export function watermarkBackground(w: WatermarkInfo, color = "rgba(120,120,120,0.16)") {
  const text = esc(watermarkText(w)).replace(/#/g, "%23");
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='760' height='300'><text x='380' y='156' text-anchor='middle' transform='rotate(-20 380 150)' fill='${color}' font-family='Arial,Helvetica,sans-serif' font-size='17' font-weight='600'>${text}</text></svg>`;
  return `url("data:image/svg+xml;utf8,${svg.replace(/"/g, "'").replace(/\n/g, "")}")`;
}

/** The script that turns off copying, saving and printing shortcuts. Shared by the portal page and the site preview. */
export const GUARD_SCRIPT = `(function(){
var editable=function(t){return t&&t.closest&&t.closest('input,textarea,select,[contenteditable="true"]')};
['contextmenu','dragstart','copy','cut'].forEach(function(e){document.addEventListener(e,function(ev){if(!editable(ev.target))ev.preventDefault()},true)});
document.addEventListener('selectstart',function(ev){if(!editable(ev.target))ev.preventDefault()},true);
document.addEventListener('keydown',function(ev){var k=(ev.key||'').toLowerCase(),m=ev.ctrlKey||ev.metaKey;
if((m&&['s','p','u'].indexOf(k)>=0)||(m&&ev.shiftKey&&['i','j','c','s'].indexOf(k)>=0)||k==='f12'||(m&&k==='c'&&!editable(ev.target))){ev.preventDefault();ev.stopPropagation()}
if(k==='printscreen'&&navigator.clipboard){navigator.clipboard.writeText('').catch(function(){})}},true);
})();`;

const guardCss = (w: WatermarkInfo) => `
html,body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
input,textarea,select{-webkit-user-select:text;user-select:text}
img{-webkit-user-drag:none;user-drag:none;pointer-events:auto}
#preview-wm{position:fixed;inset:0;z-index:2147483646;pointer-events:none;background-image:${watermarkBackground(w)};background-repeat:repeat}
#preview-tag{position:fixed;left:12px;bottom:12px;z-index:2147483647;pointer-events:none;font:600 11px/1.2 Arial,Helvetica,sans-serif;letter-spacing:.04em;color:#fff;background:rgba(17,17,17,.78);padding:6px 9px;border-radius:4px}
@media print{body>*{display:none!important}body::after{content:"This design preview can't be printed. Contact ${esc(w.agency).replace(/"/g, "'")} for a copy.";display:block;font:16px Arial,sans-serif;padding:40px}}`;

/** Adds the watermark, the "Preview" tag and the guard script to a served page. */
export function protectHtml(html: string, w: WatermarkInfo) {
  const inject = `<style id="preview-guard">${guardCss(w)}</style>`;
  const body = `<div id="preview-wm" aria-hidden="true"></div><div id="preview-tag" aria-hidden="true">PREVIEW · ${esc(w.business)} · ${esc(w.code)}</div><script>${GUARD_SCRIPT}</script>`;
  let out = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${inject}</head>`) : inject + html;
  out = /<\/body>/i.test(out) ? out.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${body}</body>`) : out + body;
  return out;
}

/** Headers for every preview response: never cached, indexed or framed by another site. */
export const PROTECTED_HEADERS: Record<string, string> = {
  "cache-control": "private, no-store, max-age=0",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "x-frame-options": "SAMEORIGIN",
  "content-security-policy": "frame-ancestors 'self'",
  "referrer-policy": "no-referrer",
};

/** Applies protection to a site response from serveConceptSite: HTML pages get the watermark; everything gets the headers. */
export async function protectResponse(res: Response, w: WatermarkInfo): Promise<Response> {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(PROTECTED_HEADERS)) headers.set(k, v);
  if (res.ok && (headers.get("content-type") ?? "").startsWith("text/html")) {
    const html = protectHtml(await res.text(), w);
    headers.delete("content-length");
    return new Response(html, { status: res.status, headers });
  }
  return new Response(res.body, { status: res.status, headers });
}
