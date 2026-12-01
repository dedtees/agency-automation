// Review right on the preview website. Every section of every page gets a
// small tick in its top-right corner: ✓ (looks good), ✎ (needs changes) and a
// note button. A "Review" switch in the bottom corner turns the ticks off for
// a clean look at the site, and back on; the choice sticks for that browser.
//
// Engine-built pages mark their sections with data-review="<SECTION KIND>" and
// their ticks land on the same Feedback rows as the portal page, so both stay
// in step. Hand-built sites have no markers: their sections are found on the
// page (header, each <section>, footer) and saved by page and section name
// (Feedback.target), and a home-page section whose heading names a known kind
// (services, reviews, contact...) is matched to that kind.

export interface ReviewSection { kind: string; title: string; verdict: string | null; comment: string | null }
export interface ReviewTarget { target: string; verdict: string | null; comment: string | null }

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

const CSS = `
.rv-ui,.rv-ui *{box-sizing:border-box}
.rv-ui{--rv-ink:#17201c;--rv-muted:#5d6762;--rv-line:rgba(23,32,28,.16);--rv-ok:#1f7a4a;--rv-ch:#b7791f;font:500 13px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;letter-spacing:normal;text-transform:none;text-align:left;color:var(--rv-ink);-webkit-user-select:none;user-select:none}
.rv-pos{position:relative}
html.rv-off .rv-tick{display:none}
html:not(.rv-off) .rv-host.rv-is-ok{outline:3px solid rgba(31,122,74,.5);outline-offset:-3px}
html:not(.rv-off) .rv-host.rv-is-ch{outline:3px solid rgba(183,121,31,.65);outline-offset:-3px}
.rv-ui.rv-tick{position:absolute;top:14px;right:20px;left:auto;bottom:auto;width:auto;max-width:none;height:auto;margin:0;transform:none;z-index:2147483600;display:flex;gap:2px;padding:3px;border-radius:999px;background:#fff;border:1px solid var(--rv-line);box-shadow:0 2px 10px rgba(0,0,0,.18);opacity:.85;transition:opacity .15s}
.rv-tick:hover,.rv-tick:focus-within,.rv-tick.is-set{opacity:1}
.rv-ui.rv-tick.is-open{z-index:2147483620;opacity:1}
.rv-btn{all:unset;position:relative;display:grid;place-items:center;width:30px;height:30px;border-radius:50%;cursor:pointer;color:var(--rv-muted)}
.rv-btn svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.rv-btn--note svg{stroke-width:1.8}
.rv-btn:hover{background:rgba(23,32,28,.07);color:var(--rv-ink)}
.rv-btn:focus-visible{outline:2px solid #2563eb;outline-offset:1px}
.rv-btn--ok[aria-pressed=true]{background:var(--rv-ok);color:#fff}
.rv-btn--ch[aria-pressed=true]{background:var(--rv-ch);color:#fff}
.rv-btn--note.has-note::after{content:"";position:absolute;top:4px;right:4px;width:7px;height:7px;border-radius:50%;background:#d39b2a;border:1.5px solid #fff}
.rv-btn--note[aria-expanded=true]{background:rgba(23,32,28,.1);color:var(--rv-ink)}
.rv-note{display:none;position:absolute;top:calc(100% + 8px);right:0;width:290px;max-width:calc(100vw - 24px);padding:12px;border-radius:12px;background:#fff;border:1px solid var(--rv-line);box-shadow:0 10px 30px rgba(0,0,0,.25)}
.rv-note.is-open{display:block}
.rv-note__label{display:block;font-weight:600}
.rv-note textarea{display:block;width:100%;margin-top:6px;padding:8px 10px;border:1px solid var(--rv-line);border-radius:8px;background:#fff;color:var(--rv-ink);font:400 14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;resize:vertical;-webkit-user-select:text;user-select:text}
.rv-note__row{display:flex;align-items:center;justify-content:space-between;margin-top:8px}
.rv-note__saved{color:var(--rv-ok);font-size:12px}
.rv-note__done{all:unset;cursor:pointer;padding:5px 14px;border-radius:999px;background:var(--rv-ink);color:#fff;font-weight:600}
.rv-ui.rv-switch{all:unset;position:fixed;right:16px;bottom:16px;z-index:2147483645;display:flex;align-items:center;gap:10px;padding:7px 14px 7px 8px;border-radius:999px;background:#fff;border:1px solid var(--rv-line);box-shadow:0 4px 18px rgba(0,0,0,.22);cursor:pointer;font:600 13px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--rv-ink)}
.rv-switch:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
.rv-track{position:relative;width:34px;height:20px;border-radius:999px;background:var(--rv-ok);transition:background .15s}
.rv-track::after{content:"";position:absolute;top:2px;left:16px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.3);transition:left .15s}
html.rv-off .rv-track{background:#a3aaa6}
html.rv-off .rv-track::after{left:2px}
.rv-count{color:var(--rv-muted);font-weight:500;white-space:pre}
.rv-count:empty{display:none}
html.rv-off .rv-count{display:none}
@media (max-width:600px){.rv-btn{width:26px;height:26px}.rv-btn svg{width:14px;height:14px}.rv-ui.rv-tick{right:10px;top:10px}.rv-ui.rv-switch{right:12px;bottom:44px}}
@media print{.rv-ui{display:none!important}}`;

