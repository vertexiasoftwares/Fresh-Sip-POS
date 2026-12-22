import { Router } from 'express'
import { z } from 'zod'
import {
  MeasurementUnit,
  Prisma,
  ProductionBatchStatus,
  ProductionMode,
  StockMovementType,
} from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hasBranchAccess, requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import {
  areUnitsCompatible,
  normalizeToBaseUnit,
  paisaToPkr,
  pkrToPaisa,
} from '../../lib/units.js'

const recipeItemSchema = z.object({
  inventoryItemId: z.string().min(1),
  quantity: z.number().positive(),
  unit: z.nativeEnum(MeasurementUnit),
})

const upsertProductionRecipeSchema = z.object({
  outputInventoryItemId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  expectedYield: z.number().positive(),
  outputUnit: z.nativeEnum(MeasurementUnit),
  items: z.array(recipeItemSchema).min(1),
})

const createBatchSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  branchId: z.string().optional(),
  outputInventoryItemId: z.string().min(1),
  mode: z.nativeEnum(ProductionMode).default('SIMPLE'),
  status: z.enum(['DRAFT', 'COMPLETED']).default('COMPLETED'),
  producedQty: z.number().positive(),
  unit: z.nativeEnum(MeasurementUnit),
  manualTotalCost: z.number().min(0).nullable().optional(),
  producedAt: z.string().datetime().optional(),
  expiryDate: z.string().datetime().nullable().optional(),
  notes: z.string().trim().max(300).optional(),
  ingredients: z.array(recipeItemSchema).optional(),
})

const wasteSchema = z.object({
  quantity: z.number().positive(),
  unit: z.nativeEnum(MeasurementUnit),
  reason: z.string().trim().min(2).max(250),
})

export const productionRouter = Router()

productionRouter.use(requireAuth)

async function generateBatchNumber(tx: Prisma.TransactionClient, branchId: string) {
  const seq = await tx.productionSequence.upsert({
    where: { branchId },
    update: { lastSeq: { increment: 1 } },
    create: { branchId, lastSeq: 1 },
  })
  return `BATCH-${String(seq.lastSeq).padStart(4, '0')}`
}

function serializeBatch(b: any) {
  const producedQty = Number(b.producedQty)
  const remainingQty = Number(b.remainingQty)
  const wastedQty = Number(b.wastedQty || 0)
  return {
    ...b,
    expectedYield: b.expectedYield ? Number(b.expectedYield) : null,
    producedQty,
    remainingQty,
    wastedQty,
    consumedQty: Number(Math.max(0, producedQty - remainingQty - wastedQty).toFixed(4)),
    totalCost: b.totalCostPaisa !== null && b.totalCostPaisa !== undefined ? paisaToPkr(b.totalCostPaisa) : null,
    unitCost: b.unitCostPaisa !== null && b.unitCostPaisa !== undefined ? paisaToPkr(b.unitCostPaisa) : null,
    ingredients: (b.ingredients || []).map((i: any) => ({
      ...i,
      quantity: Number(i.quantity),
      normalizedQty: Number(i.normalizedQty),
      unitCost: i.unitCostPaisa !== null && i.unitCostPaisa !== undefined ? paisaToPkr(i.unitCostPaisa) : null,
    })),
  }
}

productionRouter.get('/recipes', async (req, res, next) => {
  try {
    const auth = req.auth!
    const recipes = await prisma.productionRecipe.findMany({
      where: { businessId: auth.businessId, isActive: true },
      include: { items: true },
      orderBy: { name: 'asc' },
    })

    res.json({
      recipes: recipes.map((r) => ({
        ...r,
        expectedYield: Number(r.expectedYield),
        items: r.items.map((i) => ({ ...i, quantity: Number(i.quantity) })),
      })),
    })
  } catch (err) {
    next(err)
  }
})

