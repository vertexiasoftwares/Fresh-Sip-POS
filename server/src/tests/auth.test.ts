import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { prisma } from '../lib/prisma.js'

const app = createApp()

async function cleanDatabase() {
  await prisma.session.deleteMany()
  await prisma.userBranchAccess.deleteMany()
  await prisma.user.deleteMany()
  await prisma.businessModule.deleteMany()
  await prisma.branch.deleteMany()
  await prisma.business.deleteMany()
}

describe('Vertexia POS Phase 01 — Auth, Business, Modules & RBAC', () => {
  let ownerCookie = ''
  let cashierCookie = ''
  let branchAId = ''
  let branchBId = ''
  let ownerId = ''
  let cashierId = ''

  beforeAll(async () => {
    await prisma.$connect()
    await cleanDatabase()
  })

  afterAll(async () => {
    await cleanDatabase()
    await prisma.$disconnect()
  })

  it('reports health and database readiness', async () => {
    const health = await request(app).get('/api/health')
    expect(health.status).toBe(200)
    expect(health.body.status).toBe('ok')

    const ready = await request(app).get('/api/health/ready')
    expect(ready.status).toBe(200)
    expect(ready.body.database).toBe('connected')
  })

  it('completes initial owner & business setup and blocks duplicate setup', async () => {
    const statusBefore = await request(app).get('/api/setup/status')
    expect(statusBefore.status).toBe(200)
    expect(statusBefore.body.needsSetup).toBe(true)

    const init = await request(app).post('/api/setup/initialize').send({
      businessName: 'Karachi Fizz',
      tagline: 'Craft Soda & Shakes',
      currency: 'PKR',
      timezone: 'Asia/Karachi',
      branchName: 'Clifton Branch',
      branchCode: 'CLF',
      enabledModules: ['SODA', 'ICE_CREAM'],
      ownerName: 'Tariq Mahmood',
      ownerUsername: 'owner',
      ownerEmail: 'owner@karachifizz.pk',
      ownerPassword: 'StrongPassword123!',
    })

    expect(init.status).toBe(201)
    expect(init.body.user.role).toBe('OWNER')
    ownerId = init.body.user.id
    branchAId = init.body.user.activeBranchId
    ownerCookie = init.headers['set-cookie']?.[0] ?? ''
    expect(ownerCookie).toContain('vertexia_sid=')

    const dup = await request(app).post('/api/setup/initialize').send({
      businessName: 'Hacker Shop',
      branchName: 'Main',
      branchCode: 'MAIN',
      enabledModules: ['SODA'],
      ownerName: 'Fake',
      ownerUsername: 'fakeowner',
      ownerPassword: 'StrongPassword123!',
    })
    expect(dup.status).toBe(409)
  })

  it('rejects unauthenticated requests and invalid logins', async () => {
    const unauth = await request(app).get('/api/auth/me')
    expect(unauth.status).toBe(401)

    const badLogin = await request(app).post('/api/auth/login').send({
      identifier: 'owner',
      password: 'WrongPassword!',
    })
    expect(badLogin.status).toBe(401)
  })

  it('persists business settings, branches, and enabled modules', async () => {
    const patchBiz = await request(app)
      .patch('/api/business')
      .set('Cookie', ownerCookie)
      .send({ name: 'Karachi Fizz Studio', taxEnabled: true, taxRate: 16 })
    expect(patchBiz.status).toBe(200)
    expect(patchBiz.body.business.name).toBe('Karachi Fizz Studio')
    expect(patchBiz.body.business.taxRate).toBe(16)

    const branchB = await request(app)
      .post('/api/business/branches')
      .set('Cookie', ownerCookie)
      .send({ name: 'Gulshan Branch', code: 'GUL' })
    expect(branchB.status).toBe(201)
    branchBId = branchB.body.branch.id

    const putModules = await request(app)
      .put('/api/business/modules')
      .set('Cookie', ownerCookie)
      .send({
        modules: [
          { moduleKey: 'SODA', enabled: true },
          { moduleKey: 'ICE_CREAM', enabled: false },
          { moduleKey: 'MILKSHAKES', enabled: true },
        ],
      })
    expect(putModules.status).toBe(200)
    const soda = putModules.body.modules.find((m: { moduleKey: string }) => m.moduleKey === 'SODA')
    const ice = putModules.body.modules.find((m: { moduleKey: string }) => m.moduleKey === 'ICE_CREAM')
    expect(soda.enabled).toBe(true)
    expect(ice.enabled).toBe(false)
  })

  it('enforces role and branch restrictions for staff', async () => {
    const createCashier = await request(app)
      .post('/api/staff')
      .set('Cookie', ownerCookie)
      .send({
        fullName: 'Usman Cashier',
        username: 'usman',
        password: 'CashierPassword123!',
        role: 'CASHIER',
        allBranches: false,
        branchIds: [branchAId],
      })
    expect(createCashier.status).toBe(201)
    cashierId = createCashier.body.staff.id

    const cashierLogin = await request(app).post('/api/auth/login').send({
      identifier: 'usman',
      password: 'CashierPassword123!',
    })
    expect(cashierLogin.status).toBe(200)
    cashierCookie = cashierLogin.headers['set-cookie']?.[0] ?? ''

    // Cashier cannot access staff management or module configuration
    const staffDenied = await request(app).get('/api/staff').set('Cookie', cashierCookie)
    expect(staffDenied.status).toBe(403)

    const modulesDenied = await request(app)
      .put('/api/business/modules')
      .set('Cookie', cashierCookie)
      .send({ modules: [{ moduleKey: 'SODA', enabled: false }] })
    expect(modulesDenied.status).toBe(403)

    // Cashier cannot switch to unassigned branch B
    const branchDenied = await request(app)
      .post('/api/auth/select-branch')
      .set('Cookie', cashierCookie)
      .send({ branchId: branchBId })
    expect(branchDenied.status).toBe(403)
  })

  it('protects owner account from deactivation and revokes sessions on logout', async () => {
    const deactivateOwner = await request(app)
      .patch(`/api/staff/${ownerId}/status`)
      .set('Cookie', ownerCookie)
      .send({ status: 'INACTIVE' })
    expect(deactivateOwner.status).toBe(403)

    // Deactivating cashier revokes their session
    const deactivateCashier = await request(app)
      .patch(`/api/staff/${cashierId}/status`)
      .set('Cookie', ownerCookie)
      .send({ status: 'INACTIVE' })
    expect(deactivateCashier.status).toBe(200)

    const cashierMeAfter = await request(app).get('/api/auth/me').set('Cookie', cashierCookie)
    expect(cashierMeAfter.status).toBe(401)

    // Owner logout revokes owner session
    const logout = await request(app).post('/api/auth/logout').set('Cookie', ownerCookie)
    expect(logout.status).toBe(200)

    const ownerMeAfter = await request(app).get('/api/auth/me').set('Cookie', ownerCookie)
    expect(ownerMeAfter.status).toBe(401)
  })
})
