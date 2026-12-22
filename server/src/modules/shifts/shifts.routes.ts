import { Router } from 'express'
import { z } from 'zod'
import { CashMovementType, PaymentMethod } from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hasBranchAccess, requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { paisaToPkr, pkrToPaisa } from '../../lib/units.js'

const openShiftSchema = z.object({
  branchId: z.string().optional(),
  openingCash: z.number().min(0),
})

const cashMovementSchema = z.object({
  type: z.nativeEnum(CashMovementType),
  amount: z.number().positive(),
  reason: z.string().trim().min(2).max(200),
})

const closeShiftSchema = z.object({
  actualClosingCash: z.number().min(0),
  closingNotes: z.string().trim().max(300).optional(),
})

export const shiftsRouter = Router()

shiftsRouter.use(requireAuth)

async function computeShiftTotals(shiftId: string, openingCashPaisa: number) {
  const [
    cashPayments,
    cashRefunds,
    cashMovements,
    drawerRepayments,
    drawerSupplierPayments,
    drawerExpenses,
  ] = await Promise.all([
    prisma.orderPayment.aggregate({
      where: { shiftId, method: PaymentMethod.CASH },
      _sum: { amountPaisa: true },
    }),
    prisma.refund.aggregate({
      where: { shiftId, method: PaymentMethod.CASH },
      _sum: { amountPaisa: true },
    }),
    prisma.shiftCashMovement.findMany({
      where: { shiftId },
    }),
    prisma.customerRepayment.aggregate({
      where: { shiftId, method: PaymentMethod.CASH, cashSource: 'DRAWER' },
      _sum: { amountPaisa: true },
    }),
    prisma.supplierPayment.aggregate({
      where: { shiftId, method: PaymentMethod.CASH, cashSource: 'DRAWER' },
      _sum: { amountPaisa: true },
    }),
    prisma.expense.aggregate({
      where: { shiftId, method: PaymentMethod.CASH, cashSource: 'DRAWER', isSuperseded: false },
      _sum: { amountPaisa: true },
    }),
  ])

  const cashSalesPaisa = cashPayments._sum.amountPaisa ?? 0
  const cashRefundsPaisa = cashRefunds._sum.amountPaisa ?? 0
  const customerRepaymentsCashPaisa = drawerRepayments._sum.amountPaisa ?? 0
  const supplierPaymentsCashPaisa = drawerSupplierPayments._sum.amountPaisa ?? 0
  const expensesCashPaisa = drawerExpenses._sum.amountPaisa ?? 0
  const cashInPaisa = cashMovements
    .filter((m) => m.type === 'CASH_IN')
    .reduce((sum, m) => sum + m.amountPaisa, 0)
  const cashOutPaisa = cashMovements
    .filter((m) => m.type === 'CASH_OUT')
    .reduce((sum, m) => sum + m.amountPaisa, 0)

  const expectedCashPaisa =
    openingCashPaisa +
    cashSalesPaisa -
    cashRefundsPaisa +
    customerRepaymentsCashPaisa -
    supplierPaymentsCashPaisa -
    expensesCashPaisa +
    cashInPaisa -
    cashOutPaisa

  return {
    cashSalesPaisa,
    cashRefundsPaisa,
    customerRepaymentsCashPaisa,
    supplierPaymentsCashPaisa,
    expensesCashPaisa,
    cashInPaisa,
    cashOutPaisa,
    expectedCashPaisa,
  }
}

function serializeShift(
  shift: {
    id: string
    branchId: string
    cashierId: string
    cashier?: { id: string; fullName: string; username: string }
    status: string
    openingCashPaisa: number
    expectedCashPaisa: number | null
    actualClosingCashPaisa: number | null
    cashDifferencePaisa: number | null
    closingNotes: string | null
    openedAt: Date
    closedAt: Date | null
    cashMovements?: Array<{
      id: string
      type: CashMovementType
      amountPaisa: number
      reason: string
      createdAt: Date
    }>
  },
  liveTotals?: Awaited<ReturnType<typeof computeShiftTotals>>
) {
  const expectedPaisa =
    shift.status === 'OPEN' && liveTotals
      ? liveTotals.expectedCashPaisa
      : shift.expectedCashPaisa
  return {
    id: shift.id,
    branchId: shift.branchId,
    cashierId: shift.cashierId,
    cashier: shift.cashier ?? null,
    status: shift.status,
    openingCashPaisa: shift.openingCashPaisa,
    openingCash: paisaToPkr(shift.openingCashPaisa),
    cashSalesPaisa: liveTotals?.cashSalesPaisa ?? 0,
    cashSales: paisaToPkr(liveTotals?.cashSalesPaisa ?? 0),
    cashRefundsPaisa: liveTotals?.cashRefundsPaisa ?? 0,
    cashRefunds: paisaToPkr(liveTotals?.cashRefundsPaisa ?? 0),
    cashInPaisa: liveTotals?.cashInPaisa ?? 0,
    cashIn: paisaToPkr(liveTotals?.cashInPaisa ?? 0),
    cashOutPaisa: liveTotals?.cashOutPaisa ?? 0,
    cashOut: paisaToPkr(liveTotals?.cashOutPaisa ?? 0),
    expectedCashPaisa: expectedPaisa,
    expectedCash: expectedPaisa !== null ? paisaToPkr(expectedPaisa) : null,
    actualClosingCashPaisa: shift.actualClosingCashPaisa,
    actualClosingCash:
      shift.actualClosingCashPaisa !== null ? paisaToPkr(shift.actualClosingCashPaisa) : null,
    cashDifferencePaisa: shift.cashDifferencePaisa,
    cashDifference:
      shift.cashDifferencePaisa !== null ? paisaToPkr(shift.cashDifferencePaisa) : null,
    closingNotes: shift.closingNotes,
    openedAt: shift.openedAt,
    closedAt: shift.closedAt,
    cashMovements: (shift.cashMovements || []).map((m) => ({
      ...m,
      amount: paisaToPkr(m.amountPaisa),
    })),
  }
}

