import { Router } from 'express'
import { z } from 'zod'
import { ProductModuleKey } from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hashPassword, generateSessionToken, hashSessionToken } from '../../lib/password.js'
import { validateBody } from '../../middleware/validate.js'
import { SESSION_COOKIE_NAME } from '../../middleware/auth.js'
import { env } from '../../config/env.js'
import {
  getLicenseClient,
  isLicenseEnforcementEnabled,
  type LicenseRegistration,
} from '../../lib/licenseClient.js'

export const DEFAULT_MODULES: Array<{
  moduleKey: ProductModuleKey
  label: string
  sortOrder: number
  defaultEnabled: boolean
}> = [
  { moduleKey: 'SODA', label: 'Soda', sortOrder: 1, defaultEnabled: true },
  { moduleKey: 'ICE_CREAM', label: 'Ice Cream', sortOrder: 2, defaultEnabled: true },
  { moduleKey: 'MILKSHAKES', label: 'Milkshakes', sortOrder: 3, defaultEnabled: true },
  { moduleKey: 'JUICES', label: 'Juices', sortOrder: 4, defaultEnabled: true },
  { moduleKey: 'DESSERTS', label: 'Desserts', sortOrder: 5, defaultEnabled: false },
  { moduleKey: 'OTHER_PRODUCTS', label: 'Other Products', sortOrder: 6, defaultEnabled: false },
]

const setupSchema = z.object({
  businessName: z.string().trim().min(2).max(120).default('Fresh Sips'),
  tagline: z.string().trim().max(160).optional().default('Soda & Beverage Shop'),
  contactNumber: z.string().trim().max(40).optional(),
  address: z.string().trim().max(250).optional(),
  currency: z.string().trim().min(1).max(20).default('PKR'),
  timezone: z.string().trim().min(1).max(60).default('Asia/Karachi'),
  branchName: z.string().trim().min(2).max(100).default('Main Branch'),
  branchCode: z.string().trim().min(2).max(20).default('MAIN'),
  branchLocation: z.string().trim().max(160).optional(),
  enabledModules: z.array(z.nativeEnum(ProductModuleKey)).min(1, 'Select at least one product module'),
  ownerName: z.string().trim().min(2).max(100),
  ownerUsername: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username can only contain letters, numbers, dots, underscores, and hyphens'),
  ownerEmail: z.string().trim().email().optional().or(z.literal('')),
  ownerPhone: z.string().trim().max(40).optional(),
  ownerPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
})

export const setupRouter = Router()

setupRouter.get('/status', async (_req, res, next) => {
  try {
    const ownerCount = await prisma.user.count({ where: { role: 'OWNER' } })
    const business = await prisma.business.findFirst({
      select: { id: true, name: true, tagline: true, logoUrl: true },
    })
    const client = getLicenseClient()
    const enforced = isLicenseEnforcementEnabled()
    const registration = client.readRegistration()
    const license = enforced
      ? await client.status(registration)
      : {
          status: 'ACTIVE',
          accessAllowed: true,
          configured: client.configured,
          online: false,
          deviceId: client.deviceId,
          message: 'Development mode',
          contact: client.contact,
        }
    res.json({
      needsSetup: ownerCount === 0,
      business: business ?? null,
      licenseEnforced: enforced,
      license,
      registration,
    })
  } catch (err) {
    next(err)
  }
})

setupRouter.post('/initialize', validateBody(setupSchema), async (req, res, next) => {
  try {
    const existingOwners = await prisma.user.count({ where: { role: 'OWNER' } })
    if (existingOwners > 0) {
      throw new AppError(409, 'ALREADY_INITIALIZED', 'System setup has already been completed.')
    }

    const body = req.body as z.infer<typeof setupSchema>
    const passwordHash = await hashPassword(body.ownerPassword)
    const rawToken = generateSessionToken()
    const tokenHash = hashSessionToken(rawToken)
    const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3600 * 1000)

    const result = await prisma.$transaction(async (tx) => {
      const business = await tx.business.create({
        data: {
          name: body.businessName,
          tagline: body.tagline || 'Soda & Beverage Shop',
          contactNumber: body.contactNumber || null,
          address: body.address || null,
          currency: body.currency,
          timezone: body.timezone,
        },
      })

      const branch = await tx.branch.create({
        data: {
          businessId: business.id,
          name: body.branchName,
          code: body.branchCode.toUpperCase(),
          location: body.branchLocation || body.address || 'Main Location',
          contactNumber: body.contactNumber || null,
          address: body.address || null,
          isActive: true,
          isDefault: true,
        },
      })

      await tx.business.update({
        where: { id: business.id },
        data: { activeBranchId: branch.id },
      })

      await tx.businessModule.createMany({
        data: DEFAULT_MODULES.map((m) => ({
          businessId: business.id,
          moduleKey: m.moduleKey,
          label: m.label,
          sortOrder: m.sortOrder,
          enabled: body.enabledModules.includes(m.moduleKey),
        })),
      })

      const owner = await tx.user.create({
        data: {
          businessId: business.id,
          fullName: body.ownerName,
          username: body.ownerUsername.toLowerCase(),
          email: body.ownerEmail ? body.ownerEmail.toLowerCase() : null,
          phone: body.ownerPhone || null,
          passwordHash,
          role: 'OWNER',
          status: 'ACTIVE',
          allBranches: true,
        },
      })

      await tx.session.create({
        data: {
          tokenHash,
          userId: owner.id,
          activeBranchId: branch.id,
          expiresAt,
          ipAddress: req.ip || null,
          userAgent: req.get('user-agent') || null,
        },
      })

      return { business, branch, owner }
    })

    const client = getLicenseClient()
    const enforced = isLicenseEnforcementEnabled()
    const registration: LicenseRegistration = {
      businessId: `biz_retail_${result.business.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}`,
      installationId: client.installationId,
      deviceIdentifier: client.deviceId,
      businessName: result.business.name,
      ownerName: result.owner.fullName,
      phone: (body.ownerPhone || body.contactNumber || '').trim() || 'Not Provided',
      email: body.ownerEmail || '',
      city: (body.address || '').trim() || 'Pakistan',
      businessType: 'Beverage & Dessert Shop',
    }
    client.saveRegistration(registration)

    let license = client.inspect(registration.businessId)
    if (enforced) {
      try {
        const regResult = await client.register(registration)
        license = regResult.license
      } catch {
        // Registration with company server will retry on activation page if offline
      }
    }

    const requiresActivation = enforced && !license.accessAllowed
    if (!requiresActivation) {
      res.cookie(SESSION_COOKIE_NAME, rawToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        expires: expiresAt,
        path: '/',
      })
    }

    res.status(201).json({
      message: requiresActivation
        ? 'Shop registered. Activate your license to continue.'
        : 'Initial business and owner setup completed.',
      requiresActivation,
      registration,
      license,
      user: {
        id: result.owner.id,
        fullName: result.owner.fullName,
        username: result.owner.username,
        email: result.owner.email,
        role: result.owner.role,
        allBranches: result.owner.allBranches,
        activeBranchId: result.branch.id,
      },
    })
  } catch (err) {
    next(err)
  }
})