productionRouter.put(
  '/recipes',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(upsertProductionRecipeSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof upsertProductionRecipeSchema>

      const outInv = await prisma.inventoryItem.findFirst({
        where: { id: data.outputInventoryItemId, businessId: auth.businessId },
      })
      if (!outInv) {
        throw new AppError(404, 'INVENTORY_ITEM_NOT_FOUND', 'Output inventory item not found.')
      }
      if (!areUnitsCompatible(data.outputUnit, outInv.baseUnit)) {
        throw new AppError(400, 'INVALID_UNIT_CONVERSION', 'Output unit is incompatible with item base unit.')
      }

      const rawIds = [...new Set(data.items.map((i) => i.inventoryItemId))]
      const rawInvs = await prisma.inventoryItem.findMany({
        where: { id: { in: rawIds }, businessId: auth.businessId },
      })
      const rawMap = new Map(rawInvs.map((i) => [i.id, i]))
      for (const item of data.items) {
        const inv = rawMap.get(item.inventoryItemId)
        if (!inv) {
          throw new AppError(404, 'INVENTORY_ITEM_NOT_FOUND', 'Ingredient inventory item not found.')
        }
        if (!areUnitsCompatible(item.unit, inv.baseUnit)) {
          throw new AppError(
            400,
            'INVALID_UNIT_CONVERSION',
            `Unit ${item.unit} incompatible with ${inv.name} (${inv.baseUnit}).`
          )
        }
      }

      const recipe = await prisma.$transaction(async (tx) => {
        const existing = await tx.productionRecipe.findUnique({
          where: { outputInventoryItemId: outInv.id },
        })
        if (existing) {
          await tx.productionRecipeItem.deleteMany({ where: { recipeId: existing.id } })
          return tx.productionRecipe.update({
            where: { id: existing.id },
            data: {
              name: data.name,
              expectedYield: data.expectedYield,
              outputUnit: data.outputUnit,
              items: { create: data.items },
            },
            include: { items: true },
          })
        }
        return tx.productionRecipe.create({
          data: {
            businessId: auth.businessId,
            outputInventoryItemId: outInv.id,
            name: data.name,
            expectedYield: data.expectedYield,
            outputUnit: data.outputUnit,
            items: { create: data.items },
          },
          include: { items: true },
        })
      })

      res.json({
        recipe: {
          ...recipe,
          expectedYield: Number(recipe.expectedYield),
          items: recipe.items.map((i) => ({ ...i, quantity: Number(i.quantity) })),
        },
      })
    } catch (err) {
      next(err)
    }
  }
)

productionRouter.get('/batches', async (req, res, next) => {
  try {
    const auth = req.auth!
    const branchId =
      typeof req.query.branchId === 'string' ? req.query.branchId : auth.activeBranchId
    if (!branchId) {
      throw new AppError(400, 'BRANCH_REQUIRED', 'Active branch is required.')
    }
    if (!hasBranchAccess(auth, branchId)) {
      throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
    }

    const status =
      typeof req.query.status === 'string' && req.query.status !== 'ALL'
        ? (req.query.status as ProductionBatchStatus)
        : undefined
    const outputInventoryItemId =
      typeof req.query.outputInventoryItemId === 'string' &&
      req.query.outputInventoryItemId !== 'ALL'
        ? req.query.outputInventoryItemId
        : undefined

    const batches = await prisma.productionBatch.findMany({
      where: {
        businessId: auth.businessId,
        branchId,
        ...(status ? { status } : {}),
        ...(outputInventoryItemId ? { outputInventoryItemId } : {}),
      },
      include: { ingredients: true },
      orderBy: [{ producedAt: 'desc' }, { createdAt: 'desc' }],
      take: 80,
    })

    res.json({ batches: batches.map(serializeBatch) })
  } catch (err) {
    next(err)
  }
})

