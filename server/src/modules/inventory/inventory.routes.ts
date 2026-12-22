import { Router } from 'express'
import { z } from 'zod'
import {
  InventoryItemType,
  MeasurementUnit,
  Prisma,
  StockMovementType,
} from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hasBranchAccess, requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { normalizeToBaseUnit, paisaToPkr, pkrToPaisa } from '../../lib/units.js'

const createItemSchema = z.object({
  branchId: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(1).max(80),
  itemType: z.nativeEnum(InventoryItemType).default('INGREDIENT'),
  baseUnit: z.nativeEnum(MeasurementUnit),
  openingStock: z.number().min(0).default(0),
  unitCost: z.number().min(0).nullable().optional(),
  lowStockThreshold: z.number().min(0).default(0),
  expiryDate: z.string().datetime().nullable().optional(),
  isActive: z.boolean().optional().default(true),
})

const updateItemSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  itemType: z.nativeEnum(InventoryItemType).optional(),
  unitCost: z.number().min(0).nullable().optional(),
  lowStockThreshold: z.number().min(0).optional(),
  expiryDate: z.string().datetime().nullable().optional(),
  isActive: z.boolean().optional(),
})

const movementSchema = z.object({
  type: z.enum(['RECEIVING', 'ADJUSTMENT', 'WASTE']),
  quantity: z.number().refine((n) => n !== 0, 'Quantity must be non-zero'),
  unit: z.nativeEnum(MeasurementUnit),
  unitCost: z.number().min(0).nullable().optional(),
  note: z.string().trim().max(250).optional(),
})

export const inventoryRouter = Router()

inventoryRouter.use(requireAuth)

function resolveBranchId(reqBranchId: string | undefined, auth: Express.Request['auth']) {
  const branchId = reqBranchId || auth!.activeBranchId
  if (!branchId) {
    throw new AppError(400, 'BRANCH_REQUIRED', 'An active branch is required.')
  }
  if (!hasBranchAccess(auth!, branchId)) {
    throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
  }
  return branchId
}

function serializeItem(item: {
  id: string
  businessId: string
  branchId: string
  name: string
  category: string
  itemType: InventoryItemType
  baseUnit: MeasurementUnit
  currentStock: Prisma.Decimal
  unitCostPaisa: number | null
  lowStockThreshold: Prisma.Decimal
  expiryDate: Date | null
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}) {
  const currentStock = Number(item.currentStock)
  const lowStockThreshold = Number(item.lowStockThreshold)
  return {
    id: item.id,
    businessId: item.businessId,
    branchId: item.branchId,
    name: item.name,
    category: item.category,
    itemType: item.itemType,
    baseUnit: item.baseUnit,
    currentStock,
    unitCostPaisa: item.unitCostPaisa,
    unitCost: item.unitCostPaisa !== null ? paisaToPkr(item.unitCostPaisa) : null,
    lowStockThreshold,
    isLowStock: currentStock <= lowStockThreshold,
    expiryDate: item.expiryDate,
    isActive: item.isActive,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }
}

inventoryRouter.get('/items', async (req, res, next) => {
  try {
    const auth = req.auth!
    const branchId = resolveBranchId(
      typeof req.query.branchId === 'string' ? req.query.branchId : undefined,
      auth
    )
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : ''
    const itemType =
      typeof req.query.itemType === 'string' && req.query.itemType !== 'ALL'
        ? (req.query.itemType as InventoryItemType)
        : undefined
    const lowStockOnly = req.query.lowStockOnly === 'true'

    const items = await prisma.inventoryItem.findMany({
      where: {
        businessId: auth.businessId,
        branchId,
        ...(itemType ? { itemType } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { category: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ name: 'asc' }],
    })

    const serialized = items.map(serializeItem)
    res.json({
      items: lowStockOnly ? serialized.filter((i) => i.isLowStock) : serialized,
    })
  } catch (err) {
    next(err)
  }
})

inventoryRouter.post(
  '/items',
  requireRoles('OWNER', 'MANAGER', 'STOCK_STAFF'),
  validateBody(createItemSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof createItemSchema>
      const branchId = resolveBranchId(data.branchId, auth)

      const branch = await prisma.branch.findFirst({
        where: { id: branchId, businessId: auth.businessId },
      })
      if (!branch) {
        throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found.')
      }

      const unitCostPaisa =
        data.unitCost !== null && data.unitCost !== undefined ? pkrToPaisa(data.unitCost) : null

      const created = await prisma.$transaction(async (tx) => {
        const item = await tx.inventoryItem.create({
          data: {
            businessId: auth.businessId,
            branchId,
            name: data.name,
            category: data.category,
            itemType: data.itemType,
            baseUnit: data.baseUnit,
            currentStock: data.openingStock,
            unitCostPaisa,
            lowStockThreshold: data.lowStockThreshold,
            expiryDate: data.expiryDate ? new Date(data.expiryDate) : null,
            isActive: data.isActive,
          },
        })

        if (data.openingStock > 0) {
          await tx.stockMovement.create({
            data: {
              businessId: auth.businessId,
              branchId,
              inventoryItemId: item.id,
              type: StockMovementType.OPENING,
              quantityChange: data.openingStock,
              unit: data.baseUnit,
              normalizedDelta: data.openingStock,
              balanceBefore: 0,
              balanceAfter: data.openingStock,
              unitCostPaisa,
              note: 'Opening stock',
              createdById: auth.userId,
            },
          })
        }

        return item
      })

      res.status(201).json({ item: serializeItem(created) })
    } catch (err) {
      next(err)
    }
  }
)

