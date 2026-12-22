import { Router } from 'express'
import { z } from 'zod'
import {
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  StockDisposition,
  StockMovementType,
} from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hasBranchAccess, requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import {
  calculateRecipeCostPaisa,
  computeInventoryConsumption,
  paisaToPkr,
  pkrToPaisa,
  validateModifierSelections,
  type ConsumptionRequirement,
} from '../../lib/units.js'

const discountSchema = z.object({
  type: z.enum(['FIXED', 'PERCENT']),
  value: z.number().min(0),
  reason: z.string().trim().max(200).optional(),
})

const orderItemInputSchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().nullable().optional(),
  selectedOptionIds: z.array(z.string()).default([]),
  quantity: z.number().int().min(1).max(200),
  discount: discountSchema.optional(),
  notes: z.string().trim().max(200).optional(),
})

const paymentInputSchema = z.object({
  method: z.nativeEnum(PaymentMethod),
  amount: z.number().min(0),
  tendered: z.number().min(0).optional(),
  reference: z.string().trim().max(120).optional(),
})

const holdOrderSchema = z.object({
  heldOrderId: z.string().optional(),
  branchId: z.string().optional(),
  orderType: z.nativeEnum(OrderType).default('TAKEAWAY'),
  customerName: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(300).optional(),
  discount: discountSchema.optional(),
  items: z.array(orderItemInputSchema).min(1, 'At least one item is required'),
})

const checkoutSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  heldOrderId: z.string().optional(),
  branchId: z.string().optional(),
  orderType: z.nativeEnum(OrderType).default('TAKEAWAY'),
  customerId: z.string().optional(),
  customerName: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(300).optional(),
  discount: discountSchema.optional(),
  items: z.array(orderItemInputSchema).min(1, 'At least one item is required'),
  payments: z.array(paymentInputSchema).default([]),
  allowCredit: z.boolean().optional().default(false),
  creditDueDate: z.string().datetime().optional(),
  expectedTotalPaisa: z.number().int().min(0).optional(),
  confirmUpdatedTotal: z.boolean().optional().default(false),
  allowInsufficientStockOverride: z.boolean().optional().default(false),
})

const refundSchema = z.object({
  method: z.nativeEnum(PaymentMethod).default('CASH'),
  reason: z.string().trim().min(2).max(250),
  items: z
    .array(
      z.object({
        orderItemId: z.string().min(1),
        quantity: z.number().int().min(1),
        stockDisposition: z.nativeEnum(StockDisposition).default('NONE'),
      })
    )
    .min(1),
})

export const ordersRouter = Router()

ordersRouter.use(requireAuth)

function computeDiscountPaisa(
  eligiblePaisa: number,
  discount?: { type: 'FIXED' | 'PERCENT'; value: number }
): { discountType: string | null; discountValue: number; discountPaisa: number } {
  if (!discount || discount.value <= 0 || eligiblePaisa <= 0) {
    return { discountType: null, discountValue: 0, discountPaisa: 0 }
  }
  if (discount.type === 'PERCENT') {
    if (discount.value > 100) {
      throw new AppError(400, 'INVALID_DISCOUNT', 'Percentage discount cannot exceed 100%.')
    }
    const bps = Math.round(discount.value * 100)
    const amount = Math.round((eligiblePaisa * bps) / 10000)
    return {
      discountType: 'PERCENT',
      discountValue: bps,
      discountPaisa: Math.min(eligiblePaisa, amount),
    }
  }
  const fixedPaisa = pkrToPaisa(discount.value)
  if (fixedPaisa > eligiblePaisa) {
    throw new AppError(400, 'EXCESSIVE_DISCOUNT', 'Discount cannot exceed eligible amount.')
  }
  return {
    discountType: 'FIXED',
    discountValue: fixedPaisa,
    discountPaisa: fixedPaisa,
  }
}

async function generateOrderNumber(tx: Prisma.TransactionClient, branchId: string): Promise<string> {
  const seq = await tx.orderSequence.upsert({
    where: { branchId },
    update: { lastSeq: { increment: 1 } },
    create: { branchId, lastSeq: 1 },
  })
  return `ORD-${String(seq.lastSeq).padStart(4, '0')}`
}

