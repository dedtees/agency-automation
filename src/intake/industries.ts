// Typical services by trade, for building a first draft site for a business
// that has no website to read. These are starting points the owner confirms,
// never claims: the profile flags them in toConfirm, and no offer ("free
// estimates") is ever invented for them.
export interface Trade { match: RegExp; label: string; services: string[] }

export const TRADES: Trade[] = [
  { match: /plumb/i, label: "Plumber", services: ["Leak repair", "Drain cleaning", "Water heaters", "Toilet and faucet repair", "Sump pumps", "Emergency service"] },
  { match: /electric/i, label: "Electrician", services: ["Panel upgrades", "Lighting and fixtures", "Outlets and wiring", "EV chargers", "Generators", "Troubleshooting"] },
  { match: /hvac|heating|air condition|furnace/i, label: "Heating and cooling", services: ["AC repair", "Furnace repair", "New system installs", "Maintenance plans", "Ductwork", "Heat pumps"] },
  { match: /roof/i, label: "Roofer", services: ["Roof repair", "Roof replacement", "Gutters", "Inspections", "Storm damage", "Skylights"] },
  { match: /landscap|lawn|garden|tree/i, label: "Landscaping", services: ["Lawn care", "Landscape design", "Mulch and planting", "Hardscaping", "Spring and fall cleanups", "Snow removal"] },
  { match: /clean|maid|janitor/i, label: "Cleaning", services: ["Home cleaning", "Deep cleaning", "Move-in and move-out", "Office cleaning", "Recurring service"] },
  { match: /paint/i, label: "Painter", services: ["Interior painting", "Exterior painting", "Cabinet painting", "Drywall repair", "Staining"] },
  { match: /contractor|remodel|construct|handyman|carpent/i, label: "Contractor", services: ["Kitchen remodeling", "Bathroom remodeling", "Additions", "Decks", "Repairs", "Basements"] },
  { match: /auto|car repair|mechanic|tire|body shop/i, label: "Auto repair", services: ["Brakes", "Oil changes", "Engine diagnostics", "Tires and alignment", "Inspections", "AC service"] },
  { match: /barber/i, label: "Barbershop", services: ["Haircuts", "Fades", "Beard trims", "Hot towel shaves", "Kids' cuts"] },
  { match: /salon|hair|beauty|nail|spa|lash|brow/i, label: "Salon", services: ["Haircuts and styling", "Color", "Blowouts", "Treatments", "Nails", "Bridal and events"] },
  { match: /restaurant|pizza|diner|grill|cafe|coffee|bakery|deli|bistro|kitchen|taqueria|food/i, label: "Restaurant", services: ["Menu", "Takeout", "Catering", "Private events", "Gift cards"] },
  { match: /dent/i, label: "Dentist", services: ["Cleanings and exams", "Fillings", "Crowns", "Whitening", "Implants", "Emergency visits"] },
  { match: /chiropract|physical therap|massage/i, label: "Wellness", services: ["Initial evaluation", "Adjustments", "Massage therapy", "Rehab", "Sports injuries"] },
  { match: /gym|fitness|yoga|pilates|martial|boxing/i, label: "Fitness studio", services: ["Classes", "Personal training", "Memberships", "Intro sessions", "Schedule"] },
  { match: /pet|groom|veterin|dog/i, label: "Pet care", services: ["Grooming", "Bathing", "Nail trims", "Daycare", "Boarding"] },
  { match: /account|tax|bookkeep|cpa/i, label: "Accountant", services: ["Tax preparation", "Bookkeeping", "Payroll", "Business advisory", "IRS issues"] },
  { match: /law|attorney|legal/i, label: "Law firm", services: ["Consultations", "Personal injury", "Family law", "Real estate", "Wills and estates"] },
  { match: /photograph/i, label: "Photographer", services: ["Portraits", "Weddings", "Events", "Headshots", "Product photos"] },
  { match: /mov(er|ing)/i, label: "Movers", services: ["Local moves", "Long-distance moves", "Packing", "Storage", "Commercial moves"] },
  { match: /pest|extermin/i, label: "Pest control", services: ["Inspections", "Termites", "Rodents", "Bed bugs", "Ongoing protection"] },
  { match: /lock/i, label: "Locksmith", services: ["Lockouts", "Rekeying", "Lock installs", "Car keys", "Safes"] },
];

/** The closest trade for a Google category or the industry Eric searched for. */
export function tradeFor(...hints: (string | undefined)[]): Trade | undefined {
  const text = hints.filter(Boolean).join(" ");
  return TRADES.find((t) => t.match.test(text));
}
