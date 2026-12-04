// Draft terms of sale and refund policy for Eric to approve.
import { getConfig } from "@/core/config";
import { LegalPage } from "../legal/LegalPage";

// Reads the agency name and address at request time, so a settings change needs no rebuild.
export const dynamic = "force-dynamic";
export const metadata = { title: "Terms and refunds" };

export default function Terms() {
  const { agencyName: name, hostedSiteOffer: hosted } = getConfig();
  return (
    <LegalPage title="Terms and refunds">
      <p>These terms apply when you buy a website design or service from {name} (&ldquo;we&rdquo;) through your private preview link.</p>

      <h2>The designs</h2>
      <p>The designs in your private preview are our work, shared with you so you can decide whether to buy. Once you&apos;ve paid, the website design and the content you gave us are yours to use for your business.</p>

      <h2>What you can buy</h2>
      <ul>
        <li><strong>WordPress theme.</strong> A download of the design as a WordPress theme, with your details filled in. You install and host it yourself. If you add installation, we install it on your WordPress site once you send us a login.</li>
        {hosted && <li><strong>Done-for-you launch.</strong> We set up your domain, hosting and website and put it live, usually within about a week. Hosting is billed monthly from your first payment.</li>}
        <li><strong>WordPress theme with minor tweaks.</strong> We make a few small changes you ask for (such as colors, wording, photos or the order of sections) and then send you the theme to install. Bigger changes are quoted separately.</li>
        <li><strong>Major changes.</strong> New features, extra pages or a bigger rework, priced by a written quote that we agree with you before we start.</li>
        <li><strong>Add-ons</strong> such as installation, Google Business Profile setup and SEO are described at checkout.</li>
      </ul>

      <h2>Payment</h2>
      <p>Prices are shown at checkout in US dollars. Payment is taken by card through Stripe. Monthly plans renew each month until you cancel.</p>

      <h2>Refunds</h2>
      <ul>
        <li><strong>WordPress theme:</strong> if it isn&apos;t right for you, ask within 14 days of purchase for a full refund.</li>
        <li><strong>Theme with minor tweaks:</strong> a full refund if you cancel before we start the changes. After that, we refund the tweaks part only if we haven&apos;t sent you the theme yet; the theme itself follows the 14-day rule above.</li>
        <li><strong>{hosted ? "Done-for-you launch and major changes:" : "Major changes:"}</strong> a full refund if you cancel before we start work. After that, we refund the part of the work not yet done.</li>
        <li><strong>Monthly hosting and care plans:</strong> cancel anytime and you won&apos;t be charged again. We don&apos;t refund part months.</li>
      </ul>
      <p>To ask for a refund or cancel, email us at the address below. Refunds go back to the card you paid with.</p>

      <h2>Your content</h2>
      <p>You confirm you have the right to use the business information, photos and text you give us. We may show the finished website in our portfolio unless you ask us not to.</p>

      <h2>Limits</h2>
      <p>We do our best to make your website work well, but we can&apos;t guarantee search rankings or business results. Our total responsibility for any claim is limited to the amount you paid us for the service in question.</p>

      <h2>Changes</h2>
      <p>We may update these terms. The version shown when you buy is the one that applies to that purchase.</p>
    </LegalPage>
  );
}