productionRouter.post(
  '/batches',
  requireRoles('OWNER', 'MANAGER', 'STOCK_STAFF'),
  validateBody(createBatchSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof createBatchSchema>
      const branchId = data.branchId || auth.activeBranchId
      if (!branchId) {
        throw new AppError(400, 'BRANCH_REQUIRED', 'Active branch is required.')
      }
      if (!hasBranchAccess(auth, branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      if (data.idempotencyKey) {
        const dup = await prisma.productionBatch.findUnique({
          where: {
            businessId_idempotencyKey: {
              businessId: auth.businessId,
              idempotencyKey: data.idempotencyKey,
            },
          },
          include: { ingredients: true },
        })
        if (dup) {
          res.status(200).json({ batch: serializeBatch(dup), idempotentReplay: true })
          return
        }
      }

      const outInv = await prisma.inventoryItem.findFirst({
        where: { id: data.outputInventoryItemId, businessId: auth.businessId, branchId },
      })
      if (!outInv) {
        throw new AppError(404, 'INVENTORY_ITEM_NOT_FOUND', 'Output inventory item not found in branch.')
      }

      const normalizedOutputQty = normalizeToBaseUnit(data.producedQty, data.unit, outInv.baseUnit)

      let recipeId: string | null = null
      let expectedYield: number | null = null
      let ingredientInputs = data.ingredients || []

      if (data.mode === 'RECIPE') {
        const recipe = await prisma.productionRecipe.findUnique({
          where: { outputInventoryItemId: outInv.id },
          include: { items: true },
        })
        if (recipe) {
          recipeId = recipe.id
          expectedYield = Number(recipe.expectedYield)
          if (ingredientInputs.length === 0) {
            ingredientInputs = recipe.items.map((i) => ({
              inventoryItemId: i.inventoryItemId,
              quantity: Number(i.quantity),
              unit: i.unit,
            }))
          }
        }
        if (ingredientInputs.length === 0) {
          throw new AppError(
            400,
            'RECIPE_REQUIRED',
            'Recipe-based production requires configured recipe ingredients.'
          )
        }
      }

      const batch = await prisma.$transaction(async (tx) => {
        const batchNumber = await generateBatchNumber(tx, branchId)
        let totalCostPaisa: number | null =
          data.manualTotalCost !== null && data.manualTotalCost !== undefined
            ? pkrToPaisa(data.manualTotalCost)
            : null

        const batchIngredientsData: Array<{
          inventoryItemId: string
          quantity: number
          unit: MeasurementUnit
          normalizedQty: number
          unitCostPaisa: number | null
        }> = []

        if (data.mode === 'RECIPE') {
          let computedCost = 0
          let allCostsKnown = true

          for (const ing of ingredientInputs) {
            const rawInv = await tx.inventoryItem.findFirst({
              where: { id: ing.inventoryItemId, businessId: auth.businessId, branchId },
            })
            if (!rawInv) {
              throw new AppError(404, 'INVENTORY_ITEM_NOT_FOUND', 'Raw ingredient not found in branch.')
            }
            const normQty = normalizeToBaseUnit(ing.quantity, ing.unit, rawInv.baseUnit)

            if (rawInv.unitCostPaisa !== null && rawInv.unitCostPaisa !== undefined) {
              computedCost += Math.round(normQty * rawInv.unitCostPaisa)
            } else {
              allCostsKnown = false
            }

            if (data.status === 'COMPLETED') {
              const balBefore = Number(rawInv.currentStock)
              const balAfter = Number((balBefore - normQty).toFixed(4))
              if (balAfter < 0) {
                throw new AppError(
                  400,
                  'INSUFFICIENT_STOCK',
                  `Insufficient "${rawInv.name}" for production. Available: ${balBefore} ${rawInv.baseUnit}, Required: ${normQty} ${rawInv.baseUnit}.`
                )
              }

              await tx.inventoryItem.update({
                where: { id: rawInv.id },
                data: { currentStock: balAfter },
              })

              await tx.stockMovement.create({
                data: {
                  businessId: auth.businessId,
                  branchId,
                  inventoryItemId: rawInv.id,
                  type: StockMovementType.PRODUCTION_OUT,
                  quantityChange: -ing.quantity,
                  unit: ing.unit,
                  normalizedDelta: -normQty,
                  balanceBefore: balBefore,
                  balanceAfter: balAfter,
                  unitCostPaisa: rawInv.unitCostPaisa,
                  note: `Consumed in ${batchNumber}`,
                  createdById: auth.userId,
                },
              })
            }

            batchIngredientsData.push({
              inventoryItemId: rawInv.id,
              quantity: ing.quantity,
              unit: ing.unit,
              normalizedQty: normQty,
              unitCostPaisa: rawInv.unitCostPaisa,
            })
          }

          if (totalCostPaisa === null) {
            totalCostPaisa = allCostsKnown ? computedCost : null
          }
        }

        const unitCostPaisa =
          totalCostPaisa !== null && normalizedOutputQty > 0
            ? Math.round(totalCostPaisa / normalizedOutputQty)
            : null

        if (data.status === 'COMPLETED') {
          const currentOut = await tx.inventoryItem.findUniqueOrThrow({
            where: { id: outInv.id },
          })
          const oldStock = Number(currentOut.currentStock)
          const newStock = Number((oldStock + normalizedOutputQty).toFixed(4))

          let nextItemUnitCost = currentOut.unitCostPaisa
          if (unitCostPaisa !== null && newStock > 0) {
            if (currentOut.unitCostPaisa !== null && oldStock > 0) {
              nextItemUnitCost = Math.round(
                (oldStock * currentOut.unitCostPaisa + totalCostPaisa!) / newStock
              )
            } else {
              nextItemUnitCost = unitCostPaisa
            }
          }

          await tx.inventoryItem.update({
            where: { id: currentOut.id },
            data: {
              currentStock: newStock,
              unitCostPaisa: nextItemUnitCost,
              ...(data.expiryDate ? { expiryDate: new Date(data.expiryDate) } : {}),
            },
          })

          await tx.stockMovement.create({
            data: {
              businessId: auth.businessId,
              branchId,
              inventoryItemId: currentOut.id,
              type: StockMovementType.PRODUCTION_IN,
              quantityChange: data.producedQty,
              unit: data.unit,
              normalizedDelta: normalizedOutputQty,
              balanceBefore: oldStock,
              balanceAfter: newStock,
              unitCostPaisa: unitCostPaisa ?? currentOut.unitCostPaisa,
              note: `Produced ${batchNumber}`,
              createdById: auth.userId,
            },
          })
        }

        return tx.productionBatch.create({
          data: {
            businessId: auth.businessId,
            branchId,
            outputInventoryItemId: outInv.id,
            recipeId,
            batchNumber,
            mode: data.mode,
            status: data.status,
            expectedYield,
            producedQty: normalizedOutputQty,
            remainingQty: normalizedOutputQty,
            unit: outInv.baseUnit,
            totalCostPaisa,
            unitCostPaisa,
            producedAt: data.producedAt ? new Date(data.producedAt) : new Date(),
            expiryDate: data.expiryDate ? new Date(data.expiryDate) : null,
            createdById: auth.userId,
            notes: data.notes || null,
            idempotencyKey: data.idempotencyKey || null,
            ingredients:
              batchIngredientsData.length > 0
                ? { create: batchIngredientsData }
                : undefined,
          },
          include: { ingredients: true },
        })
      })

      res.status(201).json({ batch: serializeBatch(batch) })
    } catch (err) {
      next(err)
    }
  }
)

productionRouter.post(
  '/batches/:id/waste',
  requireRoles('OWNER', 'MANAGER', 'STOCK_STAFF'),
  validateBody(wasteSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const data = req.body as z.infer<typeof wasteSchema>

      const batch = await prisma.productionBatch.findFirst({
        where: { id, businessId: auth.businessId },
      })
      if (!batch) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Production batch not found.')
      }
      if (!hasBranchAccess(auth, batch.branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }
      if (batch.status !== 'COMPLETED' && batch.status !== 'EXPIRED') {
        throw new AppError(400, 'INVALID_BATCH_STATUS', 'Cannot waste a draft or depleted batch.')
      }

      const normWaste = normalizeToBaseUnit(data.quantity, data.unit, batch.unit)
      const rem = Number(batch.remainingQty)
      if (normWaste > rem) {
        throw new AppError(
          400,
          'EXCESSIVE_WASTE',
          `Waste quantity (${normWaste} ${batch.unit}) exceeds batch remaining (${rem} ${batch.unit}).`
        )
      }

      const updated = await prisma.$transaction(async (tx) => {
        const inv = await tx.inventoryItem.findUniqueOrThrow({
          where: { id: batch.outputInventoryItemId },
        })
        const balBefore = Number(inv.currentStock)
        const balAfter = Number(Math.max(0, balBefore - normWaste).toFixed(4))

        await tx.inventoryItem.update({
          where: { id: inv.id },
          data: { currentStock: balAfter },
        })

        await tx.stockMovement.create({
          data: {
            businessId: auth.businessId,
            branchId: batch.branchId,
            inventoryItemId: inv.id,
            type: StockMovementType.PRODUCTION_WASTE,
            quantityChange: -data.quantity,
            unit: data.unit,
            normalizedDelta: -normWaste,
            balanceBefore: balBefore,
            balanceAfter: balAfter,
            unitCostPaisa: batch.unitCostPaisa ?? inv.unitCostPaisa,
            note: `Batch wastage (${batch.batchNumber}): ${data.reason}`,
            createdById: auth.userId,
          },
        })

        const nextRem = Number((rem - normWaste).toFixed(4))
        return tx.productionBatch.update({
          where: { id: batch.id },
          data: {
            remainingQty: nextRem,
            wastedQty: { increment: normWaste },
            ...(nextRem <= 0 ? { status: 'DEPLETED' } : {}),
          },
          include: { ingredients: true },
        })
      })

      res.json({ batch: serializeBatch(updated) })
    } catch (err) {
      next(err)
    }
  }
)
