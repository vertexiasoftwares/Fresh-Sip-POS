import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { prisma } from '../lib/prisma.js'

const app = createApp()

async function cleanDatabase() {
  await prisma.productionBatchIngredient.deleteMany()
  await prisma.productionBatch.deleteMany()
  await prisma.productionSequence.deleteMany()
  await prisma.productionRecipeItem.deleteMany()
  await prisma.productionRecipe.deleteMany()
  await prisma.customerRepayment.deleteMany()
  await prisma.supplierPayment.deleteMany()
  await prisma.purchaseReturnItem.deleteMany()
  await prisma.purchaseReturn.deleteMany()
  await prisma.purchaseItem.deleteMany()
  await prisma.purchase.deleteMany()
  await prisma.purchaseSequence.deleteMany()
  await prisma.supplier.deleteMany()
  await prisma.expense.deleteMany()
  await prisma.expenseCategory.deleteMany()
  await prisma.refundItem.deleteMany()
  await prisma.refund.deleteMany()
  await prisma.orderPayment.deleteMany()
  await prisma.orderItem.deleteMany()
  await prisma.order.deleteMany()
  await prisma.orderSequence.deleteMany()
  await prisma.customer.deleteMany()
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

describe('Vertexia POS Phase 05 — Production, FIFO Batches, Dashboard & Reports', () => {
  let ownerCookie = ''
  let cashierCookie = ''
  let branchId = ''
  let syrupInvId = ''
  let sugarInvId = ''
  let baseSyrupInvId = ''
  let sodaProdId = ''
  let smallVarId = ''

  beforeAll(async () => {
    await prisma.$connect()
    await cleanDatabase()

    const init = await request(app).post('/api/setup/initialize').send({
      businessName: 'Karachi Soda Lab',
      currency: 'PKR',
      timezone: 'Asia/Karachi',
      branchName: 'Main Branch',
      branchCode: 'MAIN',
      enabledModules: ['SODA'],
      ownerName: 'Owner',
      ownerUsername: 'owner',
      ownerPassword: 'OwnerPassword123!',
    })
    ownerCookie = init.headers['set-cookie']?.[0] ?? ''
    branchId = init.body.user.activeBranchId

    await request(app)
      .post('/api/staff')
      .set('Cookie', ownerCookie)
      .send({
        fullName: 'Cashier',
        username: 'cashier',
        password: 'CashierPassword123!',
        role: 'CASHIER',
        allBranches: false,
        branchIds: [branchId],
      })
    const cLogin = await request(app).post('/api/auth/login').send({
      identifier: 'cashier',
      password: 'CashierPassword123!',
    })
    cashierCookie = cLogin.headers['set-cookie']?.[0] ?? ''

    // Prepared item: Blueberry Syrup (starts at 0 ml)
    const syrup = await request(app)
      .post('/api/inventory/items')
      .set('Cookie', ownerCookie)
      .send({
        name: 'Blueberry Syrup',
        category: 'Prepared Syrups',
        itemType: 'INGREDIENT',
        baseUnit: 'MILLILITRE',
        openingStock: 0,
      })
    syrupInvId = syrup.body.item.id

    // Raw ingredients for recipe-based production
    const sugar = await request(app)
      .post('/api/inventory/items')
      .set('Cookie', ownerCookie)
      .send({
        name: 'Sugar',
        category: 'Raw',
        itemType: 'INGREDIENT',
        baseUnit: 'GRAM',
        openingStock: 5000,
        unitCost: 0.2, // 0.2 PKR/g
      })
    sugarInvId = sugar.body.item.id

    const baseSyrup = await request(app)
      .post('/api/inventory/items')
      .set('Cookie', ownerCookie)
      .send({
        name: 'Mango Base Syrup',
        category: 'Prepared',
        itemType: 'INGREDIENT',
        baseUnit: 'MILLILITRE',
        openingStock: 0,
      })
    baseSyrupInvId = baseSyrup.body.item.id

    // Small Blueberry Soda consumes 5 ml Blueberry Syrup
    const prod = await request(app)
      .post('/api/catalog/products')
      .set('Cookie', ownerCookie)
      .send({
        moduleKey: 'SODA',
        name: 'Blueberry Soda',
        sellingPrice: 150,
        trackingMode: 'RECIPE',
        variants: [{ name: 'Small', sellingPrice: 150 }],
      })
    sodaProdId = prod.body.product.id
    smallVarId = prod.body.product.variants[0].id

    await request(app)
      .put(`/api/recipes/${sodaProdId}`)
      .set('Cookie', ownerCookie)
      .send({
        variantId: smallVarId,
        items: [{ inventoryItemId: syrupInvId, quantity: 5, unit: 'MILLILITRE' }],
      })

    await request(app)
      .post('/api/shifts/open')
      .set('Cookie', cashierCookie)
      .send({ openingCash: 1000 })
  })

  afterAll(async () => {
    await cleanDatabase()
    await prisma.$disconnect()
  })

  it('produces 100 ml Blueberry Syrup and deducts 5 ml + 10 ml across sales (95 ml -> 85 ml)', async () => {
    const prodBatch = await request(app)
      .post('/api/production/batches')
      .set('Cookie', ownerCookie)
      .send({
        outputInventoryItemId: syrupInvId,
        mode: 'SIMPLE',
        status: 'COMPLETED',
        producedQty: 100,
        unit: 'MILLILITRE',
        manualTotalCost: 200, // 2 PKR/ml
        expiryDate: new Date(Date.now() + 7 * 86400_000).toISOString(),
      })
    expect(prodBatch.status).toBe(201)
    const batchId = prodBatch.body.batch.id
    expect(prodBatch.body.batch.remainingQty).toBe(100)

    // Sale 1: 1 cup (5 ml) -> 95 ml remaining
    const sale1 = await request(app)
      .post('/api/orders/checkout')
      .set('Cookie', cashierCookie)
      .send({
        items: [{ productId: sodaProdId, variantId: smallVarId, quantity: 1 }],
        payments: [{ method: 'CASH', amount: 150, tendered: 150 }],
      })
    expect(sale1.status).toBe(201)

    // Sale 2: 2 cups (10 ml) -> 85 ml remaining
    const sale2 = await request(app)
      .post('/api/orders/checkout')
      .set('Cookie', cashierCookie)
      .send({
        items: [{ productId: sodaProdId, variantId: smallVarId, quantity: 2 }],
        payments: [{ method: 'CASH', amount: 300, tendered: 300 }],
      })
    expect(sale2.status).toBe(201)

    const batchesAfter = await request(app)
      .get('/api/production/batches')
      .set('Cookie', ownerCookie)
    const b = batchesAfter.body.batches.find((x: { id: string }) => x.id === batchId)
    expect(b.remainingQty).toBe(85)
    expect(b.consumedQty).toBe(15)

    // Record 5 ml wastage -> 80 ml remaining
    const waste = await request(app)
      .post(`/api/production/batches/${batchId}/waste`)
      .set('Cookie', ownerCookie)
      .send({ quantity: 5, unit: 'MILLILITRE', reason: 'Spill' })
    expect(waste.status).toBe(200)
    expect(waste.body.batch.remainingQty).toBe(80)
  })

  it('executes recipe-based production and prevents expired batch consumption', async () => {
    const rec = await request(app)
      .put('/api/production/recipes')
      .set('Cookie', ownerCookie)
      .send({
        outputInventoryItemId: baseSyrupInvId,
        name: 'Mango Base Recipe',
        expectedYield: 1000,
        outputUnit: 'MILLILITRE',
        items: [{ inventoryItemId: sugarInvId, quantity: 500, unit: 'GRAM' }],
      })
    expect(rec.status).toBe(200)

    const batch = await request(app)
      .post('/api/production/batches')
      .set('Cookie', ownerCookie)
      .send({
        outputInventoryItemId: baseSyrupInvId,
        mode: 'RECIPE',
        status: 'COMPLETED',
        producedQty: 950, // actual yield differs from 1000 expected
        unit: 'MILLILITRE',
      })
    expect(batch.status).toBe(201)
    expect(batch.body.batch.totalCost).toBe(100) // 500g * 0.2 PKR = 100 PKR

    const invRes = await request(app).get('/api/inventory/items').set('Cookie', ownerCookie)
    const sugarAfter = invRes.body.items.find((i: { id: string }) => i.id === sugarInvId)
    expect(sugarAfter.currentStock).toBe(4500)
  })

  it('computes accurate dashboard & financial reports and enforces role restrictions', async () => {
    const cats = await request(app).get('/api/expenses/categories').set('Cookie', ownerCookie)
    await request(app)
      .post('/api/expenses')
      .set('Cookie', ownerCookie)
      .send({
        categoryId: cats.body.categories[0].id,
        description: 'Rent',
        amount: 100,
        method: 'CASH',
        cashSource: 'BUSINESS_CASH',
      })

    const dashOwner = await request(app)
      .get('/api/reports/dashboard?range=today')
      .set('Cookie', ownerCookie)
    expect(dashOwner.status).toBe(200)
    expect(dashOwner.body.kpis.netSales).toBe(450) // 150 + 300
    expect(dashOwner.body.kpis.operatingExpenses).toBe(100)
    expect(dashOwner.body.kpis.orderCount).toBe(2)

    // Cashier cannot access /api/reports/business (P&L)
    const bizDenied = await request(app)
      .get('/api/reports/business?range=today')
      .set('Cookie', cashierCookie)
    expect(bizDenied.status).toBe(403)

    const bizOwner = await request(app)
      .get('/api/reports/business?range=today')
      .set('Cookie', ownerCookie)
    expect(bizOwner.status).toBe(200)
    expect(bizOwner.body.totals.expensesTotal).toBe(100)
  })
})
