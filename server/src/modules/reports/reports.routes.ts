import { Router } from 'express'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hasBranchAccess, requireAuth, requireRoles } from '../../middleware/auth.js'
import { paisaToPkr } from '../../lib/units.js'

export const reportsRouter = Router()

reportsRouter.use(requireAuth)

/**
 * Computes UTC Date boundaries corresponding to calendar days in `timeZone` (e.g. Asia/Karachi).
 */
function resolveDateRange(
  range: string | undefined,
  timeZone: string,
  fromStr?: string,
  toStr?: string
): { start: Date; end: Date; label: string } {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })

  // Estimate offset in ms for the target timezone at `now`
  const now = new Date()
  const utcParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now)
  const tzParts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now)

  const toDate = (parts: Intl.DateTimeFormatPart[]) => {
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0)
    return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  }
  const offsetMs = toDate(tzParts) - toDate(utcParts)

  const todayYmd = fmt.format(now) // YYYY-MM-DD in business timezone
  const parseYmdStart = (ymd: string) => {
    const [y, m, d] = ymd.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - offsetMs)
  }
  const parseYmdEnd = (ymd: string) => {
    const [y, m, d] = ymd.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - offsetMs)
  }

  if (range === 'custom' && fromStr && toStr) {
    return {
      start: parseYmdStart(fromStr),
      end: parseYmdEnd(toStr),
      label: `${fromStr} to ${toStr}`,
    }
  }

  const todayStart = parseYmdStart(todayYmd)
  const todayEnd = parseYmdEnd(todayYmd)

  if (range === 'yesterday') {
    return {
      start: new Date(todayStart.getTime() - 86400_000),
      end: new Date(todayEnd.getTime() - 86400_000),
      label: 'Yesterday',
    }
  }
  if (range === 'week') {
    return {
      start: new Date(todayStart.getTime() - 6 * 86400_000),
      end: todayEnd,
      label: 'Last 7 Days',
    }
  }
  if (range === 'month') {
    const [y, m] = todayYmd.split('-').map(Number)
    const monthStartYmd = `${y}-${String(m).padStart(2, '0')}-01`
    return {
      start: parseYmdStart(monthStartYmd),
      end: todayEnd,
      label: 'This Month',
    }
  }

  return { start: todayStart, end: todayEnd, label: 'Today' }
}

