import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import {
  getLicenseClient,
  isLicenseEnforcementEnabled,
  type LicenseRegistration,
} from '../../lib/licenseClient.js'

export const licenseRouter = Router()

async function resolveRegistration(): Promise<{
  isSetupCompleted: boolean
  registration: LicenseRegistration | null
}> {
  const ownerCount = await prisma.user.count({ where: { role: 'OWNER' } })
  const isSetupCompleted = ownerCount > 0
  const client = getLicenseClient()
  let registration = client.readRegistration()

  if (!registration && isSetupCompleted) {
    const business = await prisma.business.findFirst({
      select: { id: true, name: true, contactNumber: true, address: true },
    })
    const owner = await prisma.user.findFirst({
      where: { role: 'OWNER' },
      select: { fullName: true, email: true, phone: true },
    })
    if (business) {
      registration = {
        businessId: `biz_retail_${business.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}`,
        installationId: client.installationId,
        deviceIdentifier: client.deviceId,
        businessName: business.name,
        ownerName: owner?.fullName || 'Shop Owner',
        phone: (owner?.phone || business.contactNumber || '').trim() || 'Not Provided',
        email: owner?.email || '',
        city: (business.address || '').trim() || 'Pakistan',
        businessType: 'Beverage & Dessert Shop',
      }
      client.saveRegistration(registration)
    }
  } else if (registration && (!registration.phone?.trim() || !registration.city?.trim())) {
    registration = {
      ...registration,
      phone: registration.phone?.trim() || 'Not Provided',
      city: registration.city?.trim() || 'Pakistan',
    }
    client.saveRegistration(registration)
  }

  return { isSetupCompleted, registration }
}

licenseRouter.get('/status', async (_req, res, next) => {
  try {
    const client = getLicenseClient()
    const { isSetupCompleted, registration } = await resolveRegistration()
    const enforced = isLicenseEnforcementEnabled()
    const license = enforced
      ? await client.status(registration)
      : {
          status: 'ACTIVE',
          accessAllowed: true,
          configured: client.configured,
          online: false,
          deviceId: client.deviceId,
          message: 'Development mode (license enforcement disabled).',
          contact: client.contact,
        }

    res.json({
      enforced,
      isSetupCompleted,
      registration,
      license,
      installationId: client.installationId,
    })
  } catch (err) {
    next(err)
  }
})

licenseRouter.post('/refresh', async (_req, res) => {
  try {
    const client = getLicenseClient()
    const { registration } = await resolveRegistration()
    const license = await client.status(registration, true)
    res.status(license.accessAllowed ? 200 : 423).json({
      license,
      message: license.message,
    })
  } catch {
    res.status(503).json({ message: 'License verification unavailable.' })
  }
})

const activateSchema = z.object({
  key: z.string().trim().min(4).max(120),
})

licenseRouter.post('/activate', async (req, res) => {
  const parsed = activateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ message: 'Enter a valid license key.' })
    return
  }

  try {
    const client = getLicenseClient()
    const { isSetupCompleted, registration } = await resolveRegistration()
    if (!isSetupCompleted || !registration?.businessId) {
      res.status(409).json({ message: 'Complete shop registration first.' })
      return
    }
    const license = await client.activate(registration, parsed.data.key)
    res.json({ license })
  } catch (err: unknown) {
    const e = err as Error & { status?: number; code?: string }
    res.status(e.status || 503).json({
      code: e.code || 'ACTIVATION_FAILED',
      message: e.message || 'Activation failed.',
    })
  }
})

export function createLicenseGateMiddleware() {
  return async (
    req: import('express').Request,
    res: import('express').Response,
    next: import('express').NextFunction
  ) => {
    if (!isLicenseEnforcementEnabled()) return next()
    if (!req.path.startsWith('/api/') || req.method === 'OPTIONS') return next()
    if (
      req.path.startsWith('/api/health') ||
      req.path.startsWith('/api/setup') ||
      req.path.startsWith('/api/license') ||
      req.path.startsWith('/api/backup') ||
      req.path === '/api/auth/logout'
    ) {
      return next()
    }

    try {
      const client = getLicenseClient()
      const { isSetupCompleted, registration } = await resolveRegistration()
      if (!isSetupCompleted) return next()
      const license = await client.status(registration)
      if (!license.accessAllowed) {
        res.status(423).json({
          code: 'LICENSE_REQUIRED',
          message: license.message,
          license,
        })
        return
      }
      next()
    } catch {
      res.status(503).json({
        code: 'LICENSE_UNAVAILABLE',
        message: 'License verification is unavailable. Retry or contact support.',
      })
    }
  }
}
