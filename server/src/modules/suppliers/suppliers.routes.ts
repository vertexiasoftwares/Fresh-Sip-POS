import { Router } from 'express'
import { z } from 'zod'
import {
  BalanceDirection,
  CashSource,
  PaymentMethod,
  PurchasePaymentStatus,
} from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hasBranchAccess, requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { paisaToPkr, pkrToPaisa } from '../../lib/units.js'

const supplierSchema = z.object({
  name: z.string().trim().min(2).max(120),
  companyName: z.string().trim().max(120).nullable().optional(),
  contactPerson: z.string().trim().max(100).nullable().optional(),
  phone: z.string().trim().min(4).max(40),
  email: z.string().trim().email().nullable().optional().or(z.literal('')),
  address: z.string().trim().max(250).nullable().optional(),
  openingBalance: z.number().min(0).optional().default(0),
  openingBalanceDirection: z.nativeEnum(BalanceDirection).optional().default('PAYABLE'),
  notes: z.string().trim().max(400).nullable().optional(),
})

const paymentSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  branchId: z.string().optional(),
  purchaseId: z.string().optional(),
  method: z.nativeEnum(PaymentMethod),
  cashSource: z.nativeEnum(CashSource).default('BUSINESS_CASH'),
  amount: z.number().positive(),
  paymentDate: z.string().datetime().optional(),
  reference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(250).optional(),
})

export const suppliersRouter = Router()

suppliersRouter.use(requireAuth)

async function computeSupplierBalancePaisa(supplier: {
  id: string
  openingBalancePaisa: number
  openingBalanceDirection: BalanceDirection
}) {
  const [purchasesAgg, paymentsAgg, returnsAgg] = await Promise.all([
    prisma.purchase.aggregate({
      where: {
        supplierId: supplier.id,
        status: { in: ['COMPLETED', 'PARTIALLY_RETURNED', 'RETURNED'] },
      },
      _sum: { totalPaisa: true },
    }),
    prisma.supplierPayment.aggregate({
      where: { supplierId: supplier.id },
      _sum: { amountPaisa: true },
    }),
    prisma.purchaseReturn.aggregate({
      where: { supplierId: supplier.id, settlement: 'SUPPLIER_CREDIT' },
      _sum: { totalAmountPaisa: true },
    }),
  ])

  const openingSigned =
    supplier.openingBalanceDirection === 'PAYABLE'
      ? supplier.openingBalancePaisa
      : -supplier.openingBalancePaisa

  const totalPurchasesPaisa = purchasesAgg._sum.totalPaisa ?? 0
  const totalPaymentsPaisa = paymentsAgg._sum.amountPaisa ?? 0
  const totalCreditReturnsPaisa = returnsAgg._sum.totalAmountPaisa ?? 0

  const netPayablePaisa =
    openingSigned + totalPurchasesPaisa - totalPaymentsPaisa - totalCreditReturnsPaisa

  return {
    totalPurchasesPaisa,
    totalPaymentsPaisa,
    totalCreditReturnsPaisa,
    outstandingPayablePaisa: netPayablePaisa,
  }
}

suppliersRouter.get('/', async (req, res, next) => {
  try {
    const auth = req.auth!
    const includeArchived = req.query.includeArchived === 'true'
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : ''

    const suppliers = await prisma.supplier.findMany({
      where: {
        businessId: auth.businessId,
        ...(includeArchived ? {} : { isArchived: false }),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { companyName: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ name: 'asc' }],
    })

    const enriched = await Promise.all(
      suppliers.map(async (s) => {
        const bal = await computeSupplierBalancePaisa(s)
        return {
          ...s,
          openingBalance: paisaToPkr(s.openingBalancePaisa),
          totalPurchases: paisaToPkr(bal.totalPurchasesPaisa),
          totalPayments: paisaToPkr(bal.totalPaymentsPaisa),
          totalCreditReturns: paisaToPkr(bal.totalCreditReturnsPaisa),
          outstandingBalancePaisa: bal.outstandingPayablePaisa,
          outstandingBalance: paisaToPkr(bal.outstandingPayablePaisa),
        }
      })
    )

    res.json({ suppliers: enriched })
  } catch (err) {
    next(err)
  }
})

suppliersRouter.get('/:id', async (req, res, next) => {
  try {
    const auth = req.auth!
    const id = String(req.params.id)
    const supplier = await prisma.supplier.findFirst({
      where: { id, businessId: auth.businessId },
      include: {
        purchases: { orderBy: { purchaseDate: 'desc' }, take: 50 },
        payments: { orderBy: { paymentDate: 'desc' }, take: 50 },
        purchaseReturns: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    })
    if (!supplier) {
      throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Supplier not found.')
    }

    const bal = await computeSupplierBalancePaisa(supplier)
    res.json({
      supplier: {
        ...supplier,
        openingBalance: paisaToPkr(supplier.openingBalancePaisa),
        outstandingBalancePaisa: bal.outstandingPayablePaisa,
        outstandingBalance: paisaToPkr(bal.outstandingPayablePaisa),
        purchases: supplier.purchases.map((p) => ({
          ...p,
          total: paisaToPkr(p.totalPaisa),
          paid: paisaToPkr(p.paidPaisa),
          outstanding: paisaToPkr(Math.max(0, p.totalPaisa - p.paidPaisa)),
        })),
        payments: supplier.payments.map((p) => ({
          ...p,
          amount: paisaToPkr(p.amountPaisa),
        })),
        purchaseReturns: supplier.purchaseReturns.map((r) => ({
          ...r,
          totalAmount: paisaToPkr(r.totalAmountPaisa),
        })),
      },
    })
  } catch (err) {
    next(err)
  }
})

suppliersRouter.post(
  '/',
  requireRoles('OWNER', 'MANAGER', 'STOCK_STAFF'),
  validateBody(supplierSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof supplierSchema>

      const supplier = await prisma.supplier.create({
        data: {
          businessId: auth.businessId,
          name: data.name,
          companyName: data.companyName || null,
          contactPerson: data.contactPerson || null,
          phone: data.phone,
          email: data.email || null,
          address: data.address || null,
          openingBalancePaisa: pkrToPaisa(data.openingBalance),
          openingBalanceDirection: data.openingBalanceDirection,
          notes: data.notes || null,
        },
      })

      res.status(201).json({
        supplier: {
          ...supplier,
          openingBalance: paisaToPkr(supplier.openingBalancePaisa),
          outstandingBalance:
            supplier.openingBalanceDirection === 'PAYABLE'
              ? paisaToPkr(supplier.openingBalancePaisa)
              : -paisaToPkr(supplier.openingBalancePaisa),
        },
      })
    } catch (err) {
      next(err)
    }
  }
)