const SCRIPT = `(function(){
var D=window.__review;if(!D)return;
try{if(window.top!==window.self)return}catch(e){return} // not in the portal's little preview frames
var root=document.documentElement,KEY='rvOff';
var ICON={ok:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
ch:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>',
note:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 5.5h15v10h-8l-4.5 3.5v-3.5h-2.5z"/></svg>'};
var off=false;try{off=localStorage.getItem(KEY)==='1'}catch(e){}
var q=new URLSearchParams(location.search).get('review');if(q==='off')off=true;if(q==='on')off=false;
root.classList.toggle('rv-off',off);
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function slug(s){return s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)||'section'}
function textOf(el){if(!el)return'';var c=el.cloneNode(true);c.querySelectorAll('[aria-hidden="true"],.visually-hidden,.sr-only').forEach(function(n){n.remove()});return c.textContent.replace(/\\s+/g,' ').trim()}
var page=location.pathname.indexOf(D.base)===0?location.pathname.slice(D.base.length):'';
page=page.replace(/index\\.html?$/,'').replace(/^\\/+|\\/+$/g,'');
function title(s){return s.replace(/[-_]/g,' ').replace(/\\.html?$/,'').replace(/\\b\\w/g,function(c){return c.toUpperCase()})}
var pageName=page?title(page.split('/').pop()):'Home';
var GUESS=[['SERVICES',/servic|practice|what we (do|offer)|areas? of/i],['TESTIMONIALS',/review|testimonial|say|stories/i],['TEAM',/team|attorney|lawyer|meet|our people|staff/i],['CONTACT',/contact|get in touch|visit|call us|reach/i],['RESULTS',/result|case|track record|won/i]];
function labelFor(el,i){if(el.matches('header,.site-header'))return'Header and menu';if(el.matches('footer'))return'Footer';
if(el.querySelector('h1'))return'Top of page';var t='',by=el.getAttribute('aria-labelledby');if(by)t=textOf(document.getElementById(by.split(' ')[0]));
if(!t)t=el.getAttribute('aria-label')||'';if(!t)t=textOf(el.querySelector('h2,h3'));t=t||'Section '+(i+1);return t.length>60?t.slice(0,57)+'\\u2026':t}
function find(){
var marked=[].slice.call(document.querySelectorAll('[data-review]')).filter(function(el){return D.sections[el.getAttribute('data-review')]});
if(marked.length){var out0=marked.map(function(el){var k=el.getAttribute('data-review');return{el:el,kind:k,label:D.sections[k].title}});
var hd=document.querySelector('body > header, .site-header');if(hd&&!hd.closest('[data-review]')&&!hd.querySelector('[data-review]')&&hd.offsetHeight>=40)out0.unshift({el:hd,kind:null,label:'Header and menu',target:(page||'home')+'#header-and-menu',targetLabel:pageName+' \\u00b7 Header and menu'});
return out0}
var list=[].slice.call(document.querySelectorAll('body > header, .site-header, main > header, section, main > article, body > footer, footer.site-footer'));
list=list.filter(function(el){if(el.closest('.rv-ui'))return false;if(el.offsetHeight<50)return false;
for(var p=el.parentElement;p;p=p.parentElement)if(list.indexOf(p)>-1)return false;return true});
var used={},out=[];list.forEach(function(el,i){var label=labelFor(el,i),kind=null;
if(!page){if(el.querySelector('h1')&&!el.matches('header,.site-header'))kind='HERO';else if(el.matches('footer'))kind='FOOTER';else{for(var g=0;g<GUESS.length;g++)if(GUESS[g][1].test(label)){kind=GUESS[g][0];break}}
if(kind&&(!D.sections[kind]||used[kind]))kind=null;if(kind)used[kind]=1}
var id=slug(label);while(used['#'+id])id+='-2';used['#'+id]=1;
out.push({el:el,kind:kind,label:label,target:(page||'home')+'#'+id,targetLabel:pageName+' \\u00b7 '+label})});return out}
var ticks=[],openNote=null;
function closeNote(){if(!openNote)return;openNote.n.classList.remove('is-open');openNote.n.parentNode.classList.remove('is-open');openNote.b.setAttribute('aria-expanded','false');openNote=null}
function save(s,st){st.textContent='Saving\\u2026';
var body={conceptId:D.conceptId,verdict:s.v,comment:s.c};if(s.kind)body.kind=s.kind;else{body.target=s.target;body.label=s.targetLabel}
fetch(D.endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
.then(function(r){st.textContent=r.ok?'Saved':'Couldn\\u2019t save, try again'}).catch(function(){st.textContent='Couldn\\u2019t save, try again'})}
function build(s){var prior=s.kind?D.sections[s.kind]:D.targets[s.target]||{};s.v=prior.verdict||null;s.c=prior.comment||'';
var el=s.el;el.classList.add('rv-host');if(getComputedStyle(el).position==='static')el.classList.add('rv-pos');
var box=document.createElement('div');box.className='rv-ui rv-tick';box.setAttribute('role','group');box.setAttribute('aria-label','Your review of '+s.label);
box.innerHTML='<button type="button" class="rv-btn rv-btn--ok" title="Looks good">'+ICON.ok+'</button>'+
'<button type="button" class="rv-btn rv-btn--ch" title="Needs changes">'+ICON.ch+'</button>'+
'<button type="button" class="rv-btn rv-btn--note" aria-expanded="false" title="Add a note">'+ICON.note+'</button>'+
'<div class="rv-note"><label class="rv-note__label">'+esc(s.label)+'<textarea rows="3" placeholder="What do you like, or what would you change?"></textarea></label>'+
'<div class="rv-note__row"><span class="rv-note__saved" aria-live="polite"></span><button type="button" class="rv-note__done">Done</button></div></div>';
el.appendChild(box);
var ok=box.querySelector('.rv-btn--ok'),ch=box.querySelector('.rv-btn--ch'),nb=box.querySelector('.rv-btn--note'),n=box.querySelector('.rv-note'),ta=n.querySelector('textarea'),st=n.querySelector('.rv-note__saved');
ta.value=s.c;
function paint(){ok.setAttribute('aria-pressed',String(s.v==='APPROVED'));ch.setAttribute('aria-pressed',String(s.v==='CHANGES'));box.classList.toggle('is-set',!!s.v);
nb.classList.toggle('has-note',!!s.c);el.classList.toggle('rv-is-ok',s.v==='APPROVED');el.classList.toggle('rv-is-ch',s.v==='CHANGES');count()}
function openIt(){if(openNote&&openNote.n!==n)closeNote();n.classList.add('is-open');box.classList.add('is-open');nb.setAttribute('aria-expanded','true');openNote={n:n,b:nb};ta.focus()}
ok.onclick=function(){s.v=s.v==='APPROVED'?null:'APPROVED';paint();save(s,st)};
ch.onclick=function(){s.v=s.v==='CHANGES'?null:'CHANGES';paint();save(s,st);if(s.v==='CHANGES'&&!s.c)openIt()};
nb.onclick=function(){n.classList.contains('is-open')?closeNote():openIt()};
n.querySelector('.rv-note__done').onclick=closeNote;
var t;ta.oninput=function(){s.c=ta.value.trim();nb.classList.toggle('has-note',!!s.c);clearTimeout(t);t=setTimeout(function(){save(s,st)},700)};
['click','mousedown','keydown','keyup','keypress','contextmenu'].forEach(function(e){box.addEventListener(e,function(ev){if(e==='keydown'&&ev.key==='Escape')closeNote();ev.stopPropagation()})});
s.paint=paint;paint();ticks.push(s)}
var sw,cnt;
function count(){if(!cnt)return;var a=0,c=0;ticks.forEach(function(s){if(s.v==='APPROVED')a++;if(s.v==='CHANGES')c++});cnt.textContent=(a||c)?a+' \\u2713  '+c+' \\u270e':''}
function placeHeader(el,box){box.style.top='';box.style.right='';box.style.left='';var er=el.getBoundingClientRect(),bh=box.offsetHeight,bw=box.offsetWidth;if(!bw)return;
var right=er.right-20,left=right-bw;
var items=[].slice.call(el.querySelectorAll('a,button,img,svg,input,p,span,li,h1,h2')).filter(function(n){if(box.contains(n))return false;var r=n.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(n).visibility!=='hidden'}).map(function(n){return n.getBoundingClientRect()});
for(var y=6;y+bh<=er.height-4;y+=2){var top=er.top+y,bot=top+bh;if(!items.some(function(r){return r.left<right+8&&r.right>left-8&&r.top<bot+4&&r.bottom>top-4})){box.style.top=y+'px';return}}
box.style.top=(er.height-bh/2)+'px';box.style.right='auto';box.style.left='50%';box.style.transform='translateX(-50%)'}
function place(){ticks.forEach(function(s){var box=s.el.querySelector(':scope > .rv-tick');if(!box)return;if(s.label==='Header and menu')return placeHeader(s.el,box);box.style.top='';
var r=box.getBoundingClientRect(),er=s.el.getBoundingClientRect(),shift=0;
document.querySelectorAll('body > header, .site-header').forEach(function(c){if(c===s.el||c.contains(s.el)||s.el.contains(c))return;var cr=c.getBoundingClientRect();
if(getComputedStyle(c).position.match(/fixed|sticky|absolute/)&&cr.bottom>r.top&&cr.top<r.bottom)shift=Math.max(shift,cr.bottom-r.top+10)});
if(shift)box.style.top=(r.top-er.top+shift)+'px'})}
function start(){find().forEach(build);
sw=document.createElement('button');sw.type='button';sw.className='rv-ui rv-switch';
sw.innerHTML='<span class="rv-track" aria-hidden="true"></span><span class="rv-label"></span><span class="rv-count"></span>';cnt=sw.querySelector('.rv-count');
function paintSw(){var on=!root.classList.contains('rv-off');sw.setAttribute('aria-pressed',String(on));sw.querySelector('.rv-label').textContent=on?'Review ticks on':'Review ticks off';sw.title=on?'Hide the review ticks for a clean preview':'Show the review ticks again'}
sw.onclick=function(){var o=!root.classList.contains('rv-off');root.classList.toggle('rv-off',o);try{localStorage.setItem(KEY,o?'1':'0')}catch(e){}closeNote();paintSw()};
paintSw();document.body.appendChild(sw);count();
document.addEventListener('click',function(e){if(openNote&&!openNote.n.parentNode.contains(e.target))closeNote()});
var pt;function soon(){clearTimeout(pt);pt=setTimeout(place,150)}window.addEventListener('load',soon);window.addEventListener('resize',soon);soon()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();`;

/** The review ticks and on/off switch for one concept's site, injected before </body>. */
export function reviewOverlay(args: { endpoint: string; conceptId: string; base: string; sections: ReviewSection[]; targets?: ReviewTarget[] }) {
  const sections = Object.fromEntries(args.sections.map((s) => [s.kind, { title: s.title, verdict: s.verdict, comment: s.comment }]));
  const targets = Object.fromEntries((args.targets ?? []).map((t) => [t.target, { verdict: t.verdict, comment: t.comment }]));
  return `<style id="rv-css">${CSS}</style><script>window.__review=${json({ endpoint: args.endpoint, conceptId: args.conceptId, base: args.base, sections, targets })};${SCRIPT}</script>`;
}

export function injectReview(html: string, overlay: string) {
  return /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${overlay}</body>`) : html + overlay;
}
