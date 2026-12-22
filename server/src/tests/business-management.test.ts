import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { prisma } from '../lib/prisma.js'

const app = createApp()

async function cleanDatabase() {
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

describe('Vertexia POS Phase 04 — Suppliers, Purchases, Expenses, Customers & Udhaar', () => {
  let ownerCookie = ''
  let cashierCookie = ''
  let branchId = ''
  let supplierId = ''
  let bottleInvId = ''
  let bottleProdId = ''
  let purchaseId = ''
  let purchaseItemId = ''
  let customerId = ''
  let shiftId = ''

  beforeAll(async () => {
    await prisma.$connect()
    await cleanDatabase()

    const init = await request(app).post('/api/setup/initialize').send({
      businessName: 'Lahore Drinks',
      currency: 'PKR',
      timezone: 'Asia/Karachi',
      branchName: 'Main Branch',
      branchCode: 'MAIN',
      enabledModules: ['OTHER_PRODUCTS'],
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

    // Inventory item: Mineral Water (baseUnit PIECE, openingStock 10, cost 40)
    const inv = await request(app)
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
    bottleInvId = inv.body.item.id

    const prod = await request(app)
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
    bottleProdId = prod.body.product.id
  })

  afterAll(async () => {
    await cleanDatabase()
    await prisma.$disconnect()
  })

  it('completes a purchase, updates weighted-average cost & stock, records payments, and processes a return', async () => {
    const sup = await request(app)
      .post('/api/suppliers')
      .set('Cookie', ownerCookie)
      .send({
        name: 'Pak Beverages',
        phone: '0300-1112233',
        openingBalance: 1000,
        openingBalanceDirection: 'PAYABLE',
      })
    expect(sup.status).toBe(201)
    supplierId = sup.body.supplier.id

    // Purchase 10 bottles @ 60 PKR = 600 PKR, pay 200 PKR upfront from BUSINESS_CASH
    const pur = await request(app)
      .post('/api/purchases')
      .set('Cookie', ownerCookie)
      .send({
        supplierId,
        status: 'COMPLETED',
        amountPaid: 200,
        paymentMethod: 'CASH',
        cashSource: 'BUSINESS_CASH',
        items: [{ inventoryItemId: bottleInvId, quantity: 10, unit: 'PIECE', unitCost: 60 }],
      })
    expect(pur.status).toBe(201)
    purchaseId = pur.body.purchase.id
    purchaseItemId = pur.body.purchase.items[0].id
    expect(pur.body.purchase.total).toBe(600)
    expect(pur.body.purchase.paymentStatus).toBe('PARTIAL')

    // Weighted average cost: (10*40 + 10*60) / 20 = 50 PKR
    const invRes = await request(app).get('/api/inventory/items').set('Cookie', ownerCookie)
    const bot = invRes.body.items.find((i: { id: string }) => i.id === bottleInvId)
    expect(bot.currentStock).toBe(20)
    expect(bot.unitCost).toBe(50)

    // Supplier balance: 1000 opening + 600 purchase - 200 paid = 1400
    const supAfterPur = await request(app).get(`/api/suppliers/${supplierId}`).set('Cookie', ownerCookie)
    expect(supAfterPur.body.supplier.outstandingBalance).toBe(1400)

    // Pay remaining 400 on invoice
    const pay = await request(app)
      .post(`/api/suppliers/${supplierId}/payments`)
      .set('Cookie', ownerCookie)
      .send({
        purchaseId,
        method: 'BANK_TRANSFER',
        cashSource: 'BANK_DIGITAL',
        amount: 400,
      })
    expect(pay.status).toBe(201)

    // Return 2 bottles with SUPPLIER_CREDIT (120 PKR)
    const ret = await request(app)
      .post(`/api/purchases/${purchaseId}/return`)
      .set('Cookie', ownerCookie)
      .send({
        reason: 'Damaged caps',
        settlement: 'SUPPLIER_CREDIT',
        items: [{ purchaseItemId, quantity: 2 }],
      })
    expect(ret.status).toBe(201)
    expect(ret.body.purchaseReturn.totalAmount).toBe(120)

    // Stock: 20 - 2 = 18; Supplier balance: 1400 - 400 - 120 = 880
    const supAfterRet = await request(app).get(`/api/suppliers/${supplierId}`).set('Cookie', ownerCookie)
    expect(supAfterRet.body.supplier.outstandingBalance).toBe(880)
  })

  it('records expenses with audited corrections without affecting inventory', async () => {
    const cats = await request(app).get('/api/expenses/categories').set('Cookie', ownerCookie)
    expect(cats.status).toBe(200)
    expect(cats.body.categories.length).toBeGreaterThanOrEqual(5)
    const catId = cats.body.categories[0].id

    // Cashier cannot record expenses
    const denied = await request(app)
      .post('/api/expenses')
      .set('Cookie', cashierCookie)
      .send({ categoryId: catId, description: 'Test', amount: 100, method: 'CASH' })
    expect(denied.status).toBe(403)

    const exp = await request(app)
      .post('/api/expenses')
      .set('Cookie', ownerCookie)
      .send({
        categoryId: catId,
        description: 'Shop electricity bill',
        amount: 5000,
        method: 'CASH',
        cashSource: 'BUSINESS_CASH',
      })
    expect(exp.status).toBe(201)

    const corr = await request(app)
      .post(`/api/expenses/${exp.body.expense.id}/correct`)
      .set('Cookie', ownerCookie)
      .send({
        categoryId: catId,
        description: 'Shop electricity bill (corrected)',
        amount: 5200,
        method: 'CASH',
        cashSource: 'BUSINESS_CASH',
      })
    expect(corr.status).toBe(201)
    expect(corr.body.expense.correctedFromId).toBe(exp.body.expense.id)

    const list = await request(app).get('/api/expenses').set('Cookie', ownerCookie)
    expect(list.body.expenses.length).toBe(1)
    expect(list.body.expenses[0].amount).toBe(5200)
  })

  it('supports optional customer Udhaar credit sales, repayments, credit refunds, and shift reconciliation', async () => {
    const cust = await request(app)
      .post('/api/customers')
      .set('Cookie', ownerCookie)
      .send({ name: 'Tariq Regular', phone: '0321-5556677', creditLimit: 1000 })
    expect(cust.status).toBe(201)
    customerId = cust.body.customer.id

    const shift = await request(app)
      .post('/api/shifts/open')
      .set('Cookie', cashierCookie)
      .send({ openingCash: 1000 })
    shiftId = shift.body.shift.id

    // Credit sales disabled by default -> rejected
    const disabledCredit = await request(app)
      .post('/api/orders/checkout')
      .set('Cookie', cashierCookie)
      .send({
        customerId,
        allowCredit: true,
        items: [{ productId: bottleProdId, quantity: 3 }],
        payments: [],
      })
    expect(disabledCredit.status).toBe(400)

    // Enable credit sales
    await request(app)
      .patch('/api/business')
      .set('Cookie', ownerCookie)
      .send({ creditSalesEnabled: true })

    // Credit sale: 3 bottles = 300 PKR, 100 paid in cash, 200 Udhaar
    const creditSale = await request(app)
      .post('/api/orders/checkout')
      .set('Cookie', cashierCookie)
      .send({
        customerId,
        allowCredit: true,
        items: [{ productId: bottleProdId, quantity: 3 }],
        payments: [{ method: 'CASH', amount: 100, tendered: 100 }],
      })
    expect(creditSale.status).toBe(201)
    expect(creditSale.body.order.creditAmount).toBe(200)
    expect(creditSale.body.order.paymentStatus).toBe('PARTIAL')

    // Receive 50 PKR repayment into cashier drawer
    const repay = await request(app)
      .post(`/api/customers/${customerId}/repayments`)
      .set('Cookie', cashierCookie)
      .send({ method: 'CASH', cashSource: 'DRAWER', amount: 50 })
    expect(repay.status).toBe(201)

    const custAfterRepay = await request(app).get(`/api/customers/${customerId}`).set('Cookie', ownerCookie)
    expect(custAfterRepay.body.customer.outstandingCredit).toBe(150)

    // Refund 1 bottle (100 PKR): reduces remaining credit 150 -> 50, cash refund = 0
    const refund = await request(app)
      .post(`/api/orders/${creditSale.body.order.id}/refund`)
      .set('Cookie', ownerCookie)
      .send({
        method: 'CASH',
        reason: 'Returned unopened',
        items: [
          {
            orderItemId: creditSale.body.order.items[0].id,
            quantity: 1,
            stockDisposition: 'RETURN_TO_STOCK',
          },
        ],
      })
    expect(refund.status).toBe(201)
    expect(refund.body.refund.amount).toBe(0)

    const custAfterRefund = await request(app).get(`/api/customers/${customerId}`).set('Cookie', ownerCookie)
    expect(custAfterRefund.body.customer.outstandingCredit).toBe(50)

    // Expected drawer cash: 1000 opening + 100 upfront cash + 50 repayment - 0 cash refund = 1150
    // (BUSINESS_CASH purchase & expenses did NOT affect cashier drawer!)
    const close = await request(app)
      .post(`/api/shifts/${shiftId}/close`)
      .set('Cookie', cashierCookie)
      .send({ actualClosingCash: 1150 })
    expect(close.status).toBe(200)
    expect(close.body.shift.expectedCash).toBe(1150)
    expect(close.body.shift.cashDifference).toBe(0)
  })
})
