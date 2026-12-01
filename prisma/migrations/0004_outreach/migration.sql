-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "unsubscribedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "OutboundMessage" ADD COLUMN     "step" INTEGER;
