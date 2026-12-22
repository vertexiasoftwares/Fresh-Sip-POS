import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { prisma } from '../lib/prisma.js'

const app = createApp()

async function cleanDatabase() {
  await prisma.refundItem.deleteMany()
  await prisma.refund.deleteMany()
  await prisma.orderPayment.deleteMany()
  await prisma.orderItem.deleteMany()
  await prisma.order.deleteMany()
  await prisma.orderSequence.deleteMany()
  await prisma.shiftCashMovement.deleteMany()
  await prisma.cashierShift.deleteMany()
  await prisma.recipeItem.deleteMany()
  await prisma.productBranchAvailability.deleteMany()
  await prisma.productModifierGroup.deleteMany()
  await prisma.modifierOption.deleteMany()
  await prisma.modifierGroup.deleteMany()
  await prisma.productVariant.deleteMany()
  await prisma.product.deleteMany()
  await prisma.productCategory.deleteMany()
  await prisma.stockMovement.deleteMany()
  await prisma.inventoryItem.deleteMany()
  await prisma.session.deleteMany()
  await prisma.userBranchAccess.deleteMany()
  await prisma.user.deleteMany()
  await prisma.businessModule.deleteMany()
  await prisma.branch.deleteMany()
  await prisma.business.deleteMany()
}

