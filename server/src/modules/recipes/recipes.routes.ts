import { Router } from 'express'
import { z } from 'zod'
import { MeasurementUnit } from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import {
  areUnitsCompatible,
  calculateRecipeCostPaisa,
  paisaToPkr,
} from '../../lib/units.js'

const recipeItemInputSchema = z.object({
  inventoryItemId: z.string().min(1),
  quantity: z.number().positive(),
  unit: z.nativeEnum(MeasurementUnit),
})

const upsertRecipeSchema = z.object({
  variantId: z.string().min(1).nullable().optional(),
  items: z.array(recipeItemInputSchema),
})

export const recipesRouter = Router()

recipesRouter.use(requireAuth)

recipesRouter.get('/:productId', async (req, res, next) => {
  try {
    const auth = req.auth!
    const productId = String(req.params.productId)

    const product = await prisma.product.findFirst({
      where: { id: productId, businessId: auth.businessId },
      include: {
        variants: { orderBy: { sortOrder: 'asc' } },
        recipeItems: {
          include: {
            inventoryItem: {
              select: {
                id: true,
                name: true,
                baseUnit: true,
                unitCostPaisa: true,
              },
            },
          },
        },
      },
    })

    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.')
    }

    const baseItems = product.recipeItems
      .filter((r) => r.variantId === null)
      .map((r) => ({
        id: r.id,
        inventoryItemId: r.inventoryItemId,
        inventoryItemName: r.inventoryItem.name,
        baseUnit: r.inventoryItem.baseUnit,
        quantity: Number(r.quantity),
        unit: r.unit,
        unitCostPaisa: r.inventoryItem.unitCostPaisa,
        inventoryItem: r.inventoryItem,
      }))

    const baseCostPaisa = calculateRecipeCostPaisa(baseItems)

    const variantRecipes = product.variants.map((v) => {
      const items = product.recipeItems
        .filter((r) => r.variantId === v.id)
        .map((r) => ({
          id: r.id,
          inventoryItemId: r.inventoryItemId,
          inventoryItemName: r.inventoryItem.name,
          baseUnit: r.inventoryItem.baseUnit,
          quantity: Number(r.quantity),
          unit: r.unit,
          unitCostPaisa: r.inventoryItem.unitCostPaisa,
          inventoryItem: r.inventoryItem,
        }))
      const costPaisa = calculateRecipeCostPaisa(items)
      return {
        variantId: v.id,
        variantName: v.name,
        items: items.map(({ inventoryItem: _inv, ...rest }) => rest),
        estimatedCostPaisa: costPaisa,
        estimatedCost: costPaisa !== null ? paisaToPkr(costPaisa) : null,
      }
    })

    res.json({
      productId: product.id,
      trackingMode: product.trackingMode,
      baseRecipe: {
        items: baseItems.map(({ inventoryItem: _inv, ...rest }) => rest),
        estimatedCostPaisa: baseCostPaisa,
        estimatedCost: baseCostPaisa !== null ? paisaToPkr(baseCostPaisa) : null,
      },
      variantRecipes,
    })
  } catch (err) {
    next(err)
  }
})

recipesRouter.put(
  '/:productId',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(upsertRecipeSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const productId = String(req.params.productId)
      const data = req.body as z.infer<typeof upsertRecipeSchema>
      const variantId = data.variantId ?? null

      const product = await prisma.product.findFirst({
        where: { id: productId, businessId: auth.businessId },
        include: { variants: true },
      })
      if (!product) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.')
      }

      if (variantId && !product.variants.some((v) => v.id === variantId)) {
        throw new AppError(404, 'VARIANT_NOT_FOUND', 'Variant does not belong to this product.')
      }

      if (data.items.length > 0) {
        const itemIds = [...new Set(data.items.map((i) => i.inventoryItemId))]
        const inventoryItems = await prisma.inventoryItem.findMany({
          where: { id: { in: itemIds }, businessId: auth.businessId },
        })
        const invMap = new Map(inventoryItems.map((i) => [i.id, i]))

        for (const row of data.items) {
          const inv = invMap.get(row.inventoryItemId)
          if (!inv) {
            throw new AppError(404, 'INVENTORY_ITEM_NOT_FOUND', 'Referenced inventory item not found.')
          }
          if (!areUnitsCompatible(row.unit, inv.baseUnit)) {
            throw new AppError(
              400,
              'INVALID_UNIT_CONVERSION',
              `Unit ${row.unit} is incompatible with ${inv.name} (${inv.baseUnit}).`
            )
          }
        }
      }

      await prisma.$transaction(async (tx) => {
        await tx.recipeItem.deleteMany({
          where: {
            productId: product.id,
            variantId,
          },
        })

        if (data.items.length > 0) {
          await tx.recipeItem.createMany({
            data: data.items.map((item) => ({
              productId: product.id,
              variantId,
              inventoryItemId: item.inventoryItemId,
              quantity: item.quantity,
              unit: item.unit,
            })),
          })
        }

        if (data.items.length > 0 && product.trackingMode !== 'RECIPE') {
          await tx.product.update({
            where: { id: product.id },
            data: { trackingMode: 'RECIPE' },
          })
        }
      })

      const saved = await prisma.recipeItem.findMany({
        where: { productId: product.id, variantId },
        include: {
          inventoryItem: {
            select: { id: true, name: true, baseUnit: true, unitCostPaisa: true },
          },
        },
      })

      const mapped = saved.map((r) => ({
        id: r.id,
        inventoryItemId: r.inventoryItemId,
        inventoryItemName: r.inventoryItem.name,
        baseUnit: r.inventoryItem.baseUnit,
        quantity: Number(r.quantity),
        unit: r.unit,
        unitCostPaisa: r.inventoryItem.unitCostPaisa,
        inventoryItem: r.inventoryItem,
      }))
      const costPaisa = calculateRecipeCostPaisa(mapped)

      res.json({
        productId: product.id,
        variantId,
        items: mapped.map(({ inventoryItem: _inv, ...rest }) => rest),
        estimatedCostPaisa: costPaisa,
        estimatedCost: costPaisa !== null ? paisaToPkr(costPaisa) : null,
      })
    } catch (err) {
      next(err)
    }
  }
)
