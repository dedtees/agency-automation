// A small firm site, the way most of them are built.
export const firm = {
  home: `<!doctype html><html><head><title>Rivera &amp; Cole, LLC | Trenton Injury Lawyers</title>
    <meta name="description" content="Rivera & Cole represents injured people across Mercer County.">
    <meta name="theme-color" content="#7A1F2B">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"LegalService","name":"Rivera & Cole, LLC","telephone":"+1-609-555-0142","email":"office@riveracole.example","address":{"@type":"PostalAddress","streetAddress":"12 West State Street, Suite 4","addressLocality":"Trenton","addressRegion":"NJ","postalCode":"08608"}}</script>
    </head><body><header><a class="logo" href="/"><img src="/img/logo.png" alt="Rivera & Cole logo"></a>
    <nav><ul><li><a href="/about/">About</a></li><li><a href="/practice-areas/">Practice Areas</a><ul>
      <li><a href="/practice-areas/car-accidents/">Car Accidents</a></li><li><a href="/practice-areas/slip-and-fall/">Slip and Fall</a></li>
      <li><a href="/practice-areas/workers-compensation/">Workers' Compensation</a></li><li><a href="/practice-areas/wrongful-death/">Wrongful Death</a></li></ul></li>
      <li><a href="/attorneys/">Attorneys</a></li><li><a href="/contact/">Contact</a></li></ul></nav>
      <a class="btn" href="/contact/">Free Case Evaluation</a></header>
    <main><h1>INJURED? WE FIGHT FOR YOU.</h1>
    <p>For over twenty years Rivera &amp; Cole has stood up to insurance companies for injured workers and families in Mercer County, and we never charge a fee unless we win.</p>
    <img src="/wp-content/uploads/office-front.jpg" alt="Our office on West State Street" width="1600" height="900">
    <a href="/contact/">Free Case Evaluation</a><a href="tel:6095550142">(609) 555-0142</a>
    <blockquote>Ms. Rivera got me back on my feet after my accident and kept me informed every step of the way.<cite>— Dana P.</cite></blockquote>
    <p>Se habla español</p></main>
    <footer><p>Attorney advertising. Prior results do not guarantee a similar outcome.</p></footer></body></html>`,
  attorneys: `<html><body><main><h1>Our Attorneys</h1>
    <div class="member"><img src="/wp-content/uploads/maria-rivera.jpg" alt="Maria Rivera"><h3>Maria Rivera</h3><p>Founding Partner</p></div>
    <div class="member"><img src="/wp-content/uploads/tom-cole.jpg" alt=""><h3>Thomas J. Cole</h3><p>Partner</p></div>
    <div class="member"><img src="/wp-content/uploads/badge-superlawyers.png" alt="Super Lawyers"><h3>Super Lawyers 2025</h3></div>
    </main></body></html>`,
};
export const firmPages = () => [
  { url: "https://riveracole.example/", html: firm.home },
  { url: "https://riveracole.example/attorneys/", html: firm.attorneys },
];

