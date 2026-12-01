// House style "Main Street": warm, local and plain-spoken. Brick and forest
// green, a slab serif, the offer as the headline and services as one-tap chips.
// Generalized from previews/sites/savo-schalk-main-street.
import { esc, t, type SiteContent } from "../content";
import { baseCss, head, tail } from "./shared";

const css = (c: SiteContent) => `
@font-face{font-family:"Zilla Slab";src:url(assets/fonts/zilla-slab-500.woff2) format("woff2");font-weight:500;font-display:swap}
@font-face{font-family:"Zilla Slab";src:url(assets/fonts/zilla-slab-700.woff2) format("woff2");font-weight:700;font-display:swap}
@font-face{font-family:"Work Sans";src:url(assets/fonts/work-sans.woff2) format("woff2");font-weight:100 900;font-display:swap}
:root{
  --brick:#A23E27;--brick-d:#83301D;--green:#1E3A2F;--green-2:#2C4F41;
  --sand:#F2EDE5;--sand-2:#E6DED2;--paper:#FFFFFF;--ink:#1E1D1B;--ink-2:#5A5650;--rule:#DDD5C9;--focus:#A23E27;
  --slab:"Zilla Slab",Rockwell,Georgia,serif;--sans:"Work Sans",system-ui,sans-serif;
  --wrap:1220px;--gut:clamp(20px,3vw,40px);
}
${baseCss}
body{background:var(--paper);color:var(--ink);font-family:var(--sans);font-size:17px;line-height:1.6}
h1,h2,h3{font-family:var(--slab);font-weight:700;line-height:1.08;letter-spacing:-.005em;text-wrap:balance}
.kicker{font-family:var(--slab);font-weight:500;font-size:19px;color:var(--brick)}
.btn{display:inline-flex;align-items:center;gap:10px;background:var(--brick);color:#fff;font-weight:600;font-size:16px;padding:16px 24px;border-radius:4px;transition:background-color .2s}
.btn:hover{background:var(--brick-d)}
.topbar{background:var(--green);color:#E4EDE8;font-size:14px}
.topbar .wrap{display:flex;justify-content:space-between;align-items:center;min-height:42px;gap:20px}
.topbar b{color:#fff;font-weight:600}
.topbar .es{background:rgba(255,255,255,.12);padding:3px 10px;border-radius:3px;margin-right:14px}
header{border-bottom:1px solid var(--rule);background:#fff}
header .wrap{display:flex;justify-content:space-between;align-items:center;height:88px;gap:28px}
.logo{display:flex;align-items:center;gap:14px}
.logo .sq{width:46px;height:46px;background:var(--brick);color:#fff;display:grid;place-items:center;font-family:var(--slab);font-weight:700;font-size:21px;border-radius:3px;flex:none}
.logo b{display:block;font-family:var(--slab);font-size:25px;line-height:1;font-weight:700}
.logo span span{display:block;font-size:13px;color:var(--ink-2);margin-top:4px}
header nav{display:flex;align-items:center;gap:30px;font-weight:500;font-size:16px}
header nav a:not(.btn):hover{color:var(--brick)}
.hero{position:relative;background:var(--sand)}
.hero .ph{height:540px;background-position:50% 55%;background-size:cover;background-color:var(--green)}
.hero .ph.plain{height:380px;background:var(--green) radial-gradient(70% 120% at 85% 0%,var(--green-2) 0%,var(--green) 60%)}
.hero .wrap{position:relative;margin-top:-360px;padding-bottom:84px}
.hero .ph.plain+.wrap{margin-top:-260px}
.panel{background:#fff;max-width:760px;padding:52px 56px 48px;border-top:6px solid var(--brick);box-shadow:0 1px 0 var(--rule)}
.panel h1{font-size:clamp(38px,4.6vw,62px);margin:10px 0 18px;color:var(--green)}
.panel p{color:var(--ink-2);font-size:18px;max-width:34em}
.need{margin-top:34px}
.need h2{font-size:20px;margin-bottom:14px}
.chips{display:flex;flex-wrap:wrap;gap:10px}
.chips a{border:1.5px solid var(--green);color:var(--green);padding:10px 16px;border-radius:999px;font-weight:500;font-size:15px;transition:background-color .2s,color .2s}
.chips a:hover{background:var(--green);color:#fff}
.hero .side{position:absolute;right:var(--gut);top:150px;width:330px;background:var(--green);color:#fff;padding:30px 30px 28px}
.side .kicker{color:#F0C9B9}
.side .tel{display:block;font-family:var(--slab);font-weight:700;font-size:34px;margin:6px 0 10px}
.side p{color:#CFDDD6;font-size:15px}
.section{padding:110px 0}
.sec-head{display:flex;justify-content:space-between;align-items:end;gap:40px;margin-bottom:48px}
.sec-head h2{font-size:clamp(34px,3.4vw,48px);color:var(--green);max-width:14em}
.sec-head p{color:var(--ink-2);max-width:28em}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}
.card{display:flex;flex-direction:column;border:1px solid var(--rule);border-radius:4px;padding:28px 28px 26px;background:#fff;transition:border-color .2s}
.card:hover{border-color:var(--green)}
.card h3{font-size:23px;color:var(--green)}
.card p{color:var(--ink-2);font-size:15.5px;margin-top:10px}
.results{border-top:1px solid var(--rule);border-bottom:1px solid var(--rule)}
.results .wrap{display:grid;grid-template-columns:repeat(var(--n),1fr)}
.results .r{padding:44px 28px 40px 0}
.results .r+.r{padding-left:28px;border-left:1px solid var(--rule)}
.results b{display:block;font-family:var(--slab);font-size:40px;line-height:1;color:var(--brick);font-variant-numeric:tabular-nums}
.results span{display:block;font-size:15px;color:var(--ink-2);margin-top:12px}
.fine{font-size:13px;color:var(--ink-2);padding-top:14px}
.stories{background:var(--sand)}
.stories .grid{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:28px}
.story{background:#fff;padding:44px 48px;border-radius:4px}
.story blockquote{font-family:var(--slab);font-weight:500;font-size:clamp(21px,2vw,28px);line-height:1.32;color:var(--green)}
.story .by{margin-top:24px;font-size:15px;color:var(--ink-2)}
.team{display:grid;grid-template-columns:repeat(5,1fr);gap:28px 22px}
.tm .ph{aspect-ratio:36/43;background:var(--sand-2);border-radius:4px;overflow:hidden;position:relative}
.tm .ph img{width:100%;height:100%;object-fit:cover;object-position:50% 20%;-webkit-mask-image:linear-gradient(#000 84%,transparent);mask-image:linear-gradient(#000 84%,transparent)}
.tm .ini{position:absolute;inset:0;display:grid;place-items:center;font-family:var(--slab);font-size:42px;color:#8F8678}
.tm b{display:block;font-family:var(--slab);font-size:20px;margin-top:12px;color:var(--green)}
.tm span{font-size:14px;color:var(--ink-2)}
.visit .grid{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);align-items:stretch;border-radius:4px;overflow:hidden}
.visit .grid.solo{grid-template-columns:1fr}
.visit .ph{min-height:460px;background-position:center;background-size:cover}
.visit .info{background:var(--green);color:#fff;padding:56px 52px}
.visit .info h2{font-size:38px;margin:8px 0 26px}
.visit .info .kicker{color:#F0C9B9}
.visit dl{display:grid;gap:18px;margin-bottom:34px}
.visit dt{font-size:13px;letter-spacing:.06em;color:#A9C2B7;font-weight:600}
.visit dd{font-size:17px}
footer{background:#17221D;color:#A8BAB0;font-size:14px;margin-top:110px}
footer .wrap{display:flex;justify-content:space-between;gap:24px;padding-top:30px;padding-bottom:30px;flex-wrap:wrap}
@media (max-width:1080px){
  header nav a:not(.btn){display:none}
  .hero .ph{height:420px}.hero .wrap{margin-top:-140px}.hero .ph.plain+.wrap{margin-top:-140px}
  .hero .side{position:static;width:auto;max-width:760px;margin-top:20px}
  .cards{grid-template-columns:1fr 1fr}.stories .grid,.visit .grid{grid-template-columns:1fr}
  .team{grid-template-columns:repeat(3,1fr)}
  .results .wrap{grid-template-columns:1fr 1fr}.results .r:nth-child(3){padding-left:0;border-left:0}
  .sec-head{flex-direction:column;align-items:start}
}
@media (max-width:640px){
  .topbar .where,.topbar .fc{display:none}.topbar .wrap{justify-content:flex-end}
  .chips{gap:8px}.chips a{font-size:14px;padding:8px 13px}
  header .wrap{height:74px}.logo .sq{width:38px;height:38px;font-size:17px}.logo b{font-size:20px}.logo span span{display:none}
  header .btn{padding:11px 14px;font-size:14px}
  .hero .ph{height:300px}.hero .ph.plain{height:200px}.hero .wrap{margin-top:-60px;padding-bottom:56px}
  .panel{padding:32px 24px 30px}.section{padding:72px 0}.cards{grid-template-columns:1fr}
  .story{padding:30px 26px}.team{grid-template-columns:1fr 1fr;gap:22px 14px}
  .results .wrap{grid-template-columns:1fr}.results .r,.results .r+.r{padding:26px 0;border-left:0;border-bottom:1px solid var(--rule)}
  .visit .ph{min-height:260px}.visit .info{padding:40px 26px}
}
${c.brand ? `/* their own brand color takes the place of brick */ :root{--brick:${c.brand};--brick-d:${c.brand};--focus:${c.brand}}` : ""}`;