shiftsRouter.get('/current', async (req, res, next) => {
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

    const shift = await prisma.cashierShift.findFirst({
      where: {
        businessId: auth.businessId,
        branchId,
        status: 'OPEN',
      },
      include: {
        cashier: { select: { id: true, fullName: true, username: true } },
        cashMovements: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { openedAt: 'desc' },
    })

    if (!shift) {
      res.json({ shift: null })
      return
    }

    const totals = await computeShiftTotals(shift.id, shift.openingCashPaisa)
    res.json({ shift: serializeShift(shift, totals) })
  } catch (err) {
    next(err)
  }
})

shiftsRouter.get('/', async (req, res, next) => {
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

    const shifts = await prisma.cashierShift.findMany({
      where: { businessId: auth.businessId, branchId },
      include: {
        cashier: { select: { id: true, fullName: true, username: true } },
        cashMovements: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { openedAt: 'desc' },
      take: 30,
    })

    res.json({
      shifts: shifts.map((s) => serializeShift(s)),
    })
  } catch (err) {
    next(err)
  }
})

shiftsRouter.post(
  '/open',
  requireRoles('OWNER', 'MANAGER', 'CASHIER'),
  validateBody(openShiftSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof openShiftSchema>
      const branchId = data.branchId || auth.activeBranchId
      if (!branchId) {
        throw new AppError(400, 'BRANCH_REQUIRED', 'Active branch is required.')
      }
      if (!hasBranchAccess(auth, branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      const existingOpen = await prisma.cashierShift.findFirst({
        where: { businessId: auth.businessId, branchId, status: 'OPEN' },
      })
      if (existingOpen) {
        throw new AppError(409, 'SHIFT_ALREADY_OPEN', 'A shift is already open for this branch.')
      }

      const openingCashPaisa = pkrToPaisa(data.openingCash)
      const shift = await prisma.cashierShift.create({
        data: {
          businessId: auth.businessId,
          branchId,
          cashierId: auth.userId,
          status: 'OPEN',
          openingCashPaisa,
        },
        include: {
          cashier: { select: { id: true, fullName: true, username: true } },
          cashMovements: true,
        },
      })

      const totals = await computeShiftTotals(shift.id, shift.openingCashPaisa)
      res.status(201).json({ shift: serializeShift(shift, totals) })
    } catch (err) {
      next(err)
    }
  }
)

shiftsRouter.post(
  '/:id/cash-movement',
  requireRoles('OWNER', 'MANAGER', 'CASHIER'),
  validateBody(cashMovementSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const shiftId = String(req.params.id)
      const data = req.body as z.infer<typeof cashMovementSchema>

      const shift = await prisma.cashierShift.findFirst({
        where: { id: shiftId, businessId: auth.businessId, status: 'OPEN' },
      })
      if (!shift) {
        throw new AppError(404, 'OPEN_SHIFT_NOT_FOUND', 'Open shift not found.')
      }
      if (!hasBranchAccess(auth, shift.branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      if (data.type === 'CASH_OUT' && auth.role === 'CASHIER') {
        // Cashiers must be authorized or Manager/Owner for cash-out? Let's allow Owner/Manager for CASH_OUT or require role.
        throw new AppError(403, 'FORBIDDEN', 'Only Owner or Manager can record Cash Out.')
      }

      const amountPaisa = pkrToPaisa(data.amount)
      const movement = await prisma.shiftCashMovement.create({
        data: {
          shiftId: shift.id,
          businessId: auth.businessId,
          branchId: shift.branchId,
          type: data.type,
          amountPaisa,
          reason: data.reason,
          createdById: auth.userId,
        },
      })

      const totals = await computeShiftTotals(shift.id, shift.openingCashPaisa)
      res.status(201).json({
        movement: { ...movement, amount: paisaToPkr(movement.amountPaisa) },
        totals: {
          expectedCashPaisa: totals.expectedCashPaisa,
          expectedCash: paisaToPkr(totals.expectedCashPaisa),
        },
      })
    } catch (err) {
      next(err)
    }
  }
)

shiftsRouter.post(
  '/:id/close',
  requireRoles('OWNER', 'MANAGER', 'CASHIER'),
  validateBody(closeShiftSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const shiftId = String(req.params.id)
      const data = req.body as z.infer<typeof closeShiftSchema>

      const shift = await prisma.cashierShift.findFirst({
        where: { id: shiftId, businessId: auth.businessId, status: 'OPEN' },
      })
      if (!shift) {
        throw new AppError(404, 'OPEN_SHIFT_NOT_FOUND', 'Open shift not found.')
      }
      if (!hasBranchAccess(auth, shift.branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      const totals = await computeShiftTotals(shift.id, shift.openingCashPaisa)
      const actualClosingCashPaisa = pkrToPaisa(data.actualClosingCash)
      const cashDifferencePaisa = actualClosingCashPaisa - totals.expectedCashPaisa

      const closed = await prisma.cashierShift.update({
        where: { id: shift.id },
        data: {
          status: 'CLOSED',
          expectedCashPaisa: totals.expectedCashPaisa,
          actualClosingCashPaisa,
          cashDifferencePaisa,
          closingNotes: data.closingNotes || null,
          closedAt: new Date(),
        },
        include: {
          cashier: { select: { id: true, fullName: true, username: true } },
          cashMovements: { orderBy: { createdAt: 'desc' } },
        },
      })

      res.json({ shift: serializeShift(closed, totals) })
    } catch (err) {
      next(err)
    }
  }
)
