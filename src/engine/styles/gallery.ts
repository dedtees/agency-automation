// House style "Gallery": dark and photographic, Caslon display type, quiet
// metal rules. Generalized from previews/sites/savo-schalk-gallery.
import { columns, esc, t, type SiteContent } from "../content";
import { baseCss, head, tail } from "./shared";

const css = `
@font-face{font-family:"Caslon Display";src:url(assets/fonts/caslon-display.woff2) format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:"Caslon Text";src:url(assets/fonts/caslon-text-italic.woff2) format("woff2");font-weight:400;font-style:italic;font-display:swap}
@font-face{font-family:"Hanken Grotesk";src:url(assets/fonts/hanken-grotesk.woff2) format("woff2");font-weight:100 900;font-display:swap}
:root{
  --ink:#0F1113;--ink-2:#17191C;--ink-3:#22252A;--line:#2E3238;
  --bone:#E9E5DD;--bone-2:#D9D3C8;--muted:#9A9DA2;--muted-2:#80838A;--text-dark:#1A1B1D;--focus:#B9A27A;
  --display:"Caslon Display","Times New Roman",serif;--italic:"Caslon Text",Georgia,serif;--sans:"Hanken Grotesk",system-ui,sans-serif;
  --wrap:1320px;--gut:clamp(20px,3.6vw,56px);
}
${baseCss}
html{color-scheme:dark}
body{background:var(--ink);color:var(--bone);font-family:var(--sans);font-size:16px;line-height:1.65}
.label{font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:var(--muted);font-weight:500}
.disp{font-family:var(--display);font-weight:400;letter-spacing:-.01em;line-height:1.04;text-wrap:balance}
.ul{background:linear-gradient(currentColor,currentColor) 0 100%/100% 1px no-repeat;padding-bottom:3px;transition:background-size .3s}
.ul:hover{background-size:0 1px}
header{position:absolute;top:0;left:0;right:0;z-index:10}
header .wrap{display:flex;justify-content:space-between;align-items:center;height:104px}
.mark{font-family:var(--display);font-size:30px;line-height:1}
.mark small{display:block;font-family:var(--sans);font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin-top:8px}
header nav{display:flex;gap:40px;font-size:13px;letter-spacing:.12em;text-transform:uppercase;font-weight:500}
header nav a{opacity:.85}header nav a:hover{opacity:1}
header .call{font-size:14px;letter-spacing:.02em;text-transform:none;opacity:1}
.hero{position:relative;min-height:820px;padding-top:160px;display:flex;align-items:flex-end;overflow:hidden;background:var(--ink)}
.hero .ph{position:absolute;top:0;right:0;bottom:0;width:64%;background-position:50% 40%;background-size:cover}
.hero .ph::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,var(--ink) 0%,rgba(15,17,19,.7) 32%,rgba(15,17,19,0) 66%),linear-gradient(0deg,var(--ink) 0%,rgba(15,17,19,.6) 22%,rgba(15,17,19,0) 45%)}
.hero.plain .glow{position:absolute;inset:0;background:radial-gradient(60% 70% at 80% 30%,#2A2D33 0%,rgba(15,17,19,0) 70%)}
.hero .wrap{position:relative;width:100%;padding-bottom:64px}
.hero .consult{display:inline-block;color:var(--bone);font-size:14px;letter-spacing:.12em}
.hero h1{font-size:clamp(48px,7vw,104px);max-width:10em;margin:22px 0 34px}
.hero p{max-width:31em;font-size:18px;color:#C4C1BA}
.cta{display:inline-flex;align-items:center;gap:14px;border:1px solid var(--bone);padding:18px 26px;font-size:13px;letter-spacing:.14em;text-transform:uppercase;font-weight:600;transition:background-color .25s,color .25s}
.cta:hover{background:var(--bone);color:var(--ink)}
.hero .cta{margin-top:34px}
.hero .row{display:grid;grid-template-columns:repeat(var(--n),1fr);border-top:1px solid var(--line);margin-top:88px}
.hero .row div{padding:22px 28px 0 0}
.hero .row b{display:block;font-family:var(--display);font-weight:400;font-size:30px;line-height:1.1}
.hero .row span{display:block;font-size:14px;color:var(--muted);margin-top:8px;max-width:26em}
.index{background:var(--bone);color:var(--text-dark);padding:140px 0 150px}
.index .top{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:64px;margin-bottom:72px}
.index h2,.partners h2,.feature h2{font-size:clamp(40px,4.4vw,64px)}
.index .top p{align-self:end;color:#4E4F52;max-width:30em}
.cols{display:grid;grid-template-columns:repeat(var(--n),1fr);gap:56px}
.cols h3{font-family:var(--sans);font-size:12px;letter-spacing:.14em;text-transform:uppercase;font-weight:600;color:#5F5D58;padding-bottom:16px;border-bottom:1px solid #1A1B1D;margin-bottom:8px}
.cols ul{list-style:none}
.cols li{padding:14px 0;border-bottom:1px solid #CFC8BC;font-family:var(--display);font-size:24px;line-height:1.2}
.results{padding:150px 0}
.results .grid{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:72px}
.results h2{font-size:clamp(40px,4.4vw,64px);position:sticky;top:60px}
.res{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:40px;padding:38px 0;border-top:1px solid var(--line)}
.res:last-of-type{border-bottom:1px solid var(--line)}
.res .n{font-family:var(--display);font-size:clamp(44px,5vw,72px);line-height:.95;font-variant-numeric:tabular-nums}
.res .d{color:#C4C1BA;align-self:center}
.partners{background:var(--ink-2);padding:130px 0 120px}
.partners .top{display:flex;justify-content:space-between;align-items:end;margin-bottom:56px;gap:40px}
.strip{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:16px}
.strip .pic{position:relative;background:var(--ink-3);aspect-ratio:36/43;overflow:hidden}
.strip img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 20%;-webkit-mask-image:linear-gradient(#000 78%,transparent);mask-image:linear-gradient(#000 78%,transparent);filter:brightness(.92) grayscale(.15)}
.strip .ini{position:absolute;inset:0;display:grid;place-items:center;font-family:var(--display);font-size:40px;color:var(--muted-2)}
.strip figcaption{font-size:14px;line-height:1.35;margin-top:14px}
.strip figcaption span{display:block;color:var(--muted);font-size:12px;margin-top:2px}
.feature{background:var(--bone);color:var(--text-dark);padding:140px 0}
.feature .label{color:#5F5D58}
.feature blockquote{font-family:var(--display);font-size:clamp(32px,4vw,60px);line-height:1.12;margin:30px 0 36px;text-indent:-.4em;max-width:18em}
.feature p{color:#4E4F52}
.contact{position:relative;padding:180px 0 150px;overflow:hidden}
.contact .ph{position:absolute;inset:0;background-position:center;background-size:cover;opacity:.5}
.contact .ph::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,var(--ink) 0%,rgba(15,17,19,.35) 45%,var(--ink) 100%)}
.contact .wrap{position:relative}
.contact h2{font-size:clamp(44px,6vw,88px);max-width:11em;margin-top:22px}
.contact dl{display:grid;grid-template-columns:repeat(var(--n),auto);justify-content:start;gap:72px;margin-top:64px;border-top:1px solid var(--line);padding-top:28px}
.contact dt{margin-bottom:10px}
.contact dd{font-size:17px;line-height:1.55}
.contact .cta{margin-top:56px}
footer{border-top:1px solid var(--line);font-size:13px;color:var(--muted-2)}
footer .wrap{display:flex;justify-content:space-between;gap:24px;padding-top:28px;padding-bottom:28px;flex-wrap:wrap}
@media (max-width:1080px){
  header nav a:not(.call){display:none}
  .hero{min-height:720px}.hero .ph{width:100%;opacity:.7}
  .hero .ph::after{background:linear-gradient(0deg,var(--ink) 0%,rgba(15,17,19,.6) 55%,rgba(15,17,19,.3) 100%)}
  .hero .row{grid-template-columns:1fr;margin-top:56px}.hero .row div{padding:18px 0;border-bottom:1px solid var(--line)}
  .index .top,.results .grid{grid-template-columns:1fr;gap:28px}.results h2{position:static}
  .cols{grid-template-columns:1fr;gap:48px}.strip{grid-template-columns:repeat(4,minmax(0,1fr))}
  .contact dl{grid-template-columns:1fr 1fr;gap:32px}
}
@media (max-width:640px){
  header .wrap{height:84px}.mark{font-size:24px}.hero{padding-top:120px}
  .index,.results,.partners,.feature{padding:88px 0}
  .res{grid-template-columns:1fr;gap:14px}.strip{grid-template-columns:repeat(2,minmax(0,1fr))}
  .partners .top{flex-direction:column;align-items:start}
  .contact{padding:110px 0 90px}.contact dl{grid-template-columns:1fr}
}`;

