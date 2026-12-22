import { Router } from 'express'
import { z } from 'zod'
import { CashSource, PaymentMethod, PaymentStatus } from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hasBranchAccess, requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { paisaToPkr, pkrToPaisa } from '../../lib/units.js'

const customerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(4).max(40),
  email: z.string().trim().email().nullable().optional().or(z.literal('')),
  address: z.string().trim().max(250).nullable().optional(),
  creditLimit: z.number().min(0).nullable().optional(),
  notes: z.string().trim().max(400).nullable().optional(),
})

const repaymentSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  branchId: z.string().optional(),
  orderId: z.string().optional(),
  method: z.nativeEnum(PaymentMethod).default('CASH'),
  cashSource: z.nativeEnum(CashSource).default('DRAWER'),
  amount: z.number().positive(),
  reference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(250).optional(),
})

export const customersRouter = Router()

customersRouter.use(requireAuth)

async function computeCustomerStats(customerId: string) {
  const orders = await prisma.order.findMany({
    where: {
      customerId,
      status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
    },
    select: {
      totalPaisa: true,
      creditAmountPaisa: true,
      creditPaidPaisa: true,
      status: true,
    },
  })

  const totalPurchasesPaisa = orders
    .filter((o) => o.status !== 'REFUNDED')
    .reduce((sum, o) => sum + o.totalPaisa, 0)

  const outstandingCreditPaisa = orders
    .filter((o) => o.status !== 'REFUNDED')
    .reduce((sum, o) => sum + Math.max(0, o.creditAmountPaisa - o.creditPaidPaisa), 0)

  return {
    orderCount: orders.length,
    totalPurchasesPaisa,
    outstandingCreditPaisa,
  }
}

customersRouter.get('/', async (req, res, next) => {
  try {
    const auth = req.auth!
    const includeArchived = req.query.includeArchived === 'true'
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : ''

    const customers = await prisma.customer.findMany({
      where: {
        businessId: auth.businessId,
        ...(includeArchived ? {} : { isArchived: false }),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ name: 'asc' }],
    })

    const enriched = await Promise.all(
      customers.map(async (c) => {
        const stats = await computeCustomerStats(c.id)
        return {
          ...c,
          creditLimit: c.creditLimitPaisa !== null ? paisaToPkr(c.creditLimitPaisa) : null,
          orderCount: stats.orderCount,
          totalPurchases: paisaToPkr(stats.totalPurchasesPaisa),
          outstandingCreditPaisa: stats.outstandingCreditPaisa,
          outstandingCredit: paisaToPkr(stats.outstandingCreditPaisa),
        }
      })
    )

    res.json({ customers: enriched })
  } catch (err) {
    next(err)
  }
})

customersRouter.get('/:id', async (req, res, next) => {
  try {
    const auth = req.auth!
    const id = String(req.params.id)
    const customer = await prisma.customer.findFirst({
      where: { id, businessId: auth.businessId },
      include: {
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            orderNumber: true,
            status: true,
            paymentStatus: true,
            totalPaisa: true,
            paidPaisa: true,
            creditAmountPaisa: true,
            creditPaidPaisa: true,
            creditDueDate: true,
            createdAt: true,
          },
        },
        repayments: {
          orderBy: { paidAt: 'desc' },
          take: 50,
        },
      },
    })
    if (!customer) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.')
    }

    const stats = await computeCustomerStats(customer.id)
    res.json({
      customer: {
        ...customer,
        creditLimit:
          customer.creditLimitPaisa !== null ? paisaToPkr(customer.creditLimitPaisa) : null,
        totalPurchases: paisaToPkr(stats.totalPurchasesPaisa),
        outstandingCreditPaisa: stats.outstandingCreditPaisa,
        outstandingCredit: paisaToPkr(stats.outstandingCreditPaisa),
        orders: customer.orders.map((o) => ({
          ...o,
          total: paisaToPkr(o.totalPaisa),
          paid: paisaToPkr(o.paidPaisa),
          creditAmount: paisaToPkr(o.creditAmountPaisa),
          creditPaid: paisaToPkr(o.creditPaidPaisa),
          creditRemaining: paisaToPkr(Math.max(0, o.creditAmountPaisa - o.creditPaidPaisa)),
        })),
        repayments: customer.repayments.map((r) => ({
          ...r,
          amount: paisaToPkr(r.amountPaisa),
        })),
      },
    })
  } catch (err) {
    next(err)
  }
})

customersRouter.post(
  '/',
  requireRoles('OWNER', 'MANAGER', 'CASHIER'),
  validateBody(customerSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof customerSchema>

      const customer = await prisma.customer.create({
        data: {
          businessId: auth.businessId,
          name: data.name,
          phone: data.phone,
          email: data.email || null,
          address: data.address || null,
          creditLimitPaisa:
            data.creditLimit !== null && data.creditLimit !== undefined
              ? pkrToPaisa(data.creditLimit)
              : null,
          notes: data.notes || null,
        },
      })

      res.status(201).json({
        customer: {
          ...customer,
          creditLimit:
            customer.creditLimitPaisa !== null ? paisaToPkr(customer.creditLimitPaisa) : null,
          totalPurchases: 0,
          outstandingCredit: 0,
        },
      })
    } catch (err) {
      next(err)
    }
  }
)

