-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "addons" TEXT[] DEFAULT ARRAY[]::TEXT[];
