// House style "Civic": navy and stone, a civic serif, the team up front.
// Hand-designed for Savo Schalk (previews/sites/savo-schalk-civic), generalized
// here so any client's real content fills it.
import { arrow, columns, esc, t, type SiteContent } from "../content";
import { baseCss, head, tail } from "./shared";

const css = (c: SiteContent) => `
@font-face{font-family:"Source Serif 4";src:url(assets/fonts/source-serif-4.woff2) format("woff2");font-weight:200 900;font-display:swap}
@font-face{font-family:"Source Serif 4";src:url(assets/fonts/source-serif-4-italic.woff2) format("woff2");font-weight:200 900;font-style:italic;font-display:swap}
@font-face{font-family:"Public Sans";src:url(assets/fonts/public-sans.woff2) format("woff2");font-weight:100 900;font-display:swap}
:root{
  --navy-950:#081627;--navy-900:#0C2340;--navy-800:#132F52;--navy-700:#1B3D66;
  --brand:${c.brand ?? "#0F4C8A"};
  --sky:#DCE5EF;--stone:#F1EFEA;--stone-2:#E6E2D9;--paper:#FFFFFF;
  --ink:#121C28;--ink-2:#4A5563;--rule:#D5D9DF;--focus:#7FB0E6;
  --serif:"Source Serif 4",Georgia,serif;--sans:"Public Sans",system-ui,sans-serif;
  --step-6:clamp(40px,5.2vw,76px);--step-5:clamp(34px,3.6vw,52px);--step-4:clamp(26px,2.6vw,38px);
  --step-3:24px;--step-2:20px;--step-1:17px;--step-0:15px;--step--1:13px;
  --wrap:1240px;--gut:clamp(20px,3vw,40px);
}
${baseCss}
body{font-family:var(--sans);font-size:var(--step-1);line-height:1.6;color:var(--ink);background:var(--paper)}
h1,h2,h3{font-family:var(--serif);font-weight:600;letter-spacing:-.012em;line-height:1.08}
.eyebrow{font-size:var(--step--1);font-weight:600;letter-spacing:.06em}
.btn{display:inline-flex;align-items:center;gap:10px;font-weight:600;font-size:var(--step-0);padding:15px 22px;border-radius:2px;transition:background-color .2s,color .2s}
.btn-light{background:#fff;color:var(--navy-900)}.btn-light:hover{background:var(--sky)}
.btn-brand{background:var(--brand);color:#fff}.btn-brand:hover{background:var(--navy-800)}
.util{background:var(--navy-950);color:#B9C6D6;font-size:var(--step--1)}
.util .wrap{display:flex;justify-content:space-between;align-items:center;min-height:40px;gap:24px}
.util nav{display:flex;gap:26px}.util a:hover{color:#fff}
header.site{background:#fff;border-bottom:1px solid var(--rule);position:relative;z-index:5}
header.site .wrap{display:flex;align-items:center;justify-content:space-between;height:92px;gap:32px}
.lockup{display:flex;flex-direction:column;gap:5px}
.lockup .mark{font-family:var(--serif);font-weight:600;font-size:25px;letter-spacing:.1em;line-height:1;color:var(--navy-900);text-transform:uppercase}
.lockup .names{font-size:11px;letter-spacing:.04em;color:var(--ink-2);border-top:1px solid var(--navy-900);padding-top:6px}
.lockup img{max-height:56px;width:auto}
.mainnav{display:flex;align-items:center;gap:34px;font-size:var(--step-0);font-weight:500}
.mainnav a:not(.btn){position:relative;padding:6px 0}
.mainnav a:not(.btn)::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1.5px;background:var(--brand);transform:scaleX(0);transform-origin:left;transition:transform .25s}
.mainnav a:not(.btn):hover::after{transform:scaleX(1)}
.hero{background:var(--navy-900);color:#fff;position:relative;overflow:hidden}
.hero::before{content:"";position:absolute;inset:0;background:radial-gradient(70% 90% at 78% 40%,#24507F 0%,rgba(36,80,127,0) 70%);pointer-events:none}
.hero .wrap{position:relative;display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:40px;align-items:end;min-height:620px}
.hero-copy{padding:96px 0 92px;align-self:center}
.hero .consult{color:#fff;font-size:15px;display:flex;align-items:center;gap:14px;letter-spacing:.04em}
.hero .consult::before{content:"";width:28px;height:1px;background:#9FB7D1}
.hero h1{font-size:var(--step-6);margin:26px 0;font-weight:500;letter-spacing:-.02em;text-wrap:balance}
.hero p.lede{font-size:var(--step-2);line-height:1.55;color:#D3DDE8;max-width:30em}
.hero .ctas{display:flex;align-items:center;gap:28px;margin-top:40px;flex-wrap:wrap}
.hero .phone{font-weight:600;border-bottom:1px solid rgba(255,255,255,.4);padding-bottom:3px}
.hero .phone small{display:block;font-weight:400;font-size:var(--step--1);color:#9FB7D1}
.partners{align-self:center;padding:72px 0}
.partners .tag{display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid rgba(255,255,255,.18);padding-bottom:14px;margin-bottom:22px;font-size:var(--step--1);color:#9FB7D1}
.partners .tag b{font-family:var(--serif);font-weight:500;font-size:20px;color:#fff}
.pgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.pgrid .ph{aspect-ratio:36/43;background:linear-gradient(180deg,#24507F 0%,#16365D 100%);overflow:hidden}
.pgrid .ph img{width:100%;height:100%;object-fit:cover;object-position:50% 20%;-webkit-mask-image:linear-gradient(#000 80%,transparent);mask-image:linear-gradient(#000 80%,transparent)}
.pgrid figcaption{font-size:13px;line-height:1.35;color:#fff;margin-top:9px;font-weight:500}
.pgrid figcaption span{display:block;color:#9FB7D1;font-weight:400;font-size:12px}
.pgrid .more{display:flex;flex-direction:column;justify-content:flex-end;aspect-ratio:36/43;border:1px solid rgba(255,255,255,.28);padding:16px;font-family:var(--serif);font-size:19px;line-height:1.25;color:#fff;transition:background-color .2s}
.pgrid .more:hover{background:rgba(255,255,255,.06)}.pgrid .more .arrow{margin-top:12px}
.hero-photo{align-self:stretch;position:relative;margin:56px 0;min-height:420px;background:var(--navy-800)}
.hero-photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hero-card{align-self:center;margin:72px 0;border:1px solid rgba(255,255,255,.22);padding:40px;max-width:440px;justify-self:end;width:100%}
.hero-card dt{font-size:var(--step--1);color:#9FB7D1;margin-top:18px}.hero-card dt:first-child{margin-top:0}
.hero-card dd{font-family:var(--serif);font-size:22px;line-height:1.35}
.record{background:var(--stone)}
.record .wrap{display:grid;grid-template-columns:repeat(var(--n),1fr);border-left:1px solid var(--stone-2)}
.record .item{padding:44px 32px 40px;border-right:1px solid var(--stone-2)}
.record .num{font-family:var(--serif);font-size:44px;font-weight:500;line-height:1;color:var(--navy-900);letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.record .what{margin-top:14px;font-size:var(--step-0);line-height:1.5}
.fine{font-size:12px;color:var(--ink-2)}
.section{padding:120px 0}
.head{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:40px;align-items:end;margin-bottom:56px}
.head h2{font-size:var(--step-5);color:var(--navy-900);text-wrap:balance}
.head p{color:var(--ink-2);max-width:34em;justify-self:end}
.doors{display:grid;grid-template-columns:repeat(var(--n),1fr);gap:28px}
.door{background:#fff;border:1px solid var(--rule);display:flex;flex-direction:column;transition:border-color .2s}
.door:hover{border-color:var(--navy-700)}
.door .ph{aspect-ratio:3/2;overflow:hidden;background:var(--navy-900)}
.door .ph img{width:100%;height:100%;object-fit:cover}
.door .body{padding:30px 30px 26px;display:flex;flex-direction:column;flex:1}
.door h3{font-size:var(--step-3);color:var(--navy-900);margin-bottom:18px}
.door ul,.svc-cols ul{list-style:none;border-top:1px solid var(--rule)}
.door li a,.svc-cols li a{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:12px 0;border-bottom:1px solid var(--rule);font-size:var(--step-0)}
.door li a:hover,.svc-cols li a:hover{color:var(--brand)}
.door li a .arrow,.svc-cols li a .arrow{opacity:.35;flex:none}
.svc-cols{display:grid;grid-template-columns:repeat(var(--n),1fr);gap:0 40px}
.people{display:grid;grid-template-columns:repeat(5,1fr);gap:36px 24px}
.person .tile{aspect-ratio:36/43;background:linear-gradient(180deg,#E9EEF4 0%,#D3DCE7 100%);overflow:hidden;position:relative}
.person .tile img{width:100%;height:100%;object-fit:cover;object-position:50% 20%;-webkit-mask-image:linear-gradient(#000 82%,transparent 100%);mask-image:linear-gradient(#000 82%,transparent 100%)}
.person .mono{position:absolute;inset:0;display:grid;place-items:center;font-family:var(--serif);font-size:44px;color:var(--navy-700);opacity:.55}
.person b{display:block;font-family:var(--serif);font-weight:600;font-size:19px;color:var(--navy-900);margin-top:14px;line-height:1.25}
.person span{font-size:var(--step--1);color:var(--ink-2)}
.words{background:var(--stone)}
.words .grid{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:72px;align-items:start}
.words h2{font-size:var(--step-5);color:var(--navy-900);margin-bottom:36px}
.words blockquote{font-family:var(--serif);font-size:var(--step-4);line-height:1.3;color:var(--navy-900);font-weight:400;text-indent:-.42em}
.words cite{display:block;margin-top:26px;font-style:normal;font-size:var(--step-0);color:var(--ink-2)}
.quote2{border-left:1px solid var(--brand);padding-left:28px;margin-top:8px}
.quote2+.quote2{margin-top:40px}
.quote2 p{font-family:var(--serif);font-size:20px;line-height:1.45}
.visit{position:relative;color:#fff;background:var(--navy-900)}
.visit .bg{position:absolute;inset:0;background-position:center 40%;background-size:cover}
.visit .bg::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,22,39,.94) 0%,rgba(8,22,39,.82) 42%,rgba(8,22,39,.15) 75%)}
.visit .wrap{position:relative;padding-top:120px;padding-bottom:120px}
.visit .eyebrow{color:#9FB7D1}
.visit h2{font-size:var(--step-5);font-weight:500;max-width:13em;margin-top:20px;text-wrap:balance}
.visit .cols{display:grid;grid-template-columns:repeat(3,minmax(0,240px));gap:40px;margin:44px 0}
.visit dt{font-size:var(--step--1);color:#9FB7D1;margin-bottom:6px}
.visit dd{font-size:var(--step-1);line-height:1.5}
footer{background:var(--navy-950);color:#93A3B6;font-size:var(--step--1)}
footer .wrap{display:flex;justify-content:space-between;gap:24px;padding-top:32px;padding-bottom:32px;flex-wrap:wrap}
footer .lockup .mark{color:#fff;font-size:20px}footer .lockup .names{color:#93A3B6;border-color:#3A4D63}
@media (max-width:1080px){
  .mainnav a:not(.btn){display:none}
  .hero .wrap{grid-template-columns:1fr;min-height:0}
  .hero-copy{padding:72px 0 8px}.partners{padding:24px 0 72px}.hero-photo{margin:24px 0 64px;min-height:300px}.hero-card{justify-self:start;margin:24px 0 72px}
  .record .wrap{grid-template-columns:repeat(2,1fr)}.record .item:nth-child(-n+2){border-bottom:1px solid var(--stone-2)}
  .head{grid-template-columns:1fr}.head p{justify-self:start}
  .doors{grid-template-columns:1fr 1fr}.svc-cols{grid-template-columns:1fr 1fr}
  .people{grid-template-columns:repeat(3,1fr)}.words .grid{grid-template-columns:1fr;gap:48px}
}
@media (max-width:640px){
  .util .addr{display:none}.util nav a:not(:last-child){display:none}
  header.site .wrap{height:76px}.lockup .mark{font-size:20px}.lockup .names{font-size:9px}
  .mainnav .btn{padding:11px 14px;font-size:13px}
  .pgrid{gap:8px}.pgrid figcaption{font-size:11px}.pgrid figcaption span{display:none}.pgrid .more{font-size:13px;padding:8px}
  .record .wrap{grid-template-columns:1fr;border-left:0}.record .item{border-right:0;padding:28px 4px;border-bottom:1px solid var(--stone-2)}
  .section{padding:80px 0}.doors,.svc-cols{grid-template-columns:1fr}
  .people{grid-template-columns:1fr 1fr;gap:28px 16px}.person b{font-size:17px}
  .visit .cols{grid-template-columns:1fr;gap:22px}
  .visit .bg::after{background:linear-gradient(180deg,rgba(8,22,39,.88),rgba(8,22,39,.94))}
}`;