reportsRouter.get('/dashboard', async (req, res, next) => {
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

    const business = await prisma.business.findUniqueOrThrow({
      where: { id: auth.businessId },
      select: { timezone: true },
    })
    const timeZone = business.timezone || 'Asia/Karachi'
    const range = typeof req.query.range === 'string' ? req.query.range : 'today'
    const { start, end, label } = resolveDateRange(
      range,
      timeZone,
      typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
      typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined
    )

    const [orders, expenses, inventoryItems, expiringBatches, suppliers, customers] =
      await Promise.all([
        prisma.order.findMany({
          where: {
            businessId: auth.businessId,
            branchId,
            status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
            completedAt: { gte: start, lte: end },
          },
          include: {
            items: true,
            payments: true,
            refunds: true,
            cashier: { select: { id: true, fullName: true } },
          },
          orderBy: { completedAt: 'desc' },
        }),
        prisma.expense.findMany({
          where: {
            businessId: auth.businessId,
            branchId,
            isSuperseded: false,
            expenseDate: { gte: start, lte: end },
          },
        }),
        prisma.inventoryItem.findMany({
          where: { businessId: auth.businessId, branchId, isActive: true },
        }),
        prisma.productionBatch.findMany({
          where: {
            businessId: auth.businessId,
            branchId,
            status: 'COMPLETED',
            remainingQty: { gt: 0 },
            expiryDate: { not: null, lte: new Date(Date.now() + 3 * 86400_000) },
          },
          orderBy: { expiryDate: 'asc' },
          take: 10,
        }),
        prisma.supplier.findMany({
          where: { businessId: auth.businessId, isArchived: false },
          include: {
            purchases: {
              where: { status: { in: ['COMPLETED', 'PARTIALLY_RETURNED', 'RETURNED'] } },
              select: { totalPaisa: true },
            },
            payments: { select: { amountPaisa: true } },
            purchaseReturns: {
              where: { settlement: 'SUPPLIER_CREDIT' },
              select: { totalAmountPaisa: true },
            },
          },
        }),
        prisma.customer.findMany({
          where: { businessId: auth.businessId, isArchived: false },
          include: {
            orders: {
              where: { status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] } },
              select: { creditAmountPaisa: true, creditPaidPaisa: true },
            },
          },
        }),
      ])

    let grossSalesPaisa = 0
    let discountsPaisa = 0
    let taxesPaisa = 0
    let refundsPaisa = 0
    let totalOrderBilledExTaxPaisa = 0
    let cogsPaisa = 0
    let incompleteCostCount = 0

    const productMap = new Map<string, { name: string; qty: number; revenuePaisa: number }>()
    const variantMap = new Map<string, { name: string; qty: number; revenuePaisa: number }>()
    const paymentBreakdown = new Map<string, number>()
    const trendMap = new Map<string, number>()

    const dayFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      month: 'short',
      day: '2-digit',
    })

    for (const o of orders) {
      grossSalesPaisa += o.subtotalPaisa
      discountsPaisa += o.itemDiscountTotalPaisa + o.orderDiscountPaisa
      taxesPaisa += o.taxPaisa
      totalOrderBilledExTaxPaisa += o.totalPaisa - o.taxPaisa
      refundsPaisa += o.refunds.reduce((s, r) => s + r.amountPaisa, 0)

      const dayKey = dayFmt.format(o.completedAt || o.createdAt)
      trendMap.set(dayKey, (trendMap.get(dayKey) || 0) + o.totalPaisa)

      for (const p of o.payments) {
        paymentBreakdown.set(p.method, (paymentBreakdown.get(p.method) || 0) + p.amountPaisa)
      }

      for (const item of o.items) {
        const netQty = Math.max(0, item.quantity - item.refundedQty)
        if (item.unitCostPaisa !== null && item.unitCostPaisa !== undefined) {
          cogsPaisa += item.unitCostPaisa * netQty
        } else if (netQty > 0) {
          incompleteCostCount += 1
        }

        const pPrev = productMap.get(item.productName) || {
          name: item.productName,
          qty: 0,
          revenuePaisa: 0,
        }
        pPrev.qty += item.quantity
        pPrev.revenuePaisa += item.lineTotalPaisa
        productMap.set(item.productName, pPrev)

        if (item.variantName) {
          const vKey = `${item.productName} (${item.variantName})`
          const vPrev = variantMap.get(vKey) || { name: vKey, qty: 0, revenuePaisa: 0 }
          vPrev.qty += item.quantity
          vPrev.revenuePaisa += item.lineTotalPaisa
          variantMap.set(vKey, vPrev)
        }
      }
    }

    const netSalesPaisa = Math.max(0, totalOrderBilledExTaxPaisa - refundsPaisa)
    const operatingExpensesPaisa = expenses.reduce((s, e) => s + e.amountPaisa, 0)
    const grossProfitPaisa = netSalesPaisa - cogsPaisa
    const netOperatingProfitPaisa = grossProfitPaisa - operatingExpensesPaisa

    const customerReceivablePaisa = customers.reduce(
      (sum, c) =>
        sum +
        c.orders.reduce(
          (os, o) => os + Math.max(0, o.creditAmountPaisa - o.creditPaidPaisa),
          0
        ),
      0
    )

    const supplierPayablePaisa = suppliers.reduce((sum, s) => {
      const opening =
        s.openingBalanceDirection === 'PAYABLE'
          ? s.openingBalancePaisa
          : -s.openingBalancePaisa
      const pur = s.purchases.reduce((a, p) => a + p.totalPaisa, 0)
      const pay = s.payments.reduce((a, p) => a + p.amountPaisa, 0)
      const ret = s.purchaseReturns.reduce((a, r) => a + r.totalAmountPaisa, 0)
      return sum + (opening + pur - pay - ret)
    }, 0)

    const lowStock = inventoryItems
      .filter((i) => Number(i.currentStock) <= Number(i.lowStockThreshold))
      .map((i) => ({
        id: i.id,
        name: i.name,
        currentStock: Number(i.currentStock),
        lowStockThreshold: Number(i.lowStockThreshold),
        baseUnit: i.baseUnit,
      }))

    const completedCount = orders.filter((o) => o.status !== 'REFUNDED').length
    const avgOrderValuePaisa =
      completedCount > 0 ? Math.round(netSalesPaisa / completedCount) : 0

    const canSeeProfit = auth.role === 'OWNER' || auth.role === 'MANAGER'

    res.json({
      rangeLabel: label,
      timeZone,
      kpis: {
        grossSales: paisaToPkr(grossSalesPaisa),
        discounts: paisaToPkr(discountsPaisa),
        refunds: paisaToPkr(refundsPaisa),
        taxesCollected: paisaToPkr(taxesPaisa),
        netSales: paisaToPkr(netSalesPaisa),
        orderCount: completedCount,
        averageOrderValue: paisaToPkr(avgOrderValuePaisa),
        ...(canSeeProfit
          ? {
              cogs: paisaToPkr(cogsPaisa),
              grossProfit: paisaToPkr(grossProfitPaisa),
              operatingExpenses: paisaToPkr(operatingExpensesPaisa),
              netOperatingProfit: paisaToPkr(netOperatingProfitPaisa),
              costDataComplete: incompleteCostCount === 0,
              incompleteCostItemsCount: incompleteCostCount,
            }
          : {}),
        customerOutstanding: paisaToPkr(customerReceivablePaisa),
        supplierOutstanding: paisaToPkr(supplierPayablePaisa),
      },
      salesTrend: Array.from(trendMap.entries()).map(([date, totalPaisa]) => ({
        date,
        sales: paisaToPkr(totalPaisa),
      })),
      paymentBreakdown: Array.from(paymentBreakdown.entries()).map(([method, amountPaisa]) => ({
        method,
        amount: paisaToPkr(amountPaisa),
      })),
      topProducts: Array.from(productMap.values())
        .sort((a, b) => b.revenuePaisa - a.revenuePaisa)
        .slice(0, 8)
        .map((p) => ({ name: p.name, qty: p.qty, revenue: paisaToPkr(p.revenuePaisa) })),
      topVariants: Array.from(variantMap.values())
        .sort((a, b) => b.revenuePaisa - a.revenuePaisa)
        .slice(0, 8)
        .map((v) => ({ name: v.name, qty: v.qty, revenue: paisaToPkr(v.revenuePaisa) })),
      lowStock,
      expiringBatches: expiringBatches.map((b) => ({
        id: b.id,
        batchNumber: b.batchNumber,
        remainingQty: Number(b.remainingQty),
        unit: b.unit,
        expiryDate: b.expiryDate,
      })),
      recentOrders: orders.slice(0, 10).map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customerName || 'Walk-in',
        total: paisaToPkr(o.totalPaisa),
        status: o.status,
        completedAt: o.completedAt,
      })),
    })
  } catch (err) {
    next(err)
  }
})

