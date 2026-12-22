import { Router } from 'express'
import { z } from 'zod'
import { ProductModuleKey } from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'

const updateBusinessSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  tagline: z.string().trim().max(160).optional(),
  logoUrl: z.string().max(1_500_000).nullable().optional(),
  contactNumber: z.string().trim().max(40).nullable().optional(),
  address: z.string().trim().max(250).nullable().optional(),
  currency: z.string().trim().min(1).max(20).optional(),
  timezone: z.string().trim().min(1).max(60).optional(),
  receiptHeader: z.string().trim().max(250).nullable().optional(),
  receiptFooter: z.string().trim().max(250).nullable().optional(),
  taxEnabled: z.boolean().optional(),
  taxRate: z.number().min(0).max(100).optional(),
  creditSalesEnabled: z.boolean().optional(),
  productionEnabled: z.boolean().optional(),
  receiptWidth: z.enum(['58mm', '80mm']).optional(),
  enabledPaymentMethods: z.array(z.string()).min(1).optional(),
  cashierMaxDiscountPct: z.number().int().min(0).max(100).optional(),
  allowInsufficientStockOverride: z.boolean().optional(),
  activeBranchId: z.string().min(1).nullable().optional(),
})

const updateModulesSchema = z.object({
  modules: z
    .array(
      z.object({
        moduleKey: z.nativeEnum(ProductModuleKey),
        enabled: z.boolean(),
      })
    )
    .min(1),
})

const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(2).max(20),
  location: z.string().trim().max(160).optional(),
  contactNumber: z.string().trim().max(40).optional(),
  address: z.string().trim().max(250).optional(),
  isActive: z.boolean().optional().default(true),
})

const updateBranchSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  code: z.string().trim().min(2).max(20).optional(),
  location: z.string().trim().max(160).nullable().optional(),
  contactNumber: z.string().trim().max(40).nullable().optional(),
  address: z.string().trim().max(250).nullable().optional(),
  isActive: z.boolean().optional(),
  isDefault: z.boolean().optional(),
})

export const businessRouter = Router()

businessRouter.use(requireAuth)

businessRouter.get('/', async (req, res, next) => {
  try {
    const auth = req.auth!
    const business = await prisma.business.findUnique({
      where: { id: auth.businessId },
      include: {
        modules: { orderBy: { sortOrder: 'asc' } },
        branches: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
      },
    })

    if (!business) {
      throw new AppError(404, 'BUSINESS_NOT_FOUND', 'Business configuration not found.')
    }

    const visibleBranches =
      auth.allBranches || auth.role === 'OWNER'
        ? business.branches
        : business.branches.filter((b) => auth.allowedBranchIds.includes(b.id))

    res.json({
      business: {
        id: business.id,
        name: business.name,
        tagline: business.tagline,
        logoUrl: business.logoUrl,
        contactNumber: business.contactNumber,
        address: business.address,
        currency: business.currency,
        timezone: business.timezone,
        receiptHeader: business.receiptHeader,
        receiptFooter: business.receiptFooter,
        taxEnabled: business.taxEnabled,
        taxRate: business.taxRate,
        creditSalesEnabled: business.creditSalesEnabled,
        productionEnabled: business.productionEnabled,
        receiptWidth: business.receiptWidth,
        enabledPaymentMethods: business.enabledPaymentMethods,
        cashierMaxDiscountPct: business.cashierMaxDiscountPct,
        allowInsufficientStockOverride: business.allowInsufficientStockOverride,
        activeBranchId: business.activeBranchId,
      },
      modules: business.modules,
      branches: visibleBranches,
    })
  } catch (err) {
    next(err)
  }
})

businessRouter.patch(
  '/',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(updateBusinessSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof updateBusinessSchema>

      if (data.activeBranchId) {
        const branch = await prisma.branch.findFirst({
          where: { id: data.activeBranchId, businessId: auth.businessId },
        })
        if (!branch) {
          throw new AppError(404, 'BRANCH_NOT_FOUND', 'Selected branch does not exist.')
        }
      }

      const updated = await prisma.business.update({
        where: { id: auth.businessId },
        data,
      })

      res.json({ business: updated })
    } catch (err) {
      next(err)
    }
  }
)

