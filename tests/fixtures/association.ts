// A county bar association's site, built on a membership platform the way
// many are: opaque page addresses, no <h1>, the menu is the list of offerings,
// and the officers are a text roster. All names are made up.
export const assoc = {
  home: `<!doctype html><html><head><title>Example County Bar Association</title></head><body>
    <div id="hdr"><a href="/"><img src="/img/logo.png" alt="ECBA"></a><a href="https://www.facebook.com/examplebar">f</a></div>
    <div id="nav"><ul class="menu">
      <li><a href="/">Home</a></li>
      <li><a href="/page/AboutECBA">About ECBA</a><ul><li><a href="/page/177">Executive Committee</a></li><li><a href="/page/BoardofTrustees">Board of Trustees</a></li></ul></li>
      <li><a href="/page/BarMembership2">Membership</a></li>
      <li><a href="/events/event_list.asp">Calendar</a></li>
      <li><a href="https://cle.example.org/">24/7 CLE</a></li>
      <li><a href="/?page=Newsletter">Newsletter</a></li>
      <li><a href="https://ecba.lawyer.example/">Find a Lawyer</a><ul><li><a href="https://ecba.lawyer.example/">In NJ</a></li><li><a href="http://lrs.example.org/">Outside NJ</a></li></ul></li>
      <li><a href="http://www.ecbf.example.org">Bar Foundation</a></li>
    </ul></div>
    <div id="content"><h3>Bar Sponsors</h3>
    <p>The Example County Bar Association has served the lawyers and residents of Example County since 1897, offering continuing legal education, a lawyer referral service and a community for its members.</p></div>
    <div id="footer"><p>Example County Bar Association, 87 Main Street, Suite 2, Springfield, NJ 08901 | Phone: (732) 555-0199 | <a href="mailto:info@ecba.example">info@ecba.example</a></p></div>
  </body></html>`,
  committee: `<html><head><title>Executive Committee - Example County Bar Association</title></head><body><div id="content"><table>
    <tr><td>President: Jane Q. Doe</td></tr><tr><td>President-Elect: Robert Lin</td></tr>
    <tr><td>Treasurer: Alicia Gomez</td></tr><tr><td>Secretary: Samuel T. Park</td></tr></table></div></body></html>`,
};
export const assocPages = () => [
  { url: "https://ecba.example/", html: assoc.home },
  { url: "https://ecba.example/page/177", html: assoc.committee },
];
