import { Router } from 'express'
import { z } from 'zod'
import {
  CashSource,
  MeasurementUnit,
  PaymentMethod,
  Prisma,
  PurchasePaymentStatus,
  PurchaseReturnSettlement,
  PurchaseStatus,
  StockMovementType,
} from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hasBranchAccess, requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { normalizeToBaseUnit, paisaToPkr, pkrToPaisa } from '../../lib/units.js'

const purchaseItemInputSchema = z.object({
  inventoryItemId: z.string().min(1),
  quantity: z.number().positive(),
  unit: z.nativeEnum(MeasurementUnit),
  unitCost: z.number().min(0), // Cost per entered unit (PKR)
})

const purchaseSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  branchId: z.string().optional(),
  supplierId: z.string().min(1),
  supplierInvoiceNo: z.string().trim().max(80).optional(),
  purchaseDate: z.string().datetime().optional(),
  status: z.enum(['DRAFT', 'COMPLETED']).default('COMPLETED'),
  discount: z.number().min(0).optional().default(0),
  tax: z.number().min(0).optional().default(0),
  amountPaid: z.number().min(0).optional().default(0),
  paymentMethod: z.nativeEnum(PaymentMethod).optional().default('CASH'),
  cashSource: z.nativeEnum(CashSource).optional().default('BUSINESS_CASH'),
  paymentReference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(300).optional(),
  items: z.array(purchaseItemInputSchema).min(1),
})

const purchaseReturnSchema = z.object({
  reason: z.string().trim().min(2).max(250),
  settlement: z.nativeEnum(PurchaseReturnSettlement).default('SUPPLIER_CREDIT'),
  cashSource: z.nativeEnum(CashSource).optional(),
  items: z
    .array(
      z.object({
        purchaseItemId: z.string().min(1),
        quantity: z.number().positive(),
      })
    )
    .min(1),
})

export const purchasesRouter = Router()

purchasesRouter.use(requireAuth)

async function generatePurchaseNumber(tx: Prisma.TransactionClient, branchId: string) {
  const seq = await tx.purchaseSequence.upsert({
    where: { branchId },
    update: { lastSeq: { increment: 1 } },
    create: { branchId, lastSeq: 1 },
  })
  return `PUR-${String(seq.lastSeq).padStart(4, '0')}`
}

function serializePurchase(p: any) {
  return {
    ...p,
    subtotal: paisaToPkr(p.subtotalPaisa),
    discount: paisaToPkr(p.discountPaisa),
    tax: paisaToPkr(p.taxPaisa),
    total: paisaToPkr(p.totalPaisa),
    paid: paisaToPkr(p.paidPaisa),
    outstanding: paisaToPkr(Math.max(0, p.totalPaisa - p.paidPaisa)),
    items: (p.items || []).map((i: any) => ({
      ...i,
      quantity: Number(i.quantity),
      normalizedQty: Number(i.normalizedQty),
      returnedQty: Number(i.returnedQty),
      unitCost: paisaToPkr(i.unitCostPaisa),
      lineTotal: paisaToPkr(i.lineTotalPaisa),
    })),
    returns: (p.returns || []).map((r: any) => ({
      ...r,
      totalAmount: paisaToPkr(r.totalAmountPaisa),
    })),
  }
}

purchasesRouter.get('/', async (req, res, next) => {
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
        ? (req.query.status as PurchaseStatus)
        : undefined
    const supplierId =
      typeof req.query.supplierId === 'string' && req.query.supplierId !== 'ALL'
        ? req.query.supplierId
        : undefined

    const purchases = await prisma.purchase.findMany({
      where: {
        businessId: auth.businessId,
        branchId,
        ...(status ? { status } : {}),
        ...(supplierId ? { supplierId } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true, companyName: true } },
        items: true,
        returns: true,
      },
      orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }],
      take: 60,
    })

    res.json({ purchases: purchases.map(serializePurchase) })
  } catch (err) {
    next(err)
  }
})