describe('Vertexia POS Phase 03 — POS, Checkout, Inventory Deduction, Refunds & Shifts', () => {
  let ownerCookie = ''
  let cashierCookie = ''
  let branchId = ''
  let shiftId = ''
  let milkInvId = ''
  let bottleInvId = ''
  let shakeProductId = ''
  let shakeLargeId = ''
  let oreoModId = ''
  let bottleProductId = ''
  let serviceProductId = ''
  let completedOrderId = ''
  let completedBottleItemId = ''
  let completedShakeItemId = ''

  beforeAll(async () => {
    await prisma.$connect()
    await cleanDatabase()

    const init = await request(app).post('/api/setup/initialize').send({
      businessName: 'Karachi Shakes',
      currency: 'PKR',
      timezone: 'Asia/Karachi',
      branchName: 'Main Branch',
      branchCode: 'MAIN',
      enabledModules: ['MILKSHAKES', 'SODA', 'OTHER_PRODUCTS'],
      ownerName: 'Owner',
      ownerUsername: 'owner',
      ownerPassword: 'OwnerPassword123!',
    })
    ownerCookie = init.headers['set-cookie']?.[0] ?? ''
    branchId = init.body.user.activeBranchId

    // Enable 10% tax
    await request(app)
      .patch('/api/business')
      .set('Cookie', ownerCookie)
      .send({ taxEnabled: true, taxRate: 10 })

    // Create Cashier
    await request(app)
      .post('/api/staff')
      .set('Cookie', ownerCookie)
      .send({
        fullName: 'Ali Cashier',
        username: 'ali',
        password: 'CashierPassword123!',
        role: 'CASHIER',
        allBranches: false,
        branchIds: [branchId],
      })
    const cashierLogin = await request(app).post('/api/auth/login').send({
      identifier: 'ali',
      password: 'CashierPassword123!',
    })
    cashierCookie = cashierLogin.headers['set-cookie']?.[0] ?? ''

    // Create Inventory: Milk (1000 ml) + Bottled Water (10 pieces)
    const milk = await request(app)
      .post('/api/inventory/items')
      .set('Cookie', ownerCookie)
      .send({
        name: 'Fresh Milk',
        category: 'Dairy',
        itemType: 'INGREDIENT',
        baseUnit: 'MILLILITRE',
        openingStock: 1000,
        unitCost: 0.2,
      })
    milkInvId = milk.body.item.id

    const bottle = await request(app)
      .post('/api/inventory/items')
      .set('Cookie', ownerCookie)
      .send({
        name: 'Mineral Water 500ml',
        category: 'Packaged',
        itemType: 'PACKAGED_PRODUCT',
        baseUnit: 'PIECE',
        openingStock: 10,
        unitCost: 40,
      })
    bottleInvId = bottle.body.item.id

    // Modifier: Extra Oreo (+50 PKR)
    const mod = await request(app)
      .post('/api/catalog/modifiers')
      .set('Cookie', ownerCookie)
      .send({
        name: 'Add-ons',
        required: false,
        minSelect: 0,
        maxSelect: 2,
        multiSelect: true,
        options: [{ name: 'Extra Oreo', additionalPrice: 50 }],
      })
    oreoModId = mod.body.modifierGroup.options[0].id

    // Recipe product: Oreo Milkshake (Large = 400 PKR, 300 ml milk)
    const shake = await request(app)
      .post('/api/catalog/products')
      .set('Cookie', ownerCookie)
      .send({
        moduleKey: 'MILKSHAKES',
        name: 'Oreo Milkshake',
        sellingPrice: 300,
        trackingMode: 'RECIPE',
        variants: [{ name: 'Large', sellingPrice: 400 }],
        modifierGroupIds: [mod.body.modifierGroup.id],
      })
    shakeProductId = shake.body.product.id
    shakeLargeId = shake.body.product.variants[0].id

    await request(app)
      .put(`/api/recipes/${shakeProductId}`)
      .set('Cookie', ownerCookie)
      .send({
        variantId: shakeLargeId,
        items: [{ inventoryItemId: milkInvId, quantity: 300, unit: 'MILLILITRE' }],
      })

    // Direct-stock product: Bottled Water (100 PKR, 1 piece)
    const bot = await request(app)
      .post('/api/catalog/products')
      .set('Cookie', ownerCookie)
      .send({
        moduleKey: 'OTHER_PRODUCTS',
        name: 'Mineral Water',
        sellingPrice: 100,
        trackingMode: 'DIRECT',
        directInventoryItemId: bottleInvId,
        directConsumeQty: 1,
        directConsumeUnit: 'PIECE',
      })
    bottleProductId = bot.body.product.id

    // Untracked product: Gift Bag (50 PKR, NONE)
    const svc = await request(app)
      .post('/api/catalog/products')
      .set('Cookie', ownerCookie)
      .send({
        moduleKey: 'OTHER_PRODUCTS',
        name: 'Party Cup',
        sellingPrice: 50,
        trackingMode: 'NONE',
      })
    serviceProductId = svc.body.product.id
  })

  afterAll(async () => {
    await cleanDatabase()
    await prisma.$disconnect()
  })

  it('requires an open shift and completes a cash sale with variants, modifiers, tax, change, and stock deduction', async () => {
    // Reject checkout without open shift
    const noShift = await request(app)
      .post('/api/orders/checkout')
      .set('Cookie', cashierCookie)
      .send({
        items: [{ productId: bottleProductId, quantity: 1 }],
        payments: [{ method: 'CASH', amount: 110, tendered: 110 }],
      })
    expect(noShift.status).toBe(400)
    expect(noShift.body.error.code).toBe('NO_ACTIVE_SHIFT')

    // Open shift with 1000 PKR
    const openShift = await request(app)
      .post('/api/shifts/open')
      .set('Cookie', cashierCookie)
      .send({ openingCash: 1000 })
    expect(openShift.status).toBe(201)
    shiftId = openShift.body.shift.id

    // Checkout: 1x Large Oreo Milkshake + Extra Oreo (450) + 2x Bottle (200) + 1x Party Cup (50) = 700 subtotal + 10% tax (70) = 770 PKR
    // Cash tendered: 1000 PKR -> Change: 230 PKR
    const idemKey = 'checkout-sale-001'
    const sale = await request(app)
      .post('/api/orders/checkout')
      .set('Cookie', cashierCookie)
      .send({
        idempotencyKey: idemKey,
        orderType: 'TAKEAWAY',
        items: [
          {
            productId: shakeProductId,
            variantId: shakeLargeId,
            selectedOptionIds: [oreoModId],
            quantity: 1,
          },
          { productId: bottleProductId, quantity: 2 },
          { productId: serviceProductId, quantity: 1 },
        ],
        payments: [{ method: 'CASH', amount: 770, tendered: 1000 }],
      })
    expect(sale.status).toBe(201)
    expect(sale.body.order.orderNumber).toBe('ORD-0001')
    expect(sale.body.order.subtotal).toBe(700)
    expect(sale.body.order.tax).toBe(70)
    expect(sale.body.order.total).toBe(770)
    expect(sale.body.order.change).toBe(230)
    completedOrderId = sale.body.order.id
    completedShakeItemId = sale.body.order.items[0].id
    completedBottleItemId = sale.body.order.items[1].id

    // Verify idempotent replay does not duplicate order or deduct stock again
    const replay = await request(app)
      .post('/api/orders/checkout')
      .set('Cookie', cashierCookie)
      .send({
        idempotencyKey: idemKey,
        items: [{ productId: bottleProductId, quantity: 2 }],
        payments: [{ method: 'CASH', amount: 220, tendered: 220 }],
      })
    expect(replay.status).toBe(200)
    expect(replay.body.idempotentReplay).toBe(true)
    expect(replay.body.order.id).toBe(completedOrderId)

    // Verify stock: Milk 1000 -> 700, Bottles 10 -> 8
    const invRes = await request(app).get('/api/inventory/items').set('Cookie', cashierCookie)
    const milkAfter = invRes.body.items.find((i: { id: string }) => i.id === milkInvId)
    const botAfter = invRes.body.items.find((i: { id: string }) => i.id === bottleInvId)
    expect(milkAfter.currentStock).toBe(700)
    expect(botAfter.currentStock).toBe(8)
  })

  it('rolls back checkout when stock is insufficient and supports held/cancelled orders', async () => {
    // Attempt to buy 50 bottles (only 8 in stock) -> 400 INSUFFICIENT_STOCK, rollback
    const failSale = await request(app)
      .post('/api/orders/checkout')
      .set('Cookie', cashierCookie)
      .send({
        items: [{ productId: bottleProductId, quantity: 50 }],
        payments: [{ method: 'CASH', amount: 5500, tendered: 5500 }],
      })
    expect(failSale.status).toBe(400)
    expect(failSale.body.error.code).toBe('INSUFFICIENT_STOCK')

    // Hold order -> does not deduct stock
    const hold = await request(app)
      .post('/api/orders/hold')
      .set('Cookie', cashierCookie)
      .send({
        orderType: 'DINE_IN',
        customerName: 'Bilal',
        items: [{ productId: bottleProductId, quantity: 1 }],
      })
    expect(hold.status).toBe(201)
    expect(hold.body.order.status).toBe('HELD')

    const cancel = await request(app)
      .post(`/api/orders/${hold.body.order.id}/cancel`)
      .set('Cookie', cashierCookie)
    expect(cancel.status).toBe(200)
    expect(cancel.body.order.status).toBe('CANCELLED')

    // Stock still 8
    const invRes = await request(app).get('/api/inventory/items').set('Cookie', cashierCookie)
    const botAfter = invRes.body.items.find((i: { id: string }) => i.id === bottleInvId)
    expect(botAfter.currentStock).toBe(8)
  })

  it('processes partial refunds with selective stock return and reconciles shift cash', async () => {
    // Cashier cannot refund
    const denied = await request(app)
      .post(`/api/orders/${completedOrderId}/refund`)
      .set('Cookie', cashierCookie)
      .send({
        method: 'CASH',
        reason: 'Test',
        items: [{ orderItemId: completedBottleItemId, quantity: 1, stockDisposition: 'RETURN_TO_STOCK' }],
      })
    expect(denied.status).toBe(403)

    // Owner refunds 1 unopened bottle (RETURN_TO_STOCK -> +1 bottle) + 1 consumed shake (NONE -> milk stays 700)
    // Bottle line: 100 + 10% tax = 110; Shake line: 450 + 10% tax = 495 => Total refund 605
    const refund = await request(app)
      .post(`/api/orders/${completedOrderId}/refund`)
      .set('Cookie', ownerCookie)
      .send({
        method: 'CASH',
        reason: 'Customer changed mind',
        items: [
          { orderItemId: completedBottleItemId, quantity: 1, stockDisposition: 'RETURN_TO_STOCK' },
          { orderItemId: completedShakeItemId, quantity: 1, stockDisposition: 'NONE' },
        ],
      })
    expect(refund.status).toBe(201)
    expect(refund.body.refund.amount).toBe(605)
    expect(refund.body.order.status).toBe('PARTIALLY_REFUNDED')

    const invRes = await request(app).get('/api/inventory/items').set('Cookie', ownerCookie)
    const milkAfter = invRes.body.items.find((i: { id: string }) => i.id === milkInvId)
    const botAfter = invRes.body.items.find((i: { id: string }) => i.id === bottleInvId)
    expect(milkAfter.currentStock).toBe(700)
    expect(botAfter.currentStock).toBe(9)

    // Shift expected cash: Opening 1000 + Cash Sales 770 (excludes 230 change!) - Cash Refund 605 = 1165
    const close = await request(app)
      .post(`/api/shifts/${shiftId}/close`)
      .set('Cookie', cashierCookie)
      .send({ actualClosingCash: 1165, closingNotes: 'Balanced' })
    expect(close.status).toBe(200)
    expect(close.body.shift.expectedCash).toBe(1165)
    expect(close.body.shift.cashDifference).toBe(0)
  })
})