reportsRouter.get('/sales', async (req, res, next) => {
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

    const business = await prisma.business.findUniqueOrThrow({
      where: { id: auth.businessId },
      select: { timezone: true },
    })
    const { start, end, label } = resolveDateRange(
      typeof req.query.range === 'string' ? req.query.range : 'month',
      business.timezone || 'Asia/Karachi',
      typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
      typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined
    )

    const orders = await prisma.order.findMany({
      where: {
        businessId: auth.businessId,
        branchId,
        status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
        completedAt: { gte: start, lte: end },
      },
      include: {
        items: true,
        payments: true,
        refunds: true,
        cashier: { select: { id: true, fullName: true } },
      },
    })

    const byProduct = new Map<string, { name: string; qty: number; revenuePaisa: number }>()
    const byCashier = new Map<string, { name: string; orders: number; totalPaisa: number }>()
    const byOrderType = new Map<string, { orderType: string; orders: number; totalPaisa: number }>()
    const byPayment = new Map<string, number>()

    for (const o of orders) {
      const cName = o.cashier?.fullName || 'Unknown'
      const cPrev = byCashier.get(cName) || { name: cName, orders: 0, totalPaisa: 0 }
      cPrev.orders += 1
      cPrev.totalPaisa += o.totalPaisa
      byCashier.set(cName, cPrev)

      const otPrev = byOrderType.get(o.orderType) || {
        orderType: o.orderType,
        orders: 0,
        totalPaisa: 0,
      }
      otPrev.orders += 1
      otPrev.totalPaisa += o.totalPaisa
      byOrderType.set(o.orderType, otPrev)

      for (const p of o.payments) {
        byPayment.set(p.method, (byPayment.get(p.method) || 0) + p.amountPaisa)
      }

      for (const item of o.items) {
        const pPrev = byProduct.get(item.productName) || {
          name: item.productName,
          qty: 0,
          revenuePaisa: 0,
        }
        pPrev.qty += item.quantity
        pPrev.revenuePaisa += item.lineTotalPaisa
        byProduct.set(item.productName, pPrev)
      }
    }

    res.json({
      rangeLabel: label,
      orderCount: orders.length,
      byProduct: Array.from(byProduct.values()).map((p) => ({
        name: p.name,
        qty: p.qty,
        revenue: paisaToPkr(p.revenuePaisa),
      })),
      byCashier: Array.from(byCashier.values()).map((c) => ({
        name: c.name,
        orders: c.orders,
        total: paisaToPkr(c.totalPaisa),
      })),
      byOrderType: Array.from(byOrderType.values()).map((t) => ({
        orderType: t.orderType,
        orders: t.orders,
        total: paisaToPkr(t.totalPaisa),
      })),
      byPaymentMethod: Array.from(byPayment.entries()).map(([method, amountPaisa]) => ({
        method,
        amount: paisaToPkr(amountPaisa),
      })),
    })
  } catch (err) {
    next(err)
  }
})