suppliersRouter.patch(
  '/:id',
  requireRoles('OWNER', 'MANAGER', 'STOCK_STAFF'),
  validateBody(supplierSchema.partial()),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const data = req.body as Partial<z.infer<typeof supplierSchema>>

      const existing = await prisma.supplier.findFirst({
        where: { id, businessId: auth.businessId },
      })
      if (!existing) {
        throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Supplier not found.')
      }

      const updated = await prisma.supplier.update({
        where: { id: existing.id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.companyName !== undefined ? { companyName: data.companyName } : {}),
          ...(data.contactPerson !== undefined ? { contactPerson: data.contactPerson } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.email !== undefined ? { email: data.email || null } : {}),
          ...(data.address !== undefined ? { address: data.address } : {}),
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
        },
      })

      res.json({ supplier: updated })
    } catch (err) {
      next(err)
    }
  }
)

suppliersRouter.patch(
  '/:id/archive',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(z.object({ isArchived: z.boolean() })),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const { isArchived } = req.body as { isArchived: boolean }

      const existing = await prisma.supplier.findFirst({
        where: { id, businessId: auth.businessId },
      })
      if (!existing) {
        throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Supplier not found.')
      }

      const updated = await prisma.supplier.update({
        where: { id: existing.id },
        data: { isArchived },
      })
      res.json({ id: updated.id, isArchived: updated.isArchived })
    } catch (err) {
      next(err)
    }
  }
)

suppliersRouter.post(
  '/:id/payments',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(paymentSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const supplierId = String(req.params.id)
      const data = req.body as z.infer<typeof paymentSchema>
      const branchId = data.branchId || auth.activeBranchId
      if (!branchId) {
        throw new AppError(400, 'BRANCH_REQUIRED', 'Active branch is required.')
      }
      if (!hasBranchAccess(auth, branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      if (data.idempotencyKey) {
        const dup = await prisma.supplierPayment.findUnique({
          where: {
            businessId_idempotencyKey: {
              businessId: auth.businessId,
              idempotencyKey: data.idempotencyKey,
            },
          },
        })
        if (dup) {
          res.status(200).json({ payment: { ...dup, amount: paisaToPkr(dup.amountPaisa) }, idempotentReplay: true })
          return
        }
      }

      const supplier = await prisma.supplier.findFirst({
        where: { id: supplierId, businessId: auth.businessId },
      })
      if (!supplier) {
        throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Supplier not found.')
      }

      const amountPaisa = pkrToPaisa(data.amount)
      let shiftId: string | null = null
      if (data.cashSource === 'DRAWER' && data.method === 'CASH') {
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

      const payment = await prisma.$transaction(async (tx) => {
        if (data.purchaseId) {
          const purchase = await tx.purchase.findFirst({
            where: {
              id: data.purchaseId,
              businessId: auth.businessId,
              supplierId: supplier.id,
              status: { in: ['COMPLETED', 'PARTIALLY_RETURNED'] },
            },
          })
          if (!purchase) {
            throw new AppError(404, 'PURCHASE_NOT_FOUND', 'Target completed purchase not found.')
          }
          const remainingPaisa = purchase.totalPaisa - purchase.paidPaisa
          if (amountPaisa > remainingPaisa) {
            throw new AppError(
              400,
              'OVERPAYMENT',
              `Payment (${paisaToPkr(amountPaisa)}) exceeds invoice remaining balance (${paisaToPkr(remainingPaisa)}).`
            )
          }
          const newPaidPaisa = purchase.paidPaisa + amountPaisa
          const paymentStatus: PurchasePaymentStatus =
            newPaidPaisa >= purchase.totalPaisa
              ? 'PAID'
              : newPaidPaisa > 0
                ? 'PARTIAL'
                : 'UNPAID'
          await tx.purchase.update({
            where: { id: purchase.id },
            data: { paidPaisa: newPaidPaisa, paymentStatus },
          })
        }

        return tx.supplierPayment.create({
          data: {
            businessId: auth.businessId,
            branchId,
            supplierId: supplier.id,
            purchaseId: data.purchaseId || null,
            idempotencyKey: data.idempotencyKey || null,
            method: data.method,
            cashSource: data.cashSource,
            shiftId,
            amountPaisa,
            paymentDate: data.paymentDate ? new Date(data.paymentDate) : new Date(),
            reference: data.reference || null,
            notes: data.notes || null,
            createdById: auth.userId,
          },
        })
      })

      res.status(201).json({
        payment: { ...payment, amount: paisaToPkr(payment.amountPaisa) },
      })
    } catch (err) {
      next(err)
    }
  }
)
