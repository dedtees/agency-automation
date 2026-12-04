// Draft privacy policy for Eric to approve. Plain language, matching what the app actually does.
import { getConfig } from "@/core/config";
import { LegalPage } from "../legal/LegalPage";

// Reads the agency name and address at request time, so a settings change needs no rebuild.
export const dynamic = "force-dynamic";
export const metadata = { title: "Privacy policy" };

export default function Privacy() {
  const name = getConfig().agencyName;
  return (
    <LegalPage title="Privacy policy">
      <p>{name} (&ldquo;we&rdquo;) designs websites for local businesses. This page explains what information we collect, why, and what you can ask us to do with it.</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Public business information</strong>, such as your business name, address, phone number, opening hours and category, from your public Google Business listing and your current website if you have one. We use it to design website options for you.</li>
        <li><strong>Contact details</strong> you or a referrer give us, such as your name and email address.</li>
        <li><strong>Your feedback</strong> on the designs in your private preview, and when you opened it.</li>
        <li><strong>Order details</strong> when you buy: what you bought and when. Card payments are handled by Stripe; we never see or store your card number.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To prepare and show you website designs, and to follow up about them.</li>
        <li>To deliver what you buy, send receipts and provide support.</li>
        <li>To keep our records and meet legal and tax obligations.</li>
      </ul>
      <p>We don&apos;t sell your information, and we don&apos;t share it except with the services that help us run the business (hosting, email, payments) and only for that purpose.</p>

      <h2>Emails</h2>
      <p>Every marketing email we send has an unsubscribe link. Once you unsubscribe, we stop.</p>

      <h2>How long we keep it</h2>
      <p>Google listing details for businesses we haven&apos;t worked with are deleted after 30 days. Private preview links expire after a few weeks. Order records are kept as long as the law requires.</p>

      <h2>Your choices</h2>
      <p>You can ask us to see, correct or delete the information we hold about you, or to stop contacting you, by emailing us at the address below.</p>
    </LegalPage>
  );
}
