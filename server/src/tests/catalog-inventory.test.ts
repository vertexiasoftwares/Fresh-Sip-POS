import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { prisma } from '../lib/prisma.js'

const app = createApp()

async function cleanDatabase() {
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

describe('Vertexia POS Phase 02 — Catalog, Inventory & Recipes', () => {
  let ownerCookie = ''
  let cashierCookie = ''
  let branchId = ''
  let sodaWaterId = ''
  let syrupId = ''
  let modifierGroupId = ''
  let extraSyrupOptId = ''
  let sodaProductId = ''
  let largeVariantId = ''

  beforeAll(async () => {
    await prisma.$connect()
    await cleanDatabase()

    const init = await request(app).post('/api/setup/initialize').send({
      businessName: 'Fizz Lab',
      currency: 'PKR',
      timezone: 'Asia/Karachi',
      branchName: 'Main Branch',
      branchCode: 'MAIN',
      enabledModules: ['SODA', 'MILKSHAKES'], // DESSERTS disabled
      ownerName: 'Owner User',
      ownerUsername: 'owner',
      ownerPassword: 'OwnerPassword123!',
    })
    ownerCookie = init.headers['set-cookie']?.[0] ?? ''
    branchId = init.body.user.activeBranchId

    await request(app)
      .post('/api/staff')
      .set('Cookie', ownerCookie)
      .send({
        fullName: 'Cashier User',
        username: 'cashier',
        password: 'CashierPassword123!',
        role: 'CASHIER',
        allBranches: false,
        branchIds: [branchId],
      })

    const cashierLogin = await request(app).post('/api/auth/login').send({
      identifier: 'cashier',
      password: 'CashierPassword123!',
    })
    cashierCookie = cashierLogin.headers['set-cookie']?.[0] ?? ''
  })

  afterAll(async () => {
    await cleanDatabase()
    await prisma.$disconnect()
  })

  it('creates inventory items, normalizes compatible units, and rejects incompatible units', async () => {
    const sodaWater = await request(app)
      .post('/api/inventory/items')
      .set('Cookie', ownerCookie)
      .send({
        name: 'Soda Water',
        category: 'Base',
        itemType: 'INGREDIENT',
        baseUnit: 'MILLILITRE',
        openingStock: 5000,
        unitCost: 0.1, // PKR 0.10 per ml
        lowStockThreshold: 1000,
      })
    expect(sodaWater.status).toBe(201)
    sodaWaterId = sodaWater.body.item.id
    expect(sodaWater.body.item.currentStock).toBe(5000)

    // Receive 2 LITRE -> normalized +2000 MILLILITRE
    const recv = await request(app)
      .post(`/api/inventory/items/${sodaWaterId}/movements`)
      .set('Cookie', ownerCookie)
      .send({
        type: 'RECEIVING',
        quantity: 2,
        unit: 'LITRE',
        note: 'Restock 2L bottles',
      })
    expect(recv.status).toBe(201)
    expect(recv.body.item.currentStock).toBe(7000)
    expect(recv.body.movement.normalizedDelta).toBe(2000)

    // Incompatible unit conversion (GRAM -> MILLILITRE) rejected
    const badUnit = await request(app)
      .post(`/api/inventory/items/${sodaWaterId}/movements`)
      .set('Cookie', ownerCookie)
      .send({
        type: 'RECEIVING',
        quantity: 100,
        unit: 'GRAM',
      })
    expect(badUnit.status).toBe(400)

    // Ingredient with unknown unit cost (null)
    const syrup = await request(app)
      .post('/api/inventory/items')
      .set('Cookie', ownerCookie)
      .send({
        name: 'Blue Syrup',
        category: 'Syrup',
        itemType: 'INGREDIENT',
        baseUnit: 'MILLILITRE',
        openingStock: 1000,
        unitCost: null,
        lowStockThreshold: 200,
      })
    expect(syrup.status).toBe(201)
    syrupId = syrup.body.item.id
  })

  it('rejects product creation under disabled modules and supports variants & modifiers', async () => {
    // DESSERTS is disabled
    const disabledAttempt = await request(app)
      .post('/api/catalog/products')
      .set('Cookie', ownerCookie)
      .send({
        moduleKey: 'DESSERTS',
        name: 'Brownie',
        sellingPrice: 350,
      })
    expect(disabledAttempt.status).toBe(400)

    // Create modifier group
    const modRes = await request(app)
      .post('/api/catalog/modifiers')
      .set('Cookie', ownerCookie)
      .send({
        name: 'Soda Extras',
        required: true,
        minSelect: 1,
        maxSelect: 1,
        multiSelect: false,
        options: [
          { name: 'Standard', additionalPrice: 0 },
          {
            name: 'Extra Blue Syrup',
            additionalPrice: 50,
            inventoryItemId: syrupId,
            ingredientQty: 15,
            ingredientUnit: 'MILLILITRE',
          },
        ],
      })
    expect(modRes.status).toBe(201)
    modifierGroupId = modRes.body.modifierGroup.id
    extraSyrupOptId = modRes.body.modifierGroup.options[1].id

    // Create Soda product under enabled SODA module
    const prodRes = await request(app)
      .post('/api/catalog/products')
      .set('Cookie', ownerCookie)
      .send({
        moduleKey: 'SODA',
        name: 'Blue Lagoon Soda',
        flavour: 'Blue Curacao',
        sellingPrice: 200,
        trackingMode: 'RECIPE',
        variants: [
          { name: 'Regular', servingQty: 300, servingUnit: 'ml', sellingPrice: 200 },
          { name: 'Large', servingQty: 500, servingUnit: 'ml', sellingPrice: 280 },
        ],
        modifierGroupIds: [modifierGroupId],
      })
    expect(prodRes.status).toBe(201)
    sodaProductId = prodRes.body.product.id
    largeVariantId = prodRes.body.product.variants[1].id
  })

  it('configures recipes, handles unknown cost safely, and validates selections', async () => {
    // Variant recipe with unknown-cost syrup -> estimatedCost must be null (not 0)
    const recipeRes = await request(app)
      .put(`/api/recipes/${sodaProductId}`)
      .set('Cookie', ownerCookie)
      .send({
        variantId: largeVariantId,
        items: [
          { inventoryItemId: sodaWaterId, quantity: 450, unit: 'MILLILITRE' },
          { inventoryItemId: syrupId, quantity: 30, unit: 'MILLILITRE' },
        ],
      })
    expect(recipeRes.status).toBe(200)
    expect(recipeRes.body.estimatedCost).toBeNull()

    // Missing required modifier fails validation
    const missingMod = await request(app)
      .post(`/api/catalog/products/${sodaProductId}/validate-selection`)
      .set('Cookie', cashierCookie)
      .send({
        variantId: largeVariantId,
        selectedOptionIds: [],
        quantity: 1,
      })
    expect(missingMod.status).toBe(400)

    // Valid selection computes price & consumption preview
    const validSel = await request(app)
      .post(`/api/catalog/products/${sodaProductId}/validate-selection`)
      .set('Cookie', cashierCookie)
      .send({
        variantId: largeVariantId,
        selectedOptionIds: [extraSyrupOptId],
        quantity: 2,
      })
    expect(validSel.status).toBe(200)
    expect(validSel.body.unitPrice).toBe(330) // 280 + 50
    expect(validSel.body.lineTotal).toBe(660)
    const syrupCons = validSel.body.consumption.find(
      (c: { inventoryItemId: string }) => c.inventoryItemId === syrupId
    )
    expect(syrupCons.quantityInBaseUnit).toBe(90) // (30 + 15) * 2
  })

  it('enforces cashier read-only restrictions on catalog and inventory', async () => {
    const readCatalog = await request(app)
      .get('/api/catalog/products?posOnly=true')
      .set('Cookie', cashierCookie)
    expect(readCatalog.status).toBe(200)
    expect(readCatalog.body.products.length).toBe(1)

    const createProdDenied = await request(app)
      .post('/api/catalog/products')
      .set('Cookie', cashierCookie)
      .send({ moduleKey: 'SODA', name: 'Hack Soda', sellingPrice: 100 })
    expect(createProdDenied.status).toBe(403)

    const moveDenied = await request(app)
      .post(`/api/inventory/items/${sodaWaterId}/movements`)
      .set('Cookie', cashierCookie)
      .send({ type: 'WASTE', quantity: 10, unit: 'MILLILITRE' })
    expect(moveDenied.status).toBe(403)
  })
})