async function buildValidatedOrder(params: {
  businessId: string
  branchId: string
  userRole: string
  items: z.infer<typeof orderItemInputSchema>[]
  orderDiscount?: z.infer<typeof discountSchema>
}) {
  const [business, enabledModules, products] = await Promise.all([
    prisma.business.findUniqueOrThrow({ where: { id: params.businessId } }),
    prisma.businessModule.findMany({
      where: { businessId: params.businessId, enabled: true },
      select: { moduleKey: true },
    }),
    prisma.product.findMany({
      where: {
        id: { in: [...new Set(params.items.map((i) => i.productId))] },
        businessId: params.businessId,
      },
      include: {
        variants: true,
        directInventoryItem: true,
        branchAvailability: { where: { branchId: params.branchId } },
        modifierGroups: {
          include: {
            group: {
              include: {
                options: { include: { inventoryItem: true } },
              },
            },
          },
        },
        recipeItems: { include: { inventoryItem: true } },
      },
    }),
  ])

  const enabledSet = new Set(enabledModules.map((m) => m.moduleKey))
  const productMap = new Map(products.map((p) => [p.id, p]))

  let subtotalPaisa = 0
  let itemDiscountTotalPaisa = 0

  const preparedItems: Array<{
    productId: string
    variantId: string | null
    productName: string
    variantName: string | null
    modifiersSnapshot: Array<{ id: string; name: string; additionalPricePaisa: number }>
    quantity: number
    unitPricePaisa: number
    modifiersTotalPaisa: number
    discountType: string | null
    discountValue: number
    discountPaisa: number
    lineTotalPaisa: number
    unitCostPaisa: number | null
    notes: string | null
    consumptionSnapshot: ConsumptionRequirement[]
  }> = []

  const aggregatedConsumption = new Map<string, ConsumptionRequirement>()

  for (const line of params.items) {
    const product = productMap.get(line.productId)
    if (!product || product.isArchived || !product.isActive || !product.isAvailable) {
      throw new AppError(
        400,
        'PRODUCT_UNAVAILABLE',
        `Product "${product?.name || line.productId}" is unavailable.`
      )
    }

    if (!enabledSet.has(product.moduleKey)) {
      throw new AppError(
        400,
        'MODULE_DISABLED',
        `Module for "${product.name}" is currently disabled.`
      )
    }

    const branchOverride = product.branchAvailability[0]
    if (branchOverride && !branchOverride.isAvailable) {
      throw new AppError(
        400,
        'BRANCH_PRODUCT_UNAVAILABLE',
        `"${product.name}" is unavailable at this branch.`
      )
    }

    let unitPricePaisa = branchOverride?.priceOverridePaisa ?? product.sellingPricePaisa
    let variantName: string | null = null
    if (line.variantId) {
      const variant = product.variants.find((v) => v.id === line.variantId)
      if (!variant || !variant.isAvailable) {
        throw new AppError(
          400,
          'VARIANT_UNAVAILABLE',
          `Selected size for "${product.name}" is unavailable.`
        )
      }
      unitPricePaisa = variant.sellingPricePaisa
      variantName = variant.name
    } else if (product.variants.length > 0) {
      throw new AppError(
        400,
        'VARIANT_REQUIRED',
        `Please select a size/variant for "${product.name}".`
      )
    }

    const groups = product.modifierGroups.map((pm) => pm.group)
    validateModifierSelections(groups, line.selectedOptionIds)

    const selectedSet = new Set(line.selectedOptionIds)
    const chosenOptions = groups.flatMap((g) => g.options).filter((o) => selectedSet.has(o.id))
    const modifiersTotalPaisa = chosenOptions.reduce((sum, o) => sum + o.additionalPricePaisa, 0)

    const grossLinePaisa = (unitPricePaisa + modifiersTotalPaisa) * line.quantity

    if (
      line.discount &&
      line.discount.value > 0 &&
      params.userRole === 'CASHIER' &&
      line.discount.type === 'PERCENT' &&
      line.discount.value > 15
    ) {
      throw new AppError(
        403,
        'DISCOUNT_PERMISSION_REQUIRED',
        'Cashiers can apply item discounts up to 15%. Manager or Owner approval required.'
      )
    }

    const lineDisc = computeDiscountPaisa(grossLinePaisa, line.discount)
    const lineTotalPaisa = grossLinePaisa - lineDisc.discountPaisa

    subtotalPaisa += grossLinePaisa
    itemDiscountTotalPaisa += lineDisc.discountPaisa

    const relevantRecipe = product.recipeItems.filter((r) =>
      line.variantId
        ? r.variantId === line.variantId || r.variantId === null
        : r.variantId === null
    )

    let unitCostPaisa: number | null = product.costPricePaisa
    if (product.trackingMode === 'RECIPE' && relevantRecipe.length > 0) {
      unitCostPaisa = calculateRecipeCostPaisa(
        relevantRecipe.map((r) => ({
          quantity: Number(r.quantity),
          unit: r.unit,
          inventoryItem: r.inventoryItem,
        }))
      )
    } else if (
      product.trackingMode === 'DIRECT' &&
      product.directInventoryItem?.unitCostPaisa !== null &&
      product.directInventoryItem?.unitCostPaisa !== undefined &&
      product.directConsumeQty
    ) {
      unitCostPaisa = Math.round(
        Number(product.directConsumeQty) * product.directInventoryItem.unitCostPaisa
      )
    }

    const consumption = computeInventoryConsumption({
      quantity: line.quantity,
      trackingMode: product.trackingMode,
      directItem:
        product.trackingMode === 'DIRECT' &&
        product.directInventoryItem &&
        product.directConsumeQty &&
        product.directConsumeUnit
          ? {
              inventoryItemId: product.directInventoryItem.id,
              consumeQty: Number(product.directConsumeQty),
              consumeUnit: product.directConsumeUnit,
              baseUnit: product.directInventoryItem.baseUnit,
            }
          : null,
      recipeItems: relevantRecipe.map((r) => ({
        inventoryItemId: r.inventoryItemId,
        quantity: Number(r.quantity),
        unit: r.unit,
        baseUnit: r.inventoryItem.baseUnit,
      })),
      modifierIngredients: chosenOptions
        .filter((o) => o.inventoryItem && o.ingredientQty && o.ingredientUnit)
        .map((o) => ({
          inventoryItemId: o.inventoryItemId!,
          quantity: Number(o.ingredientQty),
          unit: o.ingredientUnit!,
          baseUnit: o.inventoryItem!.baseUnit,
        })),
    })

    for (const c of consumption) {
      const existing = aggregatedConsumption.get(c.inventoryItemId)
      if (existing) {
        existing.quantityInBaseUnit = Number(
          (existing.quantityInBaseUnit + c.quantityInBaseUnit).toFixed(4)
        )
      } else {
        aggregatedConsumption.set(c.inventoryItemId, { ...c })
      }
    }

    preparedItems.push({
      productId: product.id,
      variantId: line.variantId ?? null,
      productName: product.name,
      variantName,
      modifiersSnapshot: chosenOptions.map((o) => ({
        id: o.id,
        name: o.name,
        additionalPricePaisa: o.additionalPricePaisa,
      })),
      quantity: line.quantity,
      unitPricePaisa,
      modifiersTotalPaisa,
      discountType: lineDisc.discountType,
      discountValue: lineDisc.discountValue,
      discountPaisa: lineDisc.discountPaisa,
      lineTotalPaisa,
      unitCostPaisa,
      notes: line.notes || null,
      consumptionSnapshot: consumption,
    })
  }

  const afterItemDiscountsPaisa = subtotalPaisa - itemDiscountTotalPaisa

  if (
    params.orderDiscount &&
    params.orderDiscount.value > 0 &&
    params.userRole === 'CASHIER' &&
    ((params.orderDiscount.type === 'PERCENT' && params.orderDiscount.value > 15) ||
      (params.orderDiscount.type === 'FIXED' &&
        pkrToPaisa(params.orderDiscount.value) > Math.round(afterItemDiscountsPaisa * 0.15)))
  ) {
    throw new AppError(
      403,
      'DISCOUNT_PERMISSION_REQUIRED',
      'Order discounts above 15% require Manager or Owner authorization.'
    )
  }

  const orderDisc = computeDiscountPaisa(afterItemDiscountsPaisa, params.orderDiscount)
  const taxablePaisa = Math.max(0, afterItemDiscountsPaisa - orderDisc.discountPaisa)

  const taxRateBps = business.taxEnabled ? Math.round(Number(business.taxRate || 0) * 100) : 0
  const taxPaisa = taxRateBps > 0 ? Math.round((taxablePaisa * taxRateBps) / 10000) : 0
  const totalPaisa = taxablePaisa + taxPaisa

  return {
    preparedItems,
    aggregatedConsumption: Array.from(aggregatedConsumption.values()),
    subtotalPaisa,
    itemDiscountTotalPaisa,
    orderDiscountType: orderDisc.discountType,
    orderDiscountValue: orderDisc.discountValue,
    orderDiscountPaisa: orderDisc.discountPaisa,
    discountReason: params.orderDiscount?.reason || null,
    taxRateBps,
    taxPaisa,
    totalPaisa,
  }
}

