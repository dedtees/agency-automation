// Runs at the end of every build (package.json "build"). When the concept
// directions change in code, a case study that is already loaded in the
// database keeps its old concepts; this regenerates them so the admin and the
// client portal show the current set without anyone clicking anything.
// Never fails the build: without a database, or on any error, it only warns.
export {};
if (!process.env.DATABASE_URL) {
  console.warn("[case-studies] DATABASE_URL is not set: skipping refresh.");
  process.exit(0);
}
process.env.DIRECT_URL ||= process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
try {
  const { db } = await import("../src/core/db");
  const { CASE_STUDIES, refreshCaseStudy } = await import("../src/services/caseStudy");
  for (const c of CASE_STUDIES) console.log(`[case-studies] ${JSON.stringify(await refreshCaseStudy(db, c.slug))}`);
  await db.$disconnect();
} catch (e) {
  console.warn(`[case-studies] refresh skipped: ${(e as Error).message}`);
}
