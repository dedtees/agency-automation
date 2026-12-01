// Leads Eric approved on the Leads page (services/leads.ts). The record is
// built there from the Google listing; this only validates it, keyed by place ID.
import { IntakeRecordSchema } from "../../core/types";
import type { IntakeSource } from "../types";

export const googlePlacesSource: IntakeSource = {
  id: "google_places",
  label: "Google Places lead",
  async load({ records = [] }) {
    const out = { records: [] as any[], rejected: [] as any[] };
    records.forEach((r: any, i) => {
      const p = IntakeRecordSchema.safeParse(r);
      p.success && p.data.externalId.startsWith("place:") ? out.records.push(p.data) : out.rejected.push({ row: i + 1, reason: p.success ? "externalId must be place:<id>" : p.error.message, raw: r });
    });
    return out;
  },
};
