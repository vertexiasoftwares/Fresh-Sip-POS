import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { createApp } from '../app.js'
import { prisma } from '../lib/prisma.js'
import { runFullBackup, restoreFromBackup } from '../modules/backup/backup.routes.js'

const app = createApp()

async function cleanDatabase() {
  await prisma.orderPayment.deleteMany()
  await prisma.orderItem.deleteMany()
  await prisma.order.deleteMany()
  await prisma.orderSequence.deleteMany()
  await prisma.shiftCashMovement.deleteMany()
  await prisma.cashierShift.deleteMany()
  await prisma.product.deleteMany()
  await prisma.productCategory.deleteMany()
  await prisma.session.deleteMany()
  await prisma.userBranchAccess.deleteMany()
  await prisma.user.deleteMany()
  await prisma.businessModule.deleteMany()
  await prisma.branch.deleteMany()
  await prisma.business.deleteMany()
}

describe('Vertexia POS Phase 06 — Offline Backup & Restore', () => {
  let ownerCookie = ''
  let tempBackupDir = ''

  beforeAll(async () => {
    await prisma.$connect()
    await cleanDatabase()
    tempBackupDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vx-bak-test-'))

    const init = await request(app).post('/api/setup/initialize').send({
      businessName: 'Backup Test Cafe',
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
  })

  afterAll(async () => {
    await cleanDatabase()
    await prisma.$disconnect()
    if (tempBackupDir) {
      await fs.rm(tempBackupDir, { recursive: true, force: true }).catch(() => {})
    }
  })

  it('creates a complete pg_dump backup with manifest (no passwords) and restores cleanly', async () => {
    // Create a product before backup
    await request(app)
      .post('/api/catalog/products')
      .set('Cookie', ownerCookie)
      .send({ moduleKey: 'SODA', name: 'Mint Soda', sellingPrice: 180 })

    const backup = await runFullBackup(tempBackupDir)
    expect(backup.manifest.businessName).toBe('Backup Test Cafe')
    const manifestRaw = await fs.readFile(path.join(backup.backupPath, 'manifest.json'), 'utf8')
    expect(manifestRaw).not.toContain('OwnerPassword123!')

    // Mutate DB after backup (add a second product)
    await request(app)
      .post('/api/catalog/products')
      .set('Cookie', ownerCookie)
      .send({ moduleKey: 'SODA', name: 'Temp Soda To Be Reverted', sellingPrice: 999 })

    // Restore from backup -> Temp Soda should disappear, Mint Soda should remain
    await restoreFromBackup(backup.backupPath)

    const prodsAfter = await prisma.product.findMany({ select: { name: true } })
    const names = prodsAfter.map((p) => p.name)
    expect(names).toContain('Mint Soda')
    expect(names).not.toContain('Temp Soda To Be Reverted')
  })
})