purchasesRouter.post(
  '/',
  requireRoles('OWNER', 'MANAGER', 'STOCK_STAFF'),
  validateBody(purchaseSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof purchaseSchema>
      const branchId = data.branchId || auth.activeBranchId
      if (!branchId) {
        throw new AppError(400, 'BRANCH_REQUIRED', 'Active branch is required.')
      }
      if (!hasBranchAccess(auth, branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      if (data.idempotencyKey) {
        const existing = await prisma.purchase.findUnique({
          where: {
            businessId_idempotencyKey: {
              businessId: auth.businessId,
              idempotencyKey: data.idempotencyKey,
            },
          },
          include: {
            supplier: { select: { id: true, name: true, companyName: true } },
            items: true,
            returns: true,
          },
        })
        if (existing) {
          res.status(200).json({ purchase: serializePurchase(existing), idempotentReplay: true })
          return
        }
      }

      const supplier = await prisma.supplier.findFirst({
        where: { id: data.supplierId, businessId: auth.businessId, isArchived: false },
      })
      if (!supplier) {
        throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Supplier not found.')
      }

      const invItems = await prisma.inventoryItem.findMany({
        where: {
          id: { in: [...new Set(data.items.map((i) => i.inventoryItemId))] },
          businessId: auth.businessId,
          branchId,
        },
      })
      const invMap = new Map(invItems.map((i) => [i.id, i]))

      let subtotalPaisa = 0
      const preparedItems = data.items.map((line) => {
        const inv = invMap.get(line.inventoryItemId)
        if (!inv) {
          throw new AppError(404, 'INVENTORY_ITEM_NOT_FOUND', 'Inventory item not found in branch.')
        }
        const normalizedQty = normalizeToBaseUnit(line.quantity, line.unit, inv.baseUnit)
        const unitCostPaisa = pkrToPaisa(line.unitCost)
        const lineTotalPaisa = Math.round(line.quantity * unitCostPaisa)
        subtotalPaisa += lineTotalPaisa
        return {
          inv,
          inventoryItemId: inv.id,
          quantity: line.quantity,
          unit: line.unit,
          normalizedQty,
          unitCostPaisa,
          lineTotalPaisa,
        }
      })

      const discountPaisa = pkrToPaisa(data.discount)
      const taxPaisa = pkrToPaisa(data.tax)
      if (discountPaisa > subtotalPaisa) {
        throw new AppError(400, 'INVALID_DISCOUNT', 'Purchase discount cannot exceed subtotal.')
      }
      const totalPaisa = subtotalPaisa - discountPaisa + taxPaisa
      const paidPaisa = data.status === 'DRAFT' ? 0 : pkrToPaisa(data.amountPaid)
      if (paidPaisa > totalPaisa) {
        throw new AppError(400, 'OVERPAYMENT', 'Amount paid cannot exceed purchase total.')
      }

      let shiftId: string | null = null
      if (
        data.status === 'COMPLETED' &&
        paidPaisa > 0 &&
        data.cashSource === 'DRAWER' &&
        data.paymentMethod === 'CASH'
      ) {
        const openShift = await prisma.cashierShift.findFirst({
          where: { businessId: auth.businessId, branchId, status: 'OPEN' },
          orderBy: { openedAt: 'desc' },
        })
        if (!openShift) {
          throw new AppError(
            400,
            'NO_ACTIVE_SHIFT',
            'An open cashier shift is required to pay from the cash drawer.'
          )
        }
        shiftId = openShift.id
      }

      const paymentStatus: PurchasePaymentStatus =
        paidPaisa >= totalPaisa && totalPaisa > 0
          ? 'PAID'
          : paidPaisa > 0
            ? 'PARTIAL'
            : 'UNPAID'

      const created = await prisma.$transaction(async (tx) => {
        const purchaseNumber = await generatePurchaseNumber(tx, branchId)
        const purchase = await tx.purchase.create({
          data: {
            businessId: auth.businessId,
            branchId,
            supplierId: supplier.id,
            purchaseNumber,
            supplierInvoiceNo: data.supplierInvoiceNo || null,
            purchaseDate: data.purchaseDate ? new Date(data.purchaseDate) : new Date(),
            status: data.status,
            paymentStatus,
            subtotalPaisa,
            discountPaisa,
            taxPaisa,
            totalPaisa,
            paidPaisa,
            notes: data.notes || null,
            idempotencyKey: data.idempotencyKey || null,
            createdById: auth.userId,
            completedAt: data.status === 'COMPLETED' ? new Date() : null,
            items: {
              create: preparedItems.map((i) => ({
                inventoryItemId: i.inventoryItemId,
                quantity: i.quantity,
                unit: i.unit,
                normalizedQty: i.normalizedQty,
                unitCostPaisa: i.unitCostPaisa,
                lineTotalPaisa: i.lineTotalPaisa,
              })),
            },
          },
          include: {
            supplier: { select: { id: true, name: true, companyName: true } },
            items: true,
            returns: true,
          },
        })

        if (data.status === 'COMPLETED') {
          for (const line of preparedItems) {
            const currentInv = await tx.inventoryItem.findUniqueOrThrow({
              where: { id: line.inventoryItemId },
            })
            const oldStock = Number(currentInv.currentStock)
            const newStock = Number((oldStock + line.normalizedQty).toFixed(4))

            // Weighted-average unit cost per baseUnit
            const incomingTotalPaisa = line.lineTotalPaisa
            const oldCostPaisa = currentInv.unitCostPaisa
            let newUnitCostPaisa = oldCostPaisa
            if (newStock > 0) {
              if (oldCostPaisa !== null && oldStock > 0) {
                newUnitCostPaisa = Math.round(
                  (oldStock * oldCostPaisa + incomingTotalPaisa) / newStock
                )
              } else {
                newUnitCostPaisa = Math.round(incomingTotalPaisa / line.normalizedQty)
              }
            }

            await tx.inventoryItem.update({
              where: { id: currentInv.id },
              data: {
                currentStock: newStock,
                unitCostPaisa: newUnitCostPaisa,
              },
            })

            await tx.stockMovement.create({
              data: {
                businessId: auth.businessId,
                branchId,
                inventoryItemId: currentInv.id,
                type: StockMovementType.PURCHASE_RECEIVING,
                quantityChange: line.quantity,
                unit: line.unit,
                normalizedDelta: line.normalizedQty,
                balanceBefore: oldStock,
                balanceAfter: newStock,
                unitCostPaisa: newUnitCostPaisa,
                note: `Purchase ${purchaseNumber}`,
                createdById: auth.userId,
              },
            })
          }

          if (paidPaisa > 0) {
            await tx.supplierPayment.create({
              data: {
                businessId: auth.businessId,
                branchId,
                supplierId: supplier.id,
                purchaseId: purchase.id,
                method: data.paymentMethod,
                cashSource: data.cashSource,
                shiftId,
                amountPaisa: paidPaisa,
                reference: data.paymentReference || null,
                notes: `Initial payment on ${purchaseNumber}`,
                createdById: auth.userId,
              },
            })
          }
        }

        return purchase
      })

      res.status(201).json({ purchase: serializePurchase(created) })
    } catch (err) {
      next(err)
    }
  }
)

purchasesRouter.post(
  '/:id/complete',
  requireRoles('OWNER', 'MANAGER', 'STOCK_STAFF'),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const purchase = await prisma.purchase.findFirst({
        where: { id, businessId: auth.businessId },
        include: { items: true },
      })
      if (!purchase) {
        throw new AppError(404, 'PURCHASE_NOT_FOUND', 'Purchase not found.')
      }
      if (purchase.status !== 'DRAFT') {
        throw new AppError(400, 'ALREADY_COMPLETED', 'Purchase is already posted.')
      }

      const completed = await prisma.$transaction(async (tx) => {
        for (const line of purchase.items) {
          const currentInv = await tx.inventoryItem.findUniqueOrThrow({
            where: { id: line.inventoryItemId },
          })
          const oldStock = Number(currentInv.currentStock)
          const normalizedQty = Number(line.normalizedQty)
          const newStock = Number((oldStock + normalizedQty).toFixed(4))
          const oldCostPaisa = currentInv.unitCostPaisa
          let newUnitCostPaisa = oldCostPaisa
          if (newStock > 0) {
            if (oldCostPaisa !== null && oldStock > 0) {
              newUnitCostPaisa = Math.round(
                (oldStock * oldCostPaisa + line.lineTotalPaisa) / newStock
              )
            } else {
              newUnitCostPaisa = Math.round(line.lineTotalPaisa / normalizedQty)
            }
          }

          await tx.inventoryItem.update({
            where: { id: currentInv.id },
            data: { currentStock: newStock, unitCostPaisa: newUnitCostPaisa },
          })

          await tx.stockMovement.create({
            data: {
              businessId: auth.businessId,
              branchId: purchase.branchId,
              inventoryItemId: currentInv.id,
              type: StockMovementType.PURCHASE_RECEIVING,
              quantityChange: line.quantity,
              unit: line.unit,
              normalizedDelta: normalizedQty,
              balanceBefore: oldStock,
              balanceAfter: newStock,
              unitCostPaisa: newUnitCostPaisa,
              note: `Purchase ${purchase.purchaseNumber} completed`,
              createdById: auth.userId,
            },
          })
        }

        return tx.purchase.update({
          where: { id: purchase.id },
          data: { status: 'COMPLETED', completedAt: new Date() },
          include: {
            supplier: { select: { id: true, name: true, companyName: true } },
            items: true,
            returns: true,
          },
        })
      })

      res.json({ purchase: serializePurchase(completed) })
    } catch (err) {
      next(err)
    }
  }
)