inventoryRouter.patch(
  '/items/:id',
  requireRoles('OWNER', 'MANAGER', 'STOCK_STAFF'),
  validateBody(updateItemSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const data = req.body as z.infer<typeof updateItemSchema>

      const existing = await prisma.inventoryItem.findFirst({
        where: { id, businessId: auth.businessId },
      })
      if (!existing) {
        throw new AppError(404, 'INVENTORY_ITEM_NOT_FOUND', 'Inventory item not found.')
      }
      if (!hasBranchAccess(auth, existing.branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      const updated = await prisma.inventoryItem.update({
        where: { id: existing.id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.category !== undefined ? { category: data.category } : {}),
          ...(data.itemType !== undefined ? { itemType: data.itemType } : {}),
          ...(data.unitCost !== undefined
            ? { unitCostPaisa: data.unitCost !== null ? pkrToPaisa(data.unitCost) : null }
            : {}),
          ...(data.lowStockThreshold !== undefined
            ? { lowStockThreshold: data.lowStockThreshold }
            : {}),
          ...(data.expiryDate !== undefined
            ? { expiryDate: data.expiryDate ? new Date(data.expiryDate) : null }
            : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
      })

      res.json({ item: serializeItem(updated) })
    } catch (err) {
      next(err)
    }
  }
)

inventoryRouter.post(
  '/items/:id/movements',
  requireRoles('OWNER', 'MANAGER', 'STOCK_STAFF'),
  validateBody(movementSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const data = req.body as z.infer<typeof movementSchema>

      if (data.type === 'RECEIVING' && data.quantity <= 0) {
        throw new AppError(400, 'INVALID_QUANTITY', 'Receiving quantity must be positive.')
      }

      const existing = await prisma.inventoryItem.findFirst({
        where: { id, businessId: auth.businessId },
      })
      if (!existing) {
        throw new AppError(404, 'INVENTORY_ITEM_NOT_FOUND', 'Inventory item not found.')
      }
      if (!hasBranchAccess(auth, existing.branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      const rawQty = data.type === 'WASTE' ? -Math.abs(data.quantity) : data.quantity
      const normalizedDelta = normalizeToBaseUnit(rawQty, data.unit, existing.baseUnit)

      const unitCostPaisa =
        data.unitCost !== undefined && data.unitCost !== null
          ? pkrToPaisa(data.unitCost)
          : existing.unitCostPaisa

      const result = await prisma.$transaction(async (tx) => {
        const current = await tx.inventoryItem.findUniqueOrThrow({
          where: { id: existing.id },
        })
        const balanceBefore = Number(current.currentStock)
        const balanceAfter = Number((balanceBefore + normalizedDelta).toFixed(4))

        if (balanceAfter < 0) {
          throw new AppError(
            400,
            'INSUFFICIENT_STOCK',
            `Insufficient stock for ${current.name}. Available: ${balanceBefore} ${current.baseUnit}.`
          )
        }

        const updatedItem = await tx.inventoryItem.update({
          where: { id: current.id },
          data: {
            currentStock: balanceAfter,
            ...(data.type === 'RECEIVING' && data.unitCost !== undefined && data.unitCost !== null
              ? { unitCostPaisa }
              : {}),
          },
        })

        const movement = await tx.stockMovement.create({
          data: {
            businessId: auth.businessId,
            branchId: current.branchId,
            inventoryItemId: current.id,
            type: data.type,
            quantityChange: rawQty,
            unit: data.unit,
            normalizedDelta,
            balanceBefore,
            balanceAfter,
            unitCostPaisa,
            note: data.note || null,
            createdById: auth.userId,
          },
        })

        return { item: updatedItem, movement }
      })

      res.status(201).json({
        item: serializeItem(result.item),
        movement: {
          ...result.movement,
          quantityChange: Number(result.movement.quantityChange),
          normalizedDelta: Number(result.movement.normalizedDelta),
          balanceBefore: Number(result.movement.balanceBefore),
          balanceAfter: Number(result.movement.balanceAfter),
        },
      })
    } catch (err) {
      next(err)
    }
  }
)

inventoryRouter.get('/movements', async (req, res, next) => {
  try {
    const auth = req.auth!
    const branchId = resolveBranchId(
      typeof req.query.branchId === 'string' ? req.query.branchId : undefined,
      auth
    )
    const inventoryItemId =
      typeof req.query.inventoryItemId === 'string' ? req.query.inventoryItemId : undefined
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40))

    const movements = await prisma.stockMovement.findMany({
      where: {
        businessId: auth.businessId,
        branchId,
        ...(inventoryItemId ? { inventoryItemId } : {}),
      },
      include: {
        inventoryItem: { select: { id: true, name: true, baseUnit: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })

    res.json({
      movements: movements.map((m) => ({
        id: m.id,
        inventoryItemId: m.inventoryItemId,
        itemName: m.inventoryItem.name,
        baseUnit: m.inventoryItem.baseUnit,
        type: m.type,
        quantityChange: Number(m.quantityChange),
        unit: m.unit,
        normalizedDelta: Number(m.normalizedDelta),
        balanceBefore: Number(m.balanceBefore),
        balanceAfter: Number(m.balanceAfter),
        unitCostPaisa: m.unitCostPaisa,
        note: m.note,
        createdAt: m.createdAt,
      })),
    })
  } catch (err) {
    next(err)
  }
})
