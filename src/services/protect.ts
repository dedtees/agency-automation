// Keeps a client's design preview from being handed to another agency for free.
//
// Honest limits: nothing on the web can stop a screenshot or a phone photo of
// the screen. What this does is make the preview hard to copy and easy to
// trace. (The on-page watermark was removed at the agency's request.)
//   - each link has a short code (shown in Admin) so views can be traced to it;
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

/** A short, stable code for a portal link, shown in Admin. */
export const watermarkCode = (accessId: string) => accessId.slice(-6).toUpperCase();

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
@media print{body>*{display:none!important}body::after{content:"This design preview can't be printed. Contact ${esc(w.agency).replace(/"/g, "'")} for a copy.";display:block;font:16px Arial,sans-serif;padding:40px}}`;

/** Adds the copy/save/print guard to a served page. */
export function protectHtml(html: string, w: WatermarkInfo) {
  const inject = `<style id="preview-guard">${guardCss(w)}</style>`;
  const body = `<script>${GUARD_SCRIPT}</script>`;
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

/** Applies protection to a site response from serveConceptSite: HTML pages get the guard; everything gets the headers. */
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