businessRouter.get('/modules', async (req, res, next) => {
  try {
    const auth = req.auth!
    const modules = await prisma.businessModule.findMany({
      where: { businessId: auth.businessId },
      orderBy: { sortOrder: 'asc' },
    })
    res.json({ modules })
  } catch (err) {
    next(err)
  }
})

businessRouter.put(
  '/modules',
  requireRoles('OWNER'),
  validateBody(updateModulesSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const { modules } = req.body as z.infer<typeof updateModulesSchema>

      const existing = await prisma.businessModule.findMany({
        where: { businessId: auth.businessId },
      })

      const nextState = new Map(existing.map((m) => [m.moduleKey, m.enabled]))
      for (const item of modules) {
        nextState.set(item.moduleKey, item.enabled)
      }
      const anyEnabled = Array.from(nextState.values()).some(Boolean)
      if (!anyEnabled) {
        throw new AppError(400, 'AT_LEAST_ONE_MODULE', 'At least one product module must remain enabled.')
      }

      await prisma.$transaction(
        modules.map((item) =>
          prisma.businessModule.update({
            where: {
              businessId_moduleKey: {
                businessId: auth.businessId,
                moduleKey: item.moduleKey,
              },
            },
            data: { enabled: item.enabled },
          })
        )
      )

      const updatedModules = await prisma.businessModule.findMany({
        where: { businessId: auth.businessId },
        orderBy: { sortOrder: 'asc' },
      })

      res.json({ modules: updatedModules })
    } catch (err) {
      next(err)
    }
  }
)

businessRouter.get('/branches', async (req, res, next) => {
  try {
    const auth = req.auth!
    const branches = await prisma.branch.findMany({
      where: { businessId: auth.businessId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    })

    const visible =
      auth.allBranches || auth.role === 'OWNER'
        ? branches
        : branches.filter((b) => auth.allowedBranchIds.includes(b.id))

    res.json({ branches: visible })
  } catch (err) {
    next(err)
  }
})

businessRouter.post(
  '/branches',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(createBranchSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof createBranchSchema>

      const branch = await prisma.branch.create({
        data: {
          businessId: auth.businessId,
          name: data.name,
          code: data.code.toUpperCase(),
          location: data.location || null,
          contactNumber: data.contactNumber || null,
          address: data.address || null,
          isActive: data.isActive,
        },
      })

      res.status(201).json({ branch })
    } catch (err) {
      next(err)
    }
  }
)

businessRouter.patch(
  '/branches/:id',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(updateBranchSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const branchId = String(req.params.id)
      const data = req.body as z.infer<typeof updateBranchSchema>

      const existing = await prisma.branch.findFirst({
        where: { id: branchId, businessId: auth.businessId },
      })
      if (!existing) {
        throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found.')
      }

      const branch = await prisma.$transaction(async (tx) => {
        if (data.isDefault) {
          await tx.branch.updateMany({
            where: { businessId: auth.businessId },
            data: { isDefault: false },
          })
        }
        return tx.branch.update({
          where: { id: existing.id },
          data: {
            ...data,
            ...(data.code ? { code: data.code.toUpperCase() } : {}),
          },
        })
      })

      res.json({ branch })
    } catch (err) {
      next(err)
    }
  }
)

businessRouter.post(
  '/branches/:id/activate',
  requireRoles('OWNER', 'MANAGER'),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const branchId = String(req.params.id)

      const existing = await prisma.branch.findFirst({
        where: { id: branchId, businessId: auth.businessId },
      })
      if (!existing) {
        throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found.')
      }

      await prisma.$transaction([
        prisma.branch.update({
          where: { id: existing.id },
          data: { isActive: true },
        }),
        prisma.business.update({
          where: { id: auth.businessId },
          data: { activeBranchId: existing.id },
        }),
      ])

      res.json({ activeBranchId: existing.id })
    } catch (err) {
      next(err)
    }
  }
)