reportsRouter.get('/inventory-production', async (req, res, next) => {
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

    const business = await prisma.business.findUniqueOrThrow({
      where: { id: auth.businessId },
      select: { timezone: true },
    })
    const { start, end, label } = resolveDateRange(
      typeof req.query.range === 'string' ? req.query.range : 'month',
      business.timezone || 'Asia/Karachi',
      typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
      typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined
    )

    const [items, movements, batches] = await Promise.all([
      prisma.inventoryItem.findMany({
        where: { businessId: auth.businessId, branchId, isActive: true },
        orderBy: { name: 'asc' },
      }),
      prisma.stockMovement.findMany({
        where: {
          businessId: auth.businessId,
          branchId,
          createdAt: { gte: start, lte: end },
        },
        include: { inventoryItem: { select: { name: true, baseUnit: true } } },
        orderBy: { createdAt: 'desc' },
        take: 150,
      }),
      prisma.productionBatch.findMany({
        where: {
          businessId: auth.businessId,
          branchId,
          producedAt: { gte: start, lte: end },
        },
        orderBy: { producedAt: 'desc' },
      }),
    ])

    const now = new Date()
    let totalValuationPaisa: number | null = 0
    for (const item of items) {
      if (item.unitCostPaisa === null || item.unitCostPaisa === undefined) {
        totalValuationPaisa = null
        break
      }
      totalValuationPaisa += Math.round(Number(item.currentStock) * item.unitCostPaisa)
    }

    res.json({
      rangeLabel: label,
      totalValuation: totalValuationPaisa !== null ? paisaToPkr(totalValuationPaisa) : null,
      stock: items.map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        currentStock: Number(i.currentStock),
        lowStockThreshold: Number(i.lowStockThreshold),
        isLowStock: Number(i.currentStock) <= Number(i.lowStockThreshold),
        baseUnit: i.baseUnit,
        unitCost: i.unitCostPaisa !== null ? paisaToPkr(i.unitCostPaisa) : null,
      })),
      batches: batches.map((b) => ({
        id: b.id,
        batchNumber: b.batchNumber,
        mode: b.mode,
        status: b.status,
        producedQty: Number(b.producedQty),
        remainingQty: Number(b.remainingQty),
        wastedQty: Number(b.wastedQty),
        unit: b.unit,
        expiryDate: b.expiryDate,
        isExpired: Boolean(b.expiryDate && b.expiryDate <= now),
        totalCost: b.totalCostPaisa !== null ? paisaToPkr(b.totalCostPaisa) : null,
      })),
      movements: movements.map((m) => ({
        id: m.id,
        itemName: m.inventoryItem.name,
        type: m.type,
        normalizedDelta: Number(m.normalizedDelta),
        baseUnit: m.inventoryItem.baseUnit,
        balanceAfter: Number(m.balanceAfter),
        note: m.note,
        createdAt: m.createdAt,
      })),
    })
  } catch (err) {
    next(err)
  }
})