const lockup = (c: SiteContent, footer = false) =>
  // A typographic lockup, not their old logo file: old-site logos are usually low-resolution and set on the wrong background.
  `<${footer ? "span" : 'a href="#top"'} class="lockup"${footer ? "" : ` aria-label="${t(c.name)}, home"`}><span class="mark">${t(c.name)}</span><span class="names">${t(c.descriptor)}</span></${footer ? "span" : "a"}>`;

export function renderCivic(c: SiteContent) {
  const W = c.words;
  const withPhotos = c.team.filter((m) => m.photo);
  const heroSide = withPhotos.length >= 4
    ? `<div class="partners" aria-label="${t(W.team)}"><div class="tag"><b>${t(W.team)}</b>${c.team.length > 7 ? `<span>${Math.min(7, withPhotos.length)} of ${c.team.length}</span>` : ""}</div><div class="pgrid">
        ${withPhotos.slice(0, 7).map((m) => `<figure><div class="ph"><img src="${esc(m.photo)}" alt="" width="360" height="430"></div><figcaption>${t(m.name)}<span>${t(m.role)}</span></figcaption></figure>`).join("")}
        <a class="more" href="#team">${c.team.length > 7 ? `Meet all ${c.team.length}` : "Meet the team"}${arrow}</a></div></div>`
    : c.photos[0]
      ? `<div class="hero-photo"><img src="${esc(c.photos[0].src)}" alt="${t(c.photos[0].alt)}" fetchpriority="high"></div>`
      : `<dl class="hero-card">${c.address ? `<dt>Office</dt><dd>${t(c.address.line1)}<br>${t(c.address.line2)}</dd>` : ""}${c.phone ? `<dt>Call</dt><dd>${t(c.phone.display)}</dd>` : ""}${c.spanish ? "<dt>Languages</dt><dd>English and Spanish</dd>" : ""}</dl>`;

  const stats = c.stats.length >= 2
    ? `<section data-review="RESULTS" class="record" aria-label="Selected results"><div class="wrap" style="--n:${c.stats.length}">${c.stats.map((s) => `<div class="item"><div class="num">${t(s.value)}</div><div class="what">${t(s.label)}</div></div>`).join("")}</div></section>
       ${c.law ? `<div class="wrap fine" style="padding-top:12px">Prior results do not guarantee a similar outcome.</div>` : ""}`
    : "";

  const doorPhotos = c.photos.slice(1);
  const services = c.doors.length
    ? `<div class="doors" style="--n:${c.doors.length}">${c.doors.map((d, i) => `<article class="door">${doorPhotos[i] ? `<div class="ph"><img src="${esc(doorPhotos[i].src)}" alt="${t(doorPhotos[i].alt)}" loading="lazy" width="600" height="400"></div>` : ""}<div class="body"><h3>${t(d.title)}</h3><ul>${d.items.map((s) => `<li><a href="#contact">${t(s.name)} ${arrow}</a></li>`).join("")}</ul></div></article>`).join("")}</div>`
    : `<div class="svc-cols" style="--n:${Math.min(3, Math.ceil(c.services.length / 5))}">${columns(c.services.slice(0, 18), Math.min(3, Math.ceil(c.services.length / 5))).map((col) => `<ul>${col.map((s) => `<li><a href="#contact">${t(s.name)} ${arrow}</a></li>`).join("")}</ul>`).join("")}</div>`;

  const [q1, ...qs] = c.testimonials;
  const visitPhoto = c.photos[c.photos.length > 1 ? c.photos.length - 1 : 0];

  return `${head(c, css(c))}
<a class="skip" href="#main">Skip to content</a>
<div class="util"><div class="wrap">
  <span class="addr">${c.address ? `${t(c.address.line1)}, ${t(c.address.line2)}` : t(c.descriptor)}</span>
  <nav aria-label="Quick links">${c.spanish ? `<a href="#contact">Se habla español</a>` : ""}${c.payments ? `<a href="${esc(c.payments.url)}">${t(c.payments.label)}</a>` : ""}${c.phone ? `<a href="${c.phone.href}">${t(c.phone.display)}</a>` : ""}</nav>
</div></div>
<header class="site" id="top"><div class="wrap">
  ${lockup(c)}
  <nav class="mainnav" aria-label="Main">
    ${c.services.length ? `<a href="#services">${t(W.services)}</a>` : ""}${c.team.length ? `<a href="#team">${t(W.team)}</a>` : ""}${c.testimonials.length ? `<a href="#words">Testimonials</a>` : ""}
    <a class="btn btn-brand" href="#contact">${t(c.offer.cta)}</a>
  </nav>
</div></header>
<main id="main">
<section data-review="HERO" class="hero"><div class="wrap">
  <div class="hero-copy">
    ${c.phone ? `<a class="consult" href="${c.phone.href}">${t(c.offer.line)}: <span style="white-space:nowrap">${t(c.phone.display)}</span></a>` : ""}
    <h1>${t(c.hero.headline)}</h1>
    ${c.hero.lede ? `<p class="lede">${t(c.hero.lede)}</p>` : ""}
    <div class="ctas">
      <a class="btn btn-light" href="#contact">${t(c.offer.cta)} ${arrow}</a>
      ${c.phone ? `<a class="phone" href="${c.phone.href}">${t(c.phone.display)}${c.offer.note ? `<small>${t(c.offer.note)}</small>` : ""}</a>` : ""}
    </div>
  </div>
  ${heroSide}
</div></section>
${stats}
${c.services.length ? `<section data-review="SERVICES" class="section" id="services"><div class="wrap">
  <div class="head"><h2>${t(W.services)}.</h2>${c.intro ? `<p>${t(c.intro)}</p>` : ""}</div>
  ${services}
</div></section>` : ""}
${c.team.length ? `<section data-review="TEAM" class="section" id="team" style="padding-top:${c.services.length ? 0 : 120}px"><div class="wrap">
  <div class="head"><h2>${t(W.team)}.</h2></div>
  <div class="people">${c.team.map((m) => `<div class="person"><div class="tile">${m.photo ? `<img src="${esc(m.photo)}" alt="" loading="lazy" width="360" height="430">` : `<span class="mono" aria-hidden="true">${esc(m.initials)}</span>`}</div><b>${t(m.name)}</b><span>${t(m.role)}</span></div>`).join("")}</div>
</div></section>` : ""}
${q1 ? `<section data-review="TESTIMONIALS" class="section words" id="words"><div class="wrap grid">
  <div><h2>Testimonials.</h2><blockquote>“${t(q1.quote)}”</blockquote><cite>${t(q1.author)}</cite></div>
  <div>${qs.slice(0, 2).map((q) => `<div class="quote2"><p>“${t(q.quote)}”</p><cite>${t(q.author)}</cite></div>`).join("")}</div>
</div></section>` : ""}
<section data-review="CONTACT" class="visit" id="contact">
  ${visitPhoto ? `<div class="bg" role="img" aria-label="${t(visitPhoto.alt)}" style="background-image:url('${esc(visitPhoto.src)}')"></div>` : ""}
  <div class="wrap">
    ${c.offer.has ? `<div class="eyebrow">${t(c.offer.label)}</div>` : ""}
    <h2>${t(c.offer.note ?? `${W.contact}.`)}</h2>
    <dl class="cols">
      ${c.address ? `<div><dt>Address</dt><dd><a href="${esc(c.address.mapsUrl)}">${t(c.address.line1)}<br>${t(c.address.line2)}</a></dd></div>` : ""}
      ${c.phone ? `<div><dt>Call</dt><dd><a href="${c.phone.href}">${t(c.phone.display)}</a>${c.fax ? `<br>Fax ${t(c.fax)}` : ""}</dd></div>` : ""}
      ${c.email ? `<div><dt>Email</dt><dd><a href="mailto:${esc(c.email)}">${t(c.email)}</a></dd></div>` : c.spanish ? `<div><dt>Languages</dt><dd>English<br>Se habla español</dd></div>` : ""}
    </dl>
    <a class="btn btn-light" href="${c.phone?.href ?? "#contact"}">${t(c.offer.cta)} ${arrow}</a>
  </div>
</section>
</main>
<footer data-review="FOOTER"><div class="wrap">${lockup(c, true)}<span style="max-width:44em">${t(c.disclaimer ?? (c.law ? "Attorney advertising. Prior results do not guarantee a similar outcome." : `© ${c.legalName}`))}</span></div></footer>
${tail}`;
}
