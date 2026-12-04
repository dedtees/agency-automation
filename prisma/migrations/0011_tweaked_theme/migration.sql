-- A theme Eric changed by hand for a "minor tweaks" order: kept in the database,
-- because files written on Vercel don't last.
ALTER TABLE "TemplateDelivery" ADD COLUMN "packageName" TEXT;
ALTER TABLE "TemplateDelivery" ADD COLUMN "packageData" BYTEA;
