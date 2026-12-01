// Review right on the preview website: each section of an engine-built page
// carries data-review="<SECTION KIND>" (src/engine/styles), and in the client's
// portal every one of them gets a small "✓ Looks good / ✎ Needs changes" bar
// with a note box. Ticks post to /p/<token>/review and land in the same
// Feedback rows as the portal page, so both stay in step.

export interface ReviewSection { kind: string; title: string; verdict: string | null; comment: string | null }

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

const CSS = `
[data-review]{position:relative}
.rv-bar{position:absolute;top:12px;right:12px;z-index:2147483640;display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end;max-width:min(420px,calc(100% - 24px));font:500 13px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;-webkit-user-select:none;user-select:none}
.rv-bar .rv-t{background:rgba(17,17,17,.82);color:#fff;padding:7px 10px;border-radius:6px}
.rv-bar button{font:inherit;cursor:pointer;border:1px solid rgba(0,0,0,.15);background:#fff;color:#111;padding:7px 11px;border-radius:6px;box-shadow:0 1px 3px rgba(0,0,0,.2)}
.rv-bar button[aria-pressed=true].ok{background:#1a7f37;border-color:#1a7f37;color:#fff}
.rv-bar button[aria-pressed=true].ch{background:#b7791f;border-color:#b7791f;color:#fff}
.rv-bar textarea{flex-basis:100%;font:14px/1.4 system-ui,sans-serif;padding:8px;border-radius:6px;border:1px solid #ccc;min-height:64px;-webkit-user-select:text;user-select:text;box-shadow:0 2px 8px rgba(0,0,0,.25)}
.rv-bar .rv-s{flex-basis:100%;text-align:right;color:#fff;text-shadow:0 1px 2px #000;font-size:12px;min-height:14px}
[data-review].rv-ok{outline:3px solid rgba(26,127,55,.55);outline-offset:-3px}
[data-review].rv-ch{outline:3px solid rgba(183,121,31,.7);outline-offset:-3px}
@media (max-width:640px){.rv-bar{position:relative;top:auto;right:auto;max-width:none;justify-content:flex-start;padding:8px 12px;background:rgba(17,17,17,.06)}.rv-bar .rv-s{color:#333;text-shadow:none;text-align:left}}`;

const SCRIPT = `(function(){
var D=window.__review;if(!D)return;
function post(kind,verdict,comment,status){status.textContent='Saving…';
fetch(D.endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({conceptId:D.conceptId,kind:kind,verdict:verdict,comment:comment})})
.then(function(r){status.textContent=r.ok?'Saved':'Couldn\\u2019t save, try again'}).catch(function(){status.textContent='Couldn\\u2019t save, try again'})}
document.querySelectorAll('[data-review]').forEach(function(el){
var kind=el.getAttribute('data-review'),s=D.sections[kind];if(!s)return;
var v=s.verdict,c=s.comment||'';
var bar=document.createElement('div');bar.className='rv-bar';
bar.innerHTML='<span class="rv-t"></span><button type="button" class="ok">\\u2713 Looks good</button><button type="button" class="ch">\\u270e Needs changes</button><textarea hidden placeholder="What would you change here?"></textarea><span class="rv-s" aria-live="polite"></span>';
bar.querySelector('.rv-t').textContent=s.title;
var ok=bar.querySelector('.ok'),ch=bar.querySelector('.ch'),ta=bar.querySelector('textarea'),st=bar.querySelector('.rv-s');
ta.setAttribute('aria-label','What would you change in '+s.title+'?');ta.value=c;
function paint(){ok.setAttribute('aria-pressed',v==='APPROVED');ch.setAttribute('aria-pressed',v==='CHANGES');
el.classList.toggle('rv-ok',v==='APPROVED');el.classList.toggle('rv-ch',v==='CHANGES');ta.hidden=!(v==='CHANGES'||ta.value)}
ok.onclick=function(){v=v==='APPROVED'?null:'APPROVED';paint();post(kind,v,ta.value,st)};
ch.onclick=function(){v=v==='CHANGES'?null:'CHANGES';paint();post(kind,v,ta.value,st);if(v==='CHANGES')ta.focus()};
ta.onblur=function(){if(ta.value!==c){c=ta.value;post(kind,v,c,st)}};
['click','mousedown','keydown'].forEach(function(e){bar.addEventListener(e,function(ev){ev.stopPropagation()})});
paint();(el.tagName==='FOOTER'?el:el).insertBefore(bar,el.firstChild);
});})();`;

/** The review bars for one concept's site, injected before </body>. */
export function reviewOverlay(args: { endpoint: string; conceptId: string; sections: ReviewSection[] }) {
  const sections = Object.fromEntries(args.sections.map((s) => [s.kind, { title: s.title, verdict: s.verdict, comment: s.comment }]));
  return `<style id="rv-css">${CSS}</style><script>window.__review=${json({ endpoint: args.endpoint, conceptId: args.conceptId, sections })};${SCRIPT}</script>`;
}

export function injectReview(html: string, overlay: string) {
  return /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${overlay}</body>`) : html + overlay;
}