export function renderGallery(c: SiteContent) {
  const W = c.words;
  const heroPhoto = c.photos[0];
  const contactPhoto = c.photos[1];
  const stats = c.stats.slice(0, 3);
  const groups = c.doors.length ? c.doors : columns(c.services.slice(0, 18), Math.min(3, Math.max(1, Math.ceil(c.services.length / 5)))).map((items) => ({ title: "", items }));
  const strip = c.team.filter((m) => m.photo).length >= 2 ? c.team.slice(0, 7) : c.team.slice(0, 4);
  const q = c.testimonials[0];
  const facts = [
    c.address && `<div><dt class="label">Office</dt><dd><a href="${esc(c.address.mapsUrl)}">${t(c.address.line1)}<br>${t(c.address.line2)}</a></dd></div>`,
    c.phone && `<div><dt class="label">Telephone</dt><dd><a href="${c.phone.href}">${t(c.phone.display)}</a></dd></div>`,
    c.email && `<div><dt class="label">Email</dt><dd><a href="mailto:${esc(c.email)}">${t(c.email)}</a></dd></div>`,
    c.spanish && `<div><dt class="label">Languages</dt><dd>English, español</dd></div>`,
  ].filter(Boolean);

  return `${head(c, css, "#0F1113")}
<a class="skip" href="#main">Skip to content</a>
<header><div class="wrap">
  <a class="mark" href="#top" id="top">${t(c.name)}<small>${t(c.descriptor)}</small></a>
  <nav aria-label="Main">
    ${c.services.length ? `<a href="#services">${c.law ? "Practice" : "Services"}</a>` : ""}${stats.length >= 2 ? `<a href="#results">Results</a>` : ""}${c.team.length ? `<a href="#team">${c.law ? "People" : "Team"}</a>` : ""}<a href="#contact">Contact</a>
    ${c.phone ? `<a class="call ul" href="${c.phone.href}">${t(c.phone.display)}</a>` : ""}
  </nav>
</div></header>
<main id="main">
<section data-review="HERO" class="hero${heroPhoto ? "" : " plain"}">
  ${heroPhoto ? `<div class="ph" role="img" aria-label="${t(heroPhoto.alt)}" style="background-image:url('${esc(heroPhoto.src)}')"></div>` : `<div class="glow"></div>`}
  <div class="wrap">
    ${c.phone ? `<a class="label consult" href="${c.phone.href}">${t(c.offer.line)}: <span style="white-space:nowrap">${t(c.phone.display)}</span></a>` : ""}
    <h1 class="disp">${t(c.hero.headline)}</h1>
    ${c.hero.lede ? `<p>${t(c.hero.lede)}</p>` : ""}
    <a class="cta" href="#contact">${t(c.offer.cta)}</a>
    ${stats.length >= 2 ? `<div class="row" style="--n:${stats.length}">${stats.map((s) => `<div><b>${t(s.value)}</b><span>${t(s.label)}</span></div>`).join("")}</div>` : ""}
  </div>
</section>
${c.services.length ? `<section data-review="SERVICES" class="index" id="services"><div class="wrap">
  <div class="top"><h2 class="disp">${t(W.services)}.</h2>${c.intro ? `<p>${t(c.intro)}</p>` : ""}</div>
  <div class="cols" style="--n:${groups.length}">${groups.map((g) => `<div>${g.title ? `<h3>${t(g.title)}</h3>` : ""}<ul>${g.items.map((s) => `<li>${t(s.name)}</li>`).join("")}</ul></div>`).join("")}</div>
</div></section>` : ""}
${c.stats.length >= 2 ? `<section data-review="RESULTS" class="results" id="results"><div class="wrap grid">
  <div><h2 class="disp">Results.</h2></div>
  <div>${c.stats.map((s) => `<div class="res"><div class="n">${t(s.value)}</div><div class="d">${t(s.label)}</div></div>`).join("")}
  ${c.law ? `<p class="label" style="margin-top:22px;letter-spacing:.04em;text-transform:none;color:var(--muted-2)">Prior results do not guarantee a similar outcome.</p>` : ""}</div>
</div></section>` : ""}
${strip.length ? `<section data-review="TEAM" class="partners" id="team"><div class="wrap">
  <div class="top"><h2 class="disp">${t(W.team)}.</h2>${c.team.length > strip.length ? `<span class="label">${strip.length} of ${c.team.length}</span>` : ""}</div>
  <div class="strip" style="--n:${Math.max(4, strip.length)}">${strip.map((m) => `<figure><div class="pic">${m.photo ? `<img src="${esc(m.photo)}" alt="" loading="lazy" width="360" height="430">` : `<span class="ini" aria-hidden="true">${esc(m.initials)}</span>`}</div><figcaption>${t(m.name)}<span>${t(m.role)}</span></figcaption></figure>`).join("")}</div>
</div></section>` : ""}
${q ? `<section data-review="TESTIMONIALS" class="feature"><div class="wrap">
  <h2 class="label">Testimonials</h2>
  <blockquote>“${t(q.quote)}”</blockquote>
  <p>${t(q.author)}</p>
</div></section>` : ""}
<section data-review="CONTACT" class="contact" id="contact">
  ${contactPhoto ? `<div class="ph" role="img" aria-label="${t(contactPhoto.alt)}" style="background-image:url('${esc(contactPhoto.src)}')"></div>` : ""}
  <div class="wrap">
    ${c.offer.has ? `<div class="label">${t(c.offer.label)}</div>` : ""}
    <h2 class="disp">${t(c.offer.note ?? `${W.contact}.`)}</h2>
    ${facts.length ? `<dl style="--n:${facts.length}">${facts.join("")}</dl>` : ""}
    <a class="cta" href="${c.phone?.href ?? "#contact"}">${t(c.offer.cta)}</a>
  </div>
</section>
</main>
<footer data-review="FOOTER"><div class="wrap"><span>${t(c.legalName)}</span><span style="max-width:44em">${t(c.disclaimer ?? (c.law ? "Attorney advertising." : ""))}</span></div></footer>
${tail}`;
}