function serializeOrder(order: any) {
  return {
    ...order,
    subtotal: paisaToPkr(order.subtotalPaisa),
    itemDiscountTotal: paisaToPkr(order.itemDiscountTotalPaisa),
    orderDiscount: paisaToPkr(order.orderDiscountPaisa),
    tax: paisaToPkr(order.taxPaisa),
    total: paisaToPkr(order.totalPaisa),
    paid: paisaToPkr(order.paidPaisa),
    creditAmount: paisaToPkr(order.creditAmountPaisa || 0),
    creditPaid: paisaToPkr(order.creditPaidPaisa || 0),
    change: paisaToPkr(order.changePaisa),
    items: (order.items || []).map((i: any) => ({
      ...i,
      unitPrice: paisaToPkr(i.unitPricePaisa),
      modifiersTotal: paisaToPkr(i.modifiersTotalPaisa),
      discount: paisaToPkr(i.discountPaisa),
      lineTotal: paisaToPkr(i.lineTotalPaisa),
      unitCost: i.unitCostPaisa !== null && i.unitCostPaisa !== undefined ? paisaToPkr(i.unitCostPaisa) : null,
    })),
    payments: (order.payments || []).map((p: any) => ({
      ...p,
      amount: paisaToPkr(p.amountPaisa),
      tendered: paisaToPkr(p.tenderedPaisa),
      change: paisaToPkr(p.changePaisa),
    })),
    refunds: (order.refunds || []).map((r: any) => ({
      ...r,
      amount: paisaToPkr(r.amountPaisa),
      items: (r.items || []).map((ri: any) => ({
        ...ri,
        amount: paisaToPkr(ri.amountPaisa),
      })),
    })),
  }
}