purchasesRouter.post(
  '/:id/return',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(purchaseReturnSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const purchaseId = String(req.params.id)
      const data = req.body as z.infer<typeof purchaseReturnSchema>

      const purchase = await prisma.purchase.findFirst({
        where: { id: purchaseId, businessId: auth.businessId },
        include: { items: true },
      })
      if (!purchase) {
        throw new AppError(404, 'PURCHASE_NOT_FOUND', 'Purchase not found.')
      }
      if (purchase.status !== 'COMPLETED' && purchase.status !== 'PARTIALLY_RETURNED') {
        throw new AppError(400, 'INVALID_PURCHASE_STATUS', 'Only completed purchases can be returned.')
      }

      const itemMap = new Map(purchase.items.map((i) => [i.id, i]))
      let totalReturnPaisa = 0
      const returnRows: Array<{
        purchaseItemId: string
        inventoryItemId: string
        quantity: number
        normalizedQty: number
        amountPaisa: number
        unit: MeasurementUnit
      }> = []

      for (const reqLine of data.items) {
        const orig = itemMap.get(reqLine.purchaseItemId)
        if (!orig) {
          throw new AppError(404, 'PURCHASE_ITEM_NOT_FOUND', 'Purchase item not found.')
        }
        const remainingQty = Number(orig.quantity) - Number(orig.returnedQty)
        if (reqLine.quantity > remainingQty) {
          throw new AppError(
            400,
            'RETURN_QTY_EXCEEDED',
            `Return quantity (${reqLine.quantity}) exceeds remaining purchased quantity (${remainingQty}).`
          )
        }
        const ratio = reqLine.quantity / Number(orig.quantity)
        const normalizedQty = Number((Number(orig.normalizedQty) * ratio).toFixed(4))
        const amountPaisa = Math.round(orig.lineTotalPaisa * ratio)
        totalReturnPaisa += amountPaisa
        returnRows.push({
          purchaseItemId: orig.id,
          inventoryItemId: orig.inventoryItemId,
          quantity: reqLine.quantity,
          normalizedQty,
          amountPaisa,
          unit: orig.unit,
        })
      }

      const result = await prisma.$transaction(async (tx) => {
        for (const row of returnRows) {
          const inv = await tx.inventoryItem.findUniqueOrThrow({
            where: { id: row.inventoryItemId },
          })
          const balanceBefore = Number(inv.currentStock)
          const balanceAfter = Number((balanceBefore - row.normalizedQty).toFixed(4))
          if (balanceAfter < 0) {
            throw new AppError(
              400,
              'INSUFFICIENT_STOCK',
              `Insufficient stock of "${inv.name}" to return (available: ${balanceBefore} ${inv.baseUnit}).`
            )
          }

          await tx.inventoryItem.update({
            where: { id: inv.id },
            data: { currentStock: balanceAfter },
          })

          await tx.stockMovement.create({
            data: {
              businessId: auth.businessId,
              branchId: purchase.branchId,
              inventoryItemId: inv.id,
              type: StockMovementType.PURCHASE_RETURN,
              quantityChange: -row.quantity,
              unit: row.unit,
              normalizedDelta: -row.normalizedQty,
              balanceBefore,
              balanceAfter,
              unitCostPaisa: inv.unitCostPaisa,
              note: `Purchase return (${purchase.purchaseNumber}): ${data.reason}`,
              createdById: auth.userId,
            },
          })

          await tx.purchaseItem.update({
            where: { id: row.purchaseItemId },
            data: { returnedQty: { increment: row.quantity } },
          })
        }

        const purchaseReturn = await tx.purchaseReturn.create({
          data: {
            purchaseId: purchase.id,
            businessId: auth.businessId,
            branchId: purchase.branchId,
            supplierId: purchase.supplierId,
            processedById: auth.userId,
            totalAmountPaisa: totalReturnPaisa,
            settlement: data.settlement,
            cashSource: data.settlement === 'CASH_REFUND' ? data.cashSource || 'BUSINESS_CASH' : null,
            reason: data.reason,
            items: {
              create: returnRows.map((r) => ({
                purchaseItemId: r.purchaseItemId,
                inventoryItemId: r.inventoryItemId,
                quantity: r.quantity,
                normalizedQty: r.normalizedQty,
                amountPaisa: r.amountPaisa,
              })),
            },
          },
          include: { items: true },
        })

        const updatedItems = await tx.purchaseItem.findMany({
          where: { purchaseId: purchase.id },
        })
        const allReturned = updatedItems.every(
          (i) => Number(i.returnedQty) >= Number(i.quantity)
        )

        const updatedPurchase = await tx.purchase.update({
          where: { id: purchase.id },
          data: { status: allReturned ? 'RETURNED' : 'PARTIALLY_RETURNED' },
          include: {
            supplier: { select: { id: true, name: true, companyName: true } },
            items: true,
            returns: true,
          },
        })

        return { purchaseReturn, purchase: updatedPurchase }
      })

      res.status(201).json({
        purchaseReturn: {
          ...result.purchaseReturn,
          totalAmount: paisaToPkr(result.purchaseReturn.totalAmountPaisa),
        },
        purchase: serializePurchase(result.purchase),
      })
    } catch (err) {
      next(err)
    }
  }
)
