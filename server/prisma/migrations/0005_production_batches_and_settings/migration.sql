-- CreateEnum
CREATE TYPE "ProductionMode" AS ENUM ('SIMPLE', 'RECIPE');

-- CreateEnum
CREATE TYPE "ProductionBatchStatus" AS ENUM ('DRAFT', 'COMPLETED', 'EXPIRED', 'DEPLETED', 'CORRECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "StockMovementType" ADD VALUE 'PRODUCTION_IN';
ALTER TYPE "StockMovementType" ADD VALUE 'PRODUCTION_OUT';
ALTER TYPE "StockMovementType" ADD VALUE 'PRODUCTION_WASTE';

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "allowInsufficientStockOverride" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "cashierMaxDiscountPct" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "enabledPaymentMethods" JSONB NOT NULL DEFAULT '["CASH","CARD","JAZZCASH","EASYPAISA","BANK_TRANSFER","OTHER"]',
ADD COLUMN     "productionEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "receiptWidth" TEXT NOT NULL DEFAULT '80mm';

-- CreateTable
CREATE TABLE "ProductionSequence" (
    "branchId" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductionSequence_pkey" PRIMARY KEY ("branchId")
);

-- CreateTable
CREATE TABLE "ProductionRecipe" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "outputInventoryItemId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "expectedYield" DECIMAL(14,4) NOT NULL,
    "outputUnit" "MeasurementUnit" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionRecipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionRecipeItem" (
    "id" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit" "MeasurementUnit" NOT NULL,

    CONSTRAINT "ProductionRecipeItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionBatch" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "outputInventoryItemId" TEXT NOT NULL,
    "recipeId" TEXT,
    "batchNumber" TEXT NOT NULL,
    "mode" "ProductionMode" NOT NULL DEFAULT 'SIMPLE',
    "status" "ProductionBatchStatus" NOT NULL DEFAULT 'DRAFT',
    "expectedYield" DECIMAL(14,4),
    "producedQty" DECIMAL(14,4) NOT NULL,
    "remainingQty" DECIMAL(14,4) NOT NULL,
    "wastedQty" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "unit" "MeasurementUnit" NOT NULL,
    "totalCostPaisa" INTEGER,
    "unitCostPaisa" INTEGER,
    "producedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiryDate" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "correctedFromId" TEXT,
    "notes" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionBatchIngredient" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit" "MeasurementUnit" NOT NULL,
    "normalizedQty" DECIMAL(14,4) NOT NULL,
    "unitCostPaisa" INTEGER,

    CONSTRAINT "ProductionBatchIngredient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductionRecipe_outputInventoryItemId_key" ON "ProductionRecipe"("outputInventoryItemId");

-- CreateIndex
CREATE INDEX "ProductionRecipe_businessId_idx" ON "ProductionRecipe"("businessId");

-- CreateIndex
CREATE INDEX "ProductionRecipeItem_recipeId_idx" ON "ProductionRecipeItem"("recipeId");

-- CreateIndex
CREATE INDEX "ProductionBatch_businessId_branchId_outputInventoryItemId_s_idx" ON "ProductionBatch"("businessId", "branchId", "outputInventoryItemId", "status");

-- CreateIndex
CREATE INDEX "ProductionBatch_expiryDate_idx" ON "ProductionBatch"("expiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionBatch_branchId_batchNumber_key" ON "ProductionBatch"("branchId", "batchNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionBatch_businessId_idempotencyKey_key" ON "ProductionBatch"("businessId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "ProductionBatchIngredient_batchId_idx" ON "ProductionBatchIngredient"("batchId");

-- AddForeignKey
ALTER TABLE "ProductionSequence" ADD CONSTRAINT "ProductionSequence_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionRecipe" ADD CONSTRAINT "ProductionRecipe_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionRecipeItem" ADD CONSTRAINT "ProductionRecipeItem_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "ProductionRecipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionBatch" ADD CONSTRAINT "ProductionBatch_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionBatch" ADD CONSTRAINT "ProductionBatch_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionBatch" ADD CONSTRAINT "ProductionBatch_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "ProductionRecipe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionBatchIngredient" ADD CONSTRAINT "ProductionBatchIngredient_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ProductionBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