ordersRouter.get('/', async (req, res, next) => {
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

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : ''
    const status =
      typeof req.query.status === 'string' && req.query.status !== 'ALL'
        ? (req.query.status as OrderStatus)
        : undefined
    const paymentMethod =
      typeof req.query.paymentMethod === 'string' && req.query.paymentMethod !== 'ALL'
        ? (req.query.paymentMethod as PaymentMethod)
        : undefined
    const cashierId =
      typeof req.query.cashierId === 'string' && req.query.cashierId !== 'ALL'
        ? req.query.cashierId
        : undefined

    const orders = await prisma.order.findMany({
      where: {
        businessId: auth.businessId,
        branchId,
        ...(status ? { status } : {}),
        ...(cashierId ? { cashierId } : {}),
        ...(paymentMethod ? { payments: { some: { method: paymentMethod } } } : {}),
        ...(search
          ? {
              OR: [
                { orderNumber: { contains: search, mode: 'insensitive' } },
                { customerName: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        cashier: { select: { id: true, fullName: true, username: true } },
        items: true,
        payments: true,
        refunds: { include: { items: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    })

    res.json({ orders: orders.map(serializeOrder) })
  } catch (err) {
    next(err)
  }
})

ordersRouter.get('/:id', async (req, res, next) => {
  try {
    const auth = req.auth!
    const id = String(req.params.id)
    const order = await prisma.order.findFirst({
      where: { id, businessId: auth.businessId },
      include: {
        branch: { select: { id: true, name: true, location: true, address: true, contactNumber: true } },
        cashier: { select: { id: true, fullName: true, username: true } },
        items: true,
        payments: true,
        refunds: { include: { items: true, processedBy: { select: { id: true, fullName: true } } } },
      },
    })
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
    }
    if (!hasBranchAccess(auth, order.branchId)) {
      throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
    }

    res.json({ order: serializeOrder(order) })
  } catch (err) {
    next(err)
  }
})

ordersRouter.post(
  '/hold',
  requireRoles('OWNER', 'MANAGER', 'CASHIER'),
  validateBody(holdOrderSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof holdOrderSchema>
      const branchId = data.branchId || auth.activeBranchId
      if (!branchId) {
        throw new AppError(400, 'BRANCH_REQUIRED', 'Active branch is required.')
      }
      if (!hasBranchAccess(auth, branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      const validated = await buildValidatedOrder({
        businessId: auth.businessId,
        branchId,
        userRole: auth.role,
        items: data.items,
        orderDiscount: data.discount,
      })

      const order = await prisma.$transaction(async (tx) => {
        if (data.heldOrderId) {
          const existing = await tx.order.findFirst({
            where: { id: data.heldOrderId, businessId: auth.businessId, status: 'HELD' },
          })
          if (!existing) {
            throw new AppError(404, 'HELD_ORDER_NOT_FOUND', 'Held order not found.')
          }
          await tx.orderItem.deleteMany({ where: { orderId: existing.id } })
          return tx.order.update({
            where: { id: existing.id },
            data: {
              orderType: data.orderType,
              customerName: data.customerName || null,
              notes: data.notes || null,
              subtotalPaisa: validated.subtotalPaisa,
              itemDiscountTotalPaisa: validated.itemDiscountTotalPaisa,
              orderDiscountType: validated.orderDiscountType,
              orderDiscountValue: validated.orderDiscountValue,
              orderDiscountPaisa: validated.orderDiscountPaisa,
              discountReason: validated.discountReason,
              taxRateBps: validated.taxRateBps,
              taxPaisa: validated.taxPaisa,
              totalPaisa: validated.totalPaisa,
              items: {
                create: validated.preparedItems.map((item) => ({
                  ...item,
                  modifiersSnapshot: item.modifiersSnapshot as Prisma.InputJsonValue,
                  consumptionSnapshot: item.consumptionSnapshot as unknown as Prisma.InputJsonValue,
                })),
              },
            },
            include: { items: true, payments: true, refunds: true },
          })
        }

        const orderNumber = await generateOrderNumber(tx, branchId)
        return tx.order.create({
          data: {
            businessId: auth.businessId,
            branchId,
            cashierId: auth.userId,
            orderNumber,
            orderType: data.orderType,
            status: OrderStatus.HELD,
            paymentStatus: PaymentStatus.UNPAID,
            customerName: data.customerName || null,
            notes: data.notes || null,
            subtotalPaisa: validated.subtotalPaisa,
            itemDiscountTotalPaisa: validated.itemDiscountTotalPaisa,
            orderDiscountType: validated.orderDiscountType,
            orderDiscountValue: validated.orderDiscountValue,
            orderDiscountPaisa: validated.orderDiscountPaisa,
            discountReason: validated.discountReason,
            taxRateBps: validated.taxRateBps,
            taxPaisa: validated.taxPaisa,
            totalPaisa: validated.totalPaisa,
            items: {
              create: validated.preparedItems.map((item) => ({
                ...item,
                modifiersSnapshot: item.modifiersSnapshot as Prisma.InputJsonValue,
                consumptionSnapshot: item.consumptionSnapshot as unknown as Prisma.InputJsonValue,
              })),
            },
          },
          include: { items: true, payments: true, refunds: true },
        })
      })

      res.status(201).json({ order: serializeOrder(order) })
    } catch (err) {
      next(err)
    }
  }
)

ordersRouter.post(
  '/:id/cancel',
  requireRoles('OWNER', 'MANAGER', 'CASHIER'),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const order = await prisma.order.findFirst({
        where: { id, businessId: auth.businessId },
      })
      if (!order) {
        throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
      }
      if (order.status !== 'HELD') {
        throw new AppError(400, 'CANNOT_CANCEL', 'Only unpaid held orders can be cancelled.')
      }

      const cancelled = await prisma.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.CANCELLED, cancelledAt: new Date() },
        include: { items: true, payments: true, refunds: true },
      })

      res.json({ order: serializeOrder(cancelled) })
    } catch (err) {
      next(err)
    }
  }
)

ordersRouter.post(
  '/checkout',
  requireRoles('OWNER', 'MANAGER', 'CASHIER'),
  validateBody(checkoutSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof checkoutSchema>
      const branchId = data.branchId || auth.activeBranchId
      if (!branchId) {
        throw new AppError(400, 'BRANCH_REQUIRED', 'Active branch is required.')
      }
      if (!hasBranchAccess(auth, branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      // Idempotency protection: return existing completed order if already processed
      if (data.idempotencyKey) {
        const existingOrder = await prisma.order.findUnique({
          where: {
            businessId_idempotencyKey: {
              businessId: auth.businessId,
              idempotencyKey: data.idempotencyKey,
            },
          },
          include: {
            branch: { select: { id: true, name: true, location: true, address: true, contactNumber: true } },
            cashier: { select: { id: true, fullName: true, username: true } },
            items: true,
            payments: true,
            refunds: true,
          },
        })
        if (existingOrder) {
          res.status(200).json({ order: serializeOrder(existingOrder), idempotentReplay: true })
          return
        }
      }

      // Require active open shift for operational checkout
      const activeShift = await prisma.cashierShift.findFirst({
        where: { businessId: auth.businessId, branchId, status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
      })
      if (!activeShift) {
        throw new AppError(
          400,
          'NO_ACTIVE_SHIFT',
          'Please open a cashier shift before completing checkout.'
        )
      }

      const validated = await buildValidatedOrder({
        businessId: auth.businessId,
        branchId,
        userRole: auth.role,
        items: data.items,
        orderDiscount: data.discount,
      })

      if (
        data.expectedTotalPaisa !== undefined &&
        data.expectedTotalPaisa !== validated.totalPaisa &&
        !data.confirmUpdatedTotal
      ) {
        throw new AppError(
          409,
          'PRICE_CHANGED',
          'Product pricing changed while preparing the order. Please confirm the updated total.',
          {
            recalculatedTotalPaisa: validated.totalPaisa,
            recalculatedTotal: paisaToPkr(validated.totalPaisa),
          }
        )
      }

      // Validate payments & compute change (change is never counted as revenue)
      let totalAppliedPaisa = 0
      let totalChangePaisa = 0
      const normalizedPayments = data.payments.map((p) => {
        const amountPaisa = pkrToPaisa(p.amount)
        const tenderedPaisa =
          p.tendered !== undefined ? pkrToPaisa(p.tendered) : amountPaisa
        if (tenderedPaisa < amountPaisa) {
          throw new AppError(400, 'INVALID_PAYMENT', 'Tendered amount cannot be less than applied amount.')
        }
        const changePaisa = p.method === 'CASH' ? tenderedPaisa - amountPaisa : 0
        totalAppliedPaisa += amountPaisa
        totalChangePaisa += changePaisa
        return {
          method: p.method,
          amountPaisa,
          tenderedPaisa,
          changePaisa,
          isManualConfirmation: p.method !== 'CASH',
          reference: p.reference || null,
        }
      })

      let creditAmountPaisa = 0
      let resolvedCustomerName = data.customerName || null
      let resolvedCustomerId: string | null = null

      if (data.customerId) {
        const cust = await prisma.customer.findFirst({
          where: { id: data.customerId, businessId: auth.businessId, isArchived: false },
        })
        if (!cust) {
          throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Selected customer not found.')
        }
        resolvedCustomerId = cust.id
        resolvedCustomerName = resolvedCustomerName || cust.name
      }

      if (totalAppliedPaisa < validated.totalPaisa) {
        const business = await prisma.business.findUniqueOrThrow({
          where: { id: auth.businessId },
          select: { creditSalesEnabled: true },
        })

        if (!business.creditSalesEnabled || !data.allowCredit) {
          throw new AppError(
            400,
            'INSUFFICIENT_PAYMENT',
            `Recorded payment (${paisaToPkr(totalAppliedPaisa)}) is less than order total (${paisaToPkr(validated.totalPaisa)}).`
          )
        }

        if (!resolvedCustomerId) {
          throw new AppError(
            400,
            'CUSTOMER_REQUIRED_FOR_CREDIT',
            'A registered customer is required for credit (Udhaar) sales.'
          )
        }

        creditAmountPaisa = validated.totalPaisa - totalAppliedPaisa

        const cust = await prisma.customer.findUniqueOrThrow({
          where: { id: resolvedCustomerId },
          include: {
            orders: {
              where: { status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] } },
              select: { creditAmountPaisa: true, creditPaidPaisa: true },
            },
          },
        })
        if (cust.creditLimitPaisa !== null) {
          const currentOutstanding = cust.orders.reduce(
            (sum, o) => sum + Math.max(0, o.creditAmountPaisa - o.creditPaidPaisa),
            0
          )
          if (currentOutstanding + creditAmountPaisa > cust.creditLimitPaisa) {
            throw new AppError(
              400,
              'CREDIT_LIMIT_EXCEEDED',
              `Credit limit exceeded. Available credit: ${paisaToPkr(
                Math.max(0, cust.creditLimitPaisa - currentOutstanding)
              )}.`
            )
          }
        }
      }

      const paidPaisa = Math.min(totalAppliedPaisa, validated.totalPaisa)
      const paymentStatus =
        creditAmountPaisa === 0
          ? PaymentStatus.PAID
          : paidPaisa > 0
            ? PaymentStatus.PARTIAL
            : PaymentStatus.UNPAID

      if (data.allowInsufficientStockOverride && auth.role === 'CASHIER') {
        throw new AppError(
          403,
          'OVERRIDE_FORBIDDEN',
          'Only Owner or Manager can override insufficient stock.'
        )
      }

      const completedOrder = await prisma.$transaction(async (tx) => {
        // Deduct inventory atomically with row-level check
        const stockMovementsToCreate: Prisma.StockMovementCreateManyInput[] = []

        for (const reqItem of validated.aggregatedConsumption) {
          const inv = await tx.inventoryItem.findFirst({
            where: {
              id: reqItem.inventoryItemId,
              businessId: auth.businessId,
              branchId,
            },
          })
          if (!inv) {
            throw new AppError(
              400,
              'INVENTORY_ITEM_NOT_FOUND',
              'Required inventory ingredient is not configured for this branch.'
            )
          }

          const balanceBefore = Number(inv.currentStock)
          const balanceAfter = Number((balanceBefore - reqItem.quantityInBaseUnit).toFixed(4))

          if (balanceAfter < 0 && !data.allowInsufficientStockOverride) {
            throw new AppError(
              400,
              'INSUFFICIENT_STOCK',
              `Insufficient stock for "${inv.name}". Available: ${balanceBefore} ${inv.baseUnit}, Required: ${reqItem.quantityInBaseUnit} ${inv.baseUnit}.`
            )
          }

          // Allocate from active non-expired ProductionBatches (FIFO / earliest expiry first)
          const allBatches = await tx.productionBatch.findMany({
            where: {
              businessId: auth.businessId,
              branchId,
              outputInventoryItemId: inv.id,
              status: 'COMPLETED',
              remainingQty: { gt: 0 },
            },
            orderBy: [{ producedAt: 'asc' }],
          })

          const now = new Date()
          const validBatches = allBatches
            .filter((b) => !b.expiryDate || b.expiryDate > now)
            .sort((a, b) => {
              if (a.expiryDate && b.expiryDate) {
                return a.expiryDate.getTime() - b.expiryDate.getTime()
              }
              if (a.expiryDate) return -1
              if (b.expiryDate) return 1
              return a.producedAt.getTime() - b.producedAt.getTime()
            })

          const expiredRemaining = allBatches
            .filter((b) => b.expiryDate && b.expiryDate <= now)
            .reduce((sum, b) => sum + Number(b.remainingQty), 0)

          const usableBalance = Number((balanceBefore - expiredRemaining).toFixed(4))
          if (usableBalance < reqItem.quantityInBaseUnit && !data.allowInsufficientStockOverride) {
            throw new AppError(
              400,
              expiredRemaining > 0 ? 'BATCH_EXPIRED' : 'INSUFFICIENT_STOCK',
              expiredRemaining > 0
                ? `Usable non-expired stock for "${inv.name}" is insufficient (${usableBalance} ${inv.baseUnit} usable, ${expiredRemaining} ${inv.baseUnit} expired).`
                : `Insufficient stock for "${inv.name}". Available: ${balanceBefore} ${inv.baseUnit}, Required: ${reqItem.quantityInBaseUnit} ${inv.baseUnit}.`
            )
          }

          let toAllocateFromBatches = reqItem.quantityInBaseUnit
          const consumedBatchNotes: string[] = []
          for (const batch of validBatches) {
            if (toAllocateFromBatches <= 0) break
            const rem = Number(batch.remainingQty)
            const take = Number(Math.min(rem, toAllocateFromBatches).toFixed(4))
            const nextRem = Number((rem - take).toFixed(4))
            await tx.productionBatch.update({
              where: { id: batch.id },
              data: {
                remainingQty: nextRem,
                ...(nextRem <= 0 ? { status: 'DEPLETED' } : {}),
              },
            })
            consumedBatchNotes.push(`${batch.batchNumber}:${take}`)
            toAllocateFromBatches = Number((toAllocateFromBatches - take).toFixed(4))
          }

          // Concurrency guard: ensure balance didn't change between read and write
          const updatedCount = await tx.inventoryItem.updateMany({
            where: {
              id: inv.id,
              currentStock: inv.currentStock,
            },
            data: { currentStock: balanceAfter },
          })
          if (updatedCount.count !== 1) {
            throw new AppError(
              409,
              'STOCK_CONFLICT',
              `Concurrent stock update detected for "${inv.name}". Please retry checkout.`
            )
          }

          stockMovementsToCreate.push({
            businessId: auth.businessId,
            branchId,
            inventoryItemId: inv.id,
            type: StockMovementType.SALE_DEDUCTION,
            quantityChange: -reqItem.quantityInBaseUnit,
            unit: inv.baseUnit,
            normalizedDelta: -reqItem.quantityInBaseUnit,
            balanceBefore,
            balanceAfter,
            unitCostPaisa: inv.unitCostPaisa,
            note:
              data.allowInsufficientStockOverride && balanceAfter < 0
                ? 'Sale deduction (Authorized insufficient stock override)'
                : consumedBatchNotes.length > 0
                  ? `POS sale deduction [Batches: ${consumedBatchNotes.join(', ')}]`
                  : 'POS sale deduction',
            createdById: auth.userId,
          })
        }

        let orderId = ''
        if (data.heldOrderId) {
          const held = await tx.order.findFirst({
            where: { id: data.heldOrderId, businessId: auth.businessId, status: 'HELD' },
          })
          if (!held) {
            throw new AppError(404, 'HELD_ORDER_NOT_FOUND', 'Held order not found or already completed.')
          }
          await tx.orderItem.deleteMany({ where: { orderId: held.id } })
          const updated = await tx.order.update({
            where: { id: held.id },
            data: {
              shiftId: activeShift.id,
              idempotencyKey: data.idempotencyKey || null,
              orderType: data.orderType,
              status: OrderStatus.COMPLETED,
              paymentStatus,
              customerId: resolvedCustomerId,
              customerName: resolvedCustomerName,
              notes: data.notes || null,
              subtotalPaisa: validated.subtotalPaisa,
              itemDiscountTotalPaisa: validated.itemDiscountTotalPaisa,
              orderDiscountType: validated.orderDiscountType,
              orderDiscountValue: validated.orderDiscountValue,
              orderDiscountPaisa: validated.orderDiscountPaisa,
              discountReason: validated.discountReason,
              taxRateBps: validated.taxRateBps,
              taxPaisa: validated.taxPaisa,
              totalPaisa: validated.totalPaisa,
              paidPaisa,
              creditAmountPaisa,
              creditDueDate: data.creditDueDate ? new Date(data.creditDueDate) : null,
              changePaisa: totalChangePaisa,
              completedAt: new Date(),
              items: {
                create: validated.preparedItems.map((item) => ({
                  ...item,
                  modifiersSnapshot: item.modifiersSnapshot as Prisma.InputJsonValue,
                  consumptionSnapshot: item.consumptionSnapshot as unknown as Prisma.InputJsonValue,
                })),
              },
              payments: {
                create: normalizedPayments.map((p) => ({
                  shiftId: activeShift.id,
                  cashierId: auth.userId,
                  ...p,
                })),
              },
            },
            include: {
              branch: { select: { id: true, name: true, location: true, address: true, contactNumber: true } },
              cashier: { select: { id: true, fullName: true, username: true } },
              items: true,
              payments: true,
              refunds: true,
            },
          })
          orderId = updated.id
          if (stockMovementsToCreate.length > 0) {
            await tx.stockMovement.createMany({
              data: stockMovementsToCreate.map((m) => ({ ...m, orderId })),
            })
          }
          return updated
        }

        const orderNumber = await generateOrderNumber(tx, branchId)
        const created = await tx.order.create({
          data: {
            businessId: auth.businessId,
            branchId,
            cashierId: auth.userId,
            shiftId: activeShift.id,
            orderNumber,
            idempotencyKey: data.idempotencyKey || null,
            orderType: data.orderType,
            status: OrderStatus.COMPLETED,
            paymentStatus,
            customerId: resolvedCustomerId,
            customerName: resolvedCustomerName,
            notes: data.notes || null,
            subtotalPaisa: validated.subtotalPaisa,
            itemDiscountTotalPaisa: validated.itemDiscountTotalPaisa,
            orderDiscountType: validated.orderDiscountType,
            orderDiscountValue: validated.orderDiscountValue,
            orderDiscountPaisa: validated.orderDiscountPaisa,
            discountReason: validated.discountReason,
            taxRateBps: validated.taxRateBps,
            taxPaisa: validated.taxPaisa,
            totalPaisa: validated.totalPaisa,
            paidPaisa,
            creditAmountPaisa,
            creditDueDate: data.creditDueDate ? new Date(data.creditDueDate) : null,
            changePaisa: totalChangePaisa,
            completedAt: new Date(),
            items: {
              create: validated.preparedItems.map((item) => ({
                ...item,
                modifiersSnapshot: item.modifiersSnapshot as Prisma.InputJsonValue,
                consumptionSnapshot: item.consumptionSnapshot as unknown as Prisma.InputJsonValue,
              })),
            },
            payments: {
              create: normalizedPayments.map((p) => ({
                shiftId: activeShift.id,
                cashierId: auth.userId,
                ...p,
              })),
            },
          },
          include: {
            branch: { select: { id: true, name: true, location: true, address: true, contactNumber: true } },
            cashier: { select: { id: true, fullName: true, username: true } },
            items: true,
            payments: true,
            refunds: true,
          },
        })
        orderId = created.id
        if (stockMovementsToCreate.length > 0) {
          await tx.stockMovement.createMany({
            data: stockMovementsToCreate.map((m) => ({ ...m, orderId })),
          })
        }
        return created
      })

      res.status(201).json({ order: serializeOrder(completedOrder) })
    } catch (err) {
      next(err)
    }
  }
)

ordersRouter.post(
  '/:id/refund',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(refundSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const orderId = String(req.params.id)
      const data = req.body as z.infer<typeof refundSchema>

      const order = await prisma.order.findFirst({
        where: { id: orderId, businessId: auth.businessId },
        include: { items: true, refunds: true },
      })
      if (!order) {
        throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
      }
      if (!hasBranchAccess(auth, order.branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }
      if (order.status !== 'COMPLETED' && order.status !== 'PARTIALLY_REFUNDED') {
        throw new AppError(400, 'ORDER_NOT_REFUNDABLE', 'Only completed orders can be refunded.')
      }

      const activeShift = await prisma.cashierShift.findFirst({
        where: { businessId: auth.businessId, branchId: order.branchId, status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
      })

      const itemMap = new Map(order.items.map((i) => [i.id, i]))
      let totalRefundPaisa = 0
      const refundItemRows: Array<{
        orderItemId: string
        quantity: number
        amountPaisa: number
        stockDisposition: StockDisposition
      }> = []

      // Factor in order-level discount + tax proportionally based on original total
      const itemsLineSumPaisa = order.items.reduce((s, i) => s + i.lineTotalPaisa, 0)
      const netMultiplier =
        itemsLineSumPaisa > 0 ? order.totalPaisa / itemsLineSumPaisa : 1

      for (const reqLine of data.items) {
        const orig = itemMap.get(reqLine.orderItemId)
        if (!orig) {
          throw new AppError(404, 'ORDER_ITEM_NOT_FOUND', 'Order item not found.')
        }
        const remainingQty = orig.quantity - orig.refundedQty
        if (reqLine.quantity > remainingQty) {
          throw new AppError(
            400,
            'REFUND_QTY_EXCEEDED',
            `Cannot refund ${reqLine.quantity} of "${orig.productName}" (remaining: ${remainingQty}).`
          )
        }
        const rawSharePaisa = Math.round((orig.lineTotalPaisa * reqLine.quantity) / orig.quantity)
        const itemRefundPaisa = Math.round(rawSharePaisa * netMultiplier)
        totalRefundPaisa += itemRefundPaisa
        refundItemRows.push({
          orderItemId: orig.id,
          quantity: reqLine.quantity,
          amountPaisa: itemRefundPaisa,
          stockDisposition: reqLine.stockDisposition,
        })
      }

      const alreadyRefundedPaisa = order.refunds.reduce((s, r) => s + r.amountPaisa, 0)
      const remainingCreditPaisa = Math.max(0, order.creditAmountPaisa - order.creditPaidPaisa)
      const maxRefundableTotalPaisa = order.totalPaisa - alreadyRefundedPaisa
      if (totalRefundPaisa > maxRefundableTotalPaisa) {
        totalRefundPaisa = maxRefundableTotalPaisa
      }

      // Reduce unpaid credit (Udhaar) first; only the excess over unpaid credit is paid out as cash/method refund
      const creditReductionPaisa = Math.min(remainingCreditPaisa, totalRefundPaisa)
      const cashOrMethodRefundPaisa = totalRefundPaisa - creditReductionPaisa

      const result = await prisma.$transaction(async (tx) => {
        if (creditReductionPaisa > 0) {
          await tx.order.update({
            where: { id: order.id },
            data: { creditAmountPaisa: { decrement: creditReductionPaisa } },
          })
        }

        const refund = await tx.refund.create({
          data: {
            orderId: order.id,
            businessId: auth.businessId,
            branchId: order.branchId,
            shiftId: activeShift?.id ?? null,
            processedById: auth.userId,
            method: data.method,
            amountPaisa: cashOrMethodRefundPaisa,
            reason:
              creditReductionPaisa > 0
                ? `${data.reason} (Credit reduced by ${paisaToPkr(creditReductionPaisa)})`
                : data.reason,
            items: {
              create: refundItemRows,
            },
          },
          include: { items: true },
        })

        for (const ri of refundItemRows) {
          const orig = itemMap.get(ri.orderItemId)!
          await tx.orderItem.update({
            where: { id: orig.id },
            data: { refundedQty: { increment: ri.quantity } },
          })

          // Restore stock ONLY when explicitly marked RETURN_TO_STOCK using original consumptionSnapshot
          if (ri.stockDisposition === 'RETURN_TO_STOCK') {
            const snapshot = Array.isArray(orig.consumptionSnapshot)
              ? (orig.consumptionSnapshot as unknown as ConsumptionRequirement[])
              : []
            const ratio = ri.quantity / orig.quantity
            for (const cons of snapshot) {
              const restoreQty = Number((cons.quantityInBaseUnit * ratio).toFixed(4))
              if (restoreQty <= 0) continue
              const inv = await tx.inventoryItem.findUnique({
                where: { id: cons.inventoryItemId },
              })
              if (!inv) continue
              const balanceBefore = Number(inv.currentStock)
              const balanceAfter = Number((balanceBefore + restoreQty).toFixed(4))
              await tx.inventoryItem.update({
                where: { id: inv.id },
                data: { currentStock: balanceAfter },
              })
              await tx.stockMovement.create({
                data: {
                  businessId: auth.businessId,
                  branchId: order.branchId,
                  inventoryItemId: inv.id,
                  type: StockMovementType.ADJUSTMENT,
                  quantityChange: restoreQty,
                  unit: inv.baseUnit,
                  normalizedDelta: restoreQty,
                  balanceBefore,
                  balanceAfter,
                  unitCostPaisa: inv.unitCostPaisa,
                  note: `Refund stock return (${order.orderNumber}): ${data.reason}`,
                  orderId: order.id,
                  refundId: refund.id,
                  createdById: auth.userId,
                },
              })
            }
          }
        }

        const updatedItems = await tx.orderItem.findMany({ where: { orderId: order.id } })
        const allRefunded = updatedItems.every((i) => i.refundedQty >= i.quantity)

        const updatedOrder = await tx.order.update({
          where: { id: order.id },
          data: {
            status: allRefunded ? OrderStatus.REFUNDED : OrderStatus.PARTIALLY_REFUNDED,
            paymentStatus: allRefunded ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED,
          },
          include: {
            cashier: { select: { id: true, fullName: true, username: true } },
            items: true,
            payments: true,
            refunds: { include: { items: true } },
          },
        })

        return { refund, order: updatedOrder }
      })

      res.status(201).json({
        refund: { ...result.refund, amount: paisaToPkr(result.refund.amountPaisa) },
        order: serializeOrder(result.order),
      })
    } catch (err) {
      next(err)
    }
  }
)