export function renderMainStreet(c: SiteContent) {
  const W = c.words;
  const ini = c.name.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join("");
  const heroPhoto = c.photos[0];
  const visitPhoto = c.photos[1] ?? c.photos[0];
  const cards = c.services.filter((s) => s.blurb).length >= 3 ? c.services.filter((s) => s.blurb).slice(0, 6) : [];
  const stats = c.stats.slice(0, 4);
  const stories = c.testimonials.slice(0, 2);
  // The offer is the headline here; their tagline moves above it.
  const h1 = c.offer.has ? `${c.offer.line}.` : c.hero.headline;
  const kicker = c.offer.has ? c.hero.headline.replace(/\.$/, "") : c.descriptor;
  const lede = [c.offer.note, c.offer.has ? c.intro : c.hero.lede].filter(Boolean).join(" ");

  return `${head(c, css(c), "#1E3A2F")}
<a class="skip" href="#main">Skip to content</a>
<div class="topbar"><div class="wrap">
  <span class="where">${c.address ? `${t(c.address.line1)}, ${t(c.address.line2)}` : t(c.descriptor)}</span>
  <span>${c.spanish ? `<span class="es">Se habla español</span>` : ""}${c.phone ? `<span class="fc">${t(c.offer.line)}: </span><a href="${c.phone.href}"><b>${t(c.phone.display)}</b></a>` : ""}</span>
</div></div>
<header><div class="wrap">
  <a class="logo" href="#top" id="top"><span class="sq" aria-hidden="true">${esc(ini)}</span><span><b>${t(c.name)}</b><span>${t(c.descriptor)}</span></span></a>
  <nav aria-label="Main">
    ${c.services.length ? `<a href="#services">${t(W.services)}</a>` : ""}${c.team.length ? `<a href="#team">${t(W.team)}</a>` : ""}${stories.length ? `<a href="#stories">Testimonials</a>` : ""}${c.offer.cta === W.contact ? "" : `<a href="#contact">${t(W.contact)}</a>`}
    <a class="btn" href="#contact">${t(c.offer.cta)}</a>
  </nav>
</div></header>
<main id="main">
<section data-review="HERO" class="hero">
  ${heroPhoto ? `<div class="ph" role="img" aria-label="${t(heroPhoto.alt)}" style="background-image:url('${esc(heroPhoto.src)}')"></div>` : `<div class="ph plain"></div>`}
  <div class="wrap">
    <div class="panel">
      <div class="kicker">${t(kicker)}</div>
      <h1>${t(h1)}</h1>
      ${lede ? `<p>${t(lede)}</p>` : ""}
      ${c.services.length ? `<div class="need"><h2>${c.law ? "What do you need help with?" : "Find what you need"}</h2><div class="chips">${c.services.slice(0, 8).map((s) => `<a href="#contact">${t(s.name)}</a>`).join("")}</div></div>` : ""}
    </div>
    ${c.phone ? `<aside class="side"><div class="kicker">${t(c.offer.has ? c.offer.label : "Call us")}</div><a class="tel" href="${c.phone.href}">${t(c.phone.display)}</a><p>Call or send us a note.${c.spanish ? " Se habla español." : ""}</p></aside>` : ""}
  </div>
</section>
${c.services.length ? `<section data-review="SERVICES" class="section" id="services"><div class="wrap">
  <div class="sec-head"><h2>${t(W.services)}.</h2>${c.intro ? `<p>${t(c.intro)}</p>` : ""}</div>
  ${cards.length
    ? `<div class="cards">${cards.map((s) => `<div class="card"><h3>${t(s.name)}</h3><p>${t(s.blurb)}</p></div>`).join("")}</div>`
    : `<div class="chips">${c.services.slice(0, 24).map((s) => `<a href="#contact">${t(s.name)}</a>`).join("")}</div>`}
</div></section>` : ""}
${stats.length >= 2 ? `<section data-review="RESULTS" class="results" aria-label="Selected results"><div class="wrap" style="--n:${stats.length}">${stats.map((s) => `<div class="r"><b>${t(s.value)}</b><span>${t(s.label)}</span></div>`).join("")}</div></section>
${c.law ? `<div class="wrap fine">Prior results do not guarantee a similar outcome.</div>` : ""}` : ""}
${stories.length ? `<section data-review="TESTIMONIALS" class="section stories" id="stories" style="margin-top:${stats.length >= 2 ? 110 : 0}px"><div class="wrap">
  <div class="sec-head"><h2>Testimonials.</h2></div>
  <div class="grid" style="--n:${stories.length}">${stories.map((q) => `<div class="story"><blockquote>“${t(q.quote)}”</blockquote><div class="by"><b>${t(q.author)}</b></div></div>`).join("")}</div>
</div></section>` : ""}
${c.team.length ? `<section data-review="TEAM" class="section" id="team"><div class="wrap">
  <div class="sec-head"><h2>${t(W.team)}.</h2></div>
  <div class="team">${c.team.map((m) => `<div class="tm"><div class="ph">${m.photo ? `<img src="${esc(m.photo)}" alt="" loading="lazy" width="360" height="430">` : `<span class="ini" aria-hidden="true">${esc(m.initials)}</span>`}</div><b>${t(m.name)}</b><span>${t(m.role)}</span></div>`).join("")}</div>
</div></section>` : ""}
<section data-review="CONTACT" id="contact"><div class="wrap">
  <div class="grid visit${visitPhoto ? "" : " solo"}">${visitPhoto ? `<div class="ph" role="img" aria-label="${t(visitPhoto.alt)}" style="background-image:url('${esc(visitPhoto.src)}')"></div>` : ""}
    <div class="info">
      ${c.offer.has ? `<div class="kicker">${t(c.offer.label)}</div>` : ""}
      <h2>${t(c.offer.note ?? `${W.contact}.`)}</h2>
      <dl>
        ${c.address ? `<div><dt>Address</dt><dd><a href="${esc(c.address.mapsUrl)}">${t(c.address.line1)}<br>${t(c.address.line2)}</a></dd></div>` : ""}
        ${c.phone ? `<div><dt>Phone</dt><dd><a href="${c.phone.href}">${t(c.phone.display)}</a>${c.fax ? `, fax ${t(c.fax)}` : ""}</dd></div>` : ""}
        ${c.email ? `<div><dt>Email</dt><dd><a href="mailto:${esc(c.email)}">${t(c.email)}</a></dd></div>` : ""}
        ${c.spanish ? `<div><dt>Languages</dt><dd>English and Spanish</dd></div>` : ""}
      </dl>
      <a class="btn" href="${c.phone?.href ?? "#contact"}">${t(c.offer.cta)}</a>
    </div>
  </div>
</div></section>
</main>
<footer data-review="FOOTER"><div class="wrap"><span>${t(c.legalName)}</span><span style="max-width:44em">${t(c.disclaimer ?? (c.law ? "Attorney advertising." : ""))}</span></div></footer>
${tail}`;
}
