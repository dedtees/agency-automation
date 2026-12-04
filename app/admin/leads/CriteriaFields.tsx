// The "which businesses count" fields, shared by the quick search and the schedule form.
// Read back with criteriaFromForm (src/intake/leadCriteria.ts).
import { CHAINS, PRICE_LEVELS } from "@/intake/leadCriteria";

export function CriteriaFields() {
  return (
    <details className="criteria" open>
      <summary>Which businesses count</summary>
      <div className="form-row">
        <label>Google rating
          <select name="minRating" defaultValue=""><option value="">Any</option>{[3, 3.5, 4, 4.5].map((r) => <option key={r} value={r}>{r}★ or better</option>)}</select>
        </label>
        <label>Reviews
          <select name="minReviews" defaultValue=""><option value="">Any</option>{[5, 10, 20, 50, 100].map((n) => <option key={n} value={n}>{n} or more</option>)}</select>
        </label>
        <label>Distance
          <select name="radiusMiles" defaultValue=""><option value="">In the town</option>{[3, 5, 10, 15, 25].map((n) => <option key={n} value={n}>Within {n} miles</option>)}</select>
        </label>
        <label>Price level
          <select name="minPriceLevel" defaultValue=""><option value="">Any</option>{[2, 3].map((n) => <option key={n} value={n}>{PRICE_LEVELS[n]} and up</option>)}</select>
        </label>
      </div>
      <div className="checks">
        <label><input type="checkbox" name="requirePhone" defaultChecked /> Has a phone number</label>
        <label><input type="checkbox" name="requireHours" /> Lists opening hours</label>
        <label title={CHAINS.join(", ")}><input type="checkbox" name="skipChains" defaultChecked /> Skip chains and franchises</label>
      </div>
      <label className="skip-names">Also skip names containing (comma or one per line)
        <textarea name="skipNames" rows={1} placeholder="Regal Nails, Pro Cuts" />
      </label>
      <p className="muted sm">Businesses whose only link is a booking page (Vagaro, Booksy, StyleSeat, GlossGenius…) or a social page count as having no website. Price level is missing for most small shops on Google; those are kept. Chains skipped: {CHAINS.slice(0, 6).join(", ")} and {CHAINS.length - 6} more.</p>
    </details>
  );
}