reportsRouter.get(
  '/business',
  requireRoles('OWNER', 'MANAGER'),
  async (req, res, next) => {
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

      const business = await prisma.business.findUniqueOrThrow({
        where: { id: auth.businessId },
        select: { timezone: true },
      })
      const { start, end, label } = resolveDateRange(
        typeof req.query.range === 'string' ? req.query.range : 'month',
        business.timezone || 'Asia/Karachi',
        typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
        typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined
      )

      const [purchases, supplierPayments, expenses, repayments, shifts] = await Promise.all([
        prisma.purchase.findMany({
          where: {
            businessId: auth.businessId,
            branchId,
            status: { in: ['COMPLETED', 'PARTIALLY_RETURNED', 'RETURNED'] },
            purchaseDate: { gte: start, lte: end },
          },
          include: { supplier: { select: { name: true } } },
        }),
        prisma.supplierPayment.findMany({
          where: {
            businessId: auth.businessId,
            branchId,
            paymentDate: { gte: start, lte: end },
          },
          include: { supplier: { select: { name: true } } },
        }),
        prisma.expense.findMany({
          where: {
            businessId: auth.businessId,
            branchId,
            isSuperseded: false,
            expenseDate: { gte: start, lte: end },
          },
          include: { category: { select: { name: true } } },
        }),
        prisma.customerRepayment.findMany({
          where: {
            businessId: auth.businessId,
            branchId,
            paidAt: { gte: start, lte: end },
          },
          include: { customer: { select: { name: true } } },
        }),
        prisma.cashierShift.findMany({
          where: {
            businessId: auth.businessId,
            branchId,
            openedAt: { gte: start, lte: end },
          },
          include: { cashier: { select: { fullName: true } } },
          orderBy: { openedAt: 'desc' },
        }),
      ])

      const expensesByCategory = new Map<string, number>()
      for (const e of expenses) {
        const cat = e.category?.name || 'Other'
        expensesByCategory.set(cat, (expensesByCategory.get(cat) || 0) + e.amountPaisa)
      }

      res.json({
        rangeLabel: label,
        reportType: 'Operational Management Report',
        totals: {
          purchasesTotal: paisaToPkr(purchases.reduce((s, p) => s + p.totalPaisa, 0)),
          supplierPaymentsTotal: paisaToPkr(
            supplierPayments.reduce((s, p) => s + p.amountPaisa, 0)
          ),
          expensesTotal: paisaToPkr(expenses.reduce((s, e) => s + e.amountPaisa, 0)),
          customerRepaymentsTotal: paisaToPkr(
            repayments.reduce((s, r) => s + r.amountPaisa, 0)
          ),
        },
        expensesByCategory: Array.from(expensesByCategory.entries()).map(([category, amountPaisa]) => ({
          category,
          amount: paisaToPkr(amountPaisa),
        })),
        shifts: shifts.map((s) => ({
          id: s.id,
          cashier: s.cashier?.fullName || 'Staff',
          status: s.status,
          openingCash: paisaToPkr(s.openingCashPaisa),
          expectedCash: s.expectedCashPaisa !== null ? paisaToPkr(s.expectedCashPaisa) : null,
          actualClosingCash:
            s.actualClosingCashPaisa !== null ? paisaToPkr(s.actualClosingCashPaisa) : null,
          cashDifference:
            s.cashDifferencePaisa !== null ? paisaToPkr(s.cashDifferencePaisa) : null,
          openedAt: s.openedAt,
          closedAt: s.closedAt,
        })),
      })
    } catch (err) {
      next(err)
    }
  }
)