customersRouter.patch(
  '/:id',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(customerSchema.partial()),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const data = req.body as Partial<z.infer<typeof customerSchema>>

      const existing = await prisma.customer.findFirst({
        where: { id, businessId: auth.businessId },
      })
      if (!existing) {
        throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.')
      }

      const updated = await prisma.customer.update({
        where: { id: existing.id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.email !== undefined ? { email: data.email || null } : {}),
          ...(data.address !== undefined ? { address: data.address } : {}),
          ...(data.creditLimit !== undefined
            ? {
                creditLimitPaisa:
                  data.creditLimit !== null ? pkrToPaisa(data.creditLimit) : null,
              }
            : {}),
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
        },
      })

      res.json({ customer: updated })
    } catch (err) {
      next(err)
    }
  }
)

customersRouter.patch(
  '/:id/archive',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(z.object({ isArchived: z.boolean() })),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const { isArchived } = req.body as { isArchived: boolean }

      const existing = await prisma.customer.findFirst({
        where: { id, businessId: auth.businessId },
      })
      if (!existing) {
        throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.')
      }

      const updated = await prisma.customer.update({
        where: { id: existing.id },
        data: { isArchived },
      })
      res.json({ id: updated.id, isArchived: updated.isArchived })
    } catch (err) {
      next(err)
    }
  }
)

customersRouter.post(
  '/:id/repayments',
  requireRoles('OWNER', 'MANAGER', 'CASHIER'),
  validateBody(repaymentSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const customerId = String(req.params.id)
      const data = req.body as z.infer<typeof repaymentSchema>
      const branchId = data.branchId || auth.activeBranchId
      if (!branchId) {
        throw new AppError(400, 'BRANCH_REQUIRED', 'Active branch is required.')
      }
      if (!hasBranchAccess(auth, branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      if (data.idempotencyKey) {
        const dup = await prisma.customerRepayment.findUnique({
          where: {
            businessId_idempotencyKey: {
              businessId: auth.businessId,
              idempotencyKey: data.idempotencyKey,
            },
          },
        })
        if (dup) {
          res.status(200).json({
            repayment: { ...dup, amount: paisaToPkr(dup.amountPaisa) },
            idempotentReplay: true,
          })
          return
        }
      }

      const customer = await prisma.customer.findFirst({
        where: { id: customerId, businessId: auth.businessId },
      })
      if (!customer) {
        throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.')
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
            'An open cashier shift is required to receive cash into the drawer.'
          )
        }
        shiftId = openShift.id
      }

      const repayment = await prisma.$transaction(async (tx) => {
        const creditOrders = await tx.order.findMany({
          where: {
            businessId: auth.businessId,
            customerId: customer.id,
            status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] },
            ...(data.orderId ? { id: data.orderId } : {}),
          },
          orderBy: { createdAt: 'asc' },
        })

        const totalOutstandingPaisa = creditOrders.reduce(
          (sum, o) => sum + Math.max(0, o.creditAmountPaisa - o.creditPaidPaisa),
          0
        )

        if (amountPaisa > totalOutstandingPaisa) {
          throw new AppError(
            400,
            'OVERPAYMENT',
            `Repayment (${paisaToPkr(amountPaisa)}) exceeds outstanding balance (${paisaToPkr(totalOutstandingPaisa)}).`
          )
        }

        let remainingToAllocate = amountPaisa
        for (const o of creditOrders) {
          if (remainingToAllocate <= 0) break
          const owed = Math.max(0, o.creditAmountPaisa - o.creditPaidPaisa)
          if (owed <= 0) continue
          const apply = Math.min(owed, remainingToAllocate)
          const newCreditPaid = o.creditPaidPaisa + apply
          const newPaymentStatus: PaymentStatus =
            newCreditPaid >= o.creditAmountPaisa ? 'PAID' : 'PARTIAL'
          await tx.order.update({
            where: { id: o.id },
            data: {
              creditPaidPaisa: newCreditPaid,
              paymentStatus: newPaymentStatus,
            },
          })
          remainingToAllocate -= apply
        }

        return tx.customerRepayment.create({
          data: {
            businessId: auth.businessId,
            branchId,
            customerId: customer.id,
            orderId: data.orderId || null,
            idempotencyKey: data.idempotencyKey || null,
            method: data.method,
            cashSource: data.cashSource,
            shiftId,
            amountPaisa,
            reference: data.reference || null,
            notes: data.notes || null,
            createdById: auth.userId,
          },
        })
      })

      res.status(201).json({
        repayment: { ...repayment, amount: paisaToPkr(repayment.amountPaisa) },
      })
    } catch (err) {
      next(err)
    }
  }
)
