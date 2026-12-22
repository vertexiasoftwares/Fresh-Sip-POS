import { Router } from 'express'
import { z } from 'zod'
import { StaffRole, StaffStatus } from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hashPassword } from '../../lib/password.js'
import { requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'

const createStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  username: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .regex(/^[a-zA-Z0-9._-]+$/),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z.string().trim().max(40).optional(),
  password: z.string().min(8).max(128),
  role: z.nativeEnum(StaffRole),
  status: z.nativeEnum(StaffStatus).optional().default('ACTIVE'),
  allBranches: z.boolean().optional().default(false),
  branchIds: z.array(z.string()).optional().default([]),
})

const updateStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().nullable().optional().or(z.literal('')),
  phone: z.string().trim().max(40).nullable().optional(),
  role: z.nativeEnum(StaffRole).optional(),
  status: z.nativeEnum(StaffStatus).optional(),
  allBranches: z.boolean().optional(),
  branchIds: z.array(z.string()).optional(),
})

const statusSchema = z.object({
  status: z.nativeEnum(StaffStatus),
})

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8).max(128),
})

export const staffRouter = Router()

staffRouter.use(requireAuth, requireRoles('OWNER', 'MANAGER'))

function formatStaff(user: {
  id: string
  fullName: string
  username: string
  email: string | null
  phone: string | null
  role: StaffRole
  status: StaffStatus
  allBranches: boolean
  joinDate: Date
  branchAccess: Array<{ branchId: string; branch?: { id: string; name: string } }>
}) {
  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    email: user.email,
    phone: user.phone,
    role: user.role,
    status: user.status,
    allBranches: user.allBranches || user.role === 'OWNER',
    joinDate: user.joinDate,
    branchIds: user.branchAccess.map((b) => b.branchId),
    branches: user.branchAccess.map((b) => b.branch).filter(Boolean),
  }
}

staffRouter.get('/', async (req, res, next) => {
  try {
    const auth = req.auth!
    const users = await prisma.user.findMany({
      where: { businessId: auth.businessId },
      include: {
        branchAccess: {
          include: {
            branch: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    })

    res.json({ staff: users.map(formatStaff) })
  } catch (err) {
    next(err)
  }
})

staffRouter.post('/', validateBody(createStaffSchema), async (req, res, next) => {
  try {
    const auth = req.auth!
    const data = req.body as z.infer<typeof createStaffSchema>

    if (data.role === 'OWNER') {
      throw new AppError(403, 'FORBIDDEN', 'Additional Owner accounts cannot be created here.')
    }

    if (auth.role === 'MANAGER' && data.role === 'MANAGER') {
      throw new AppError(403, 'FORBIDDEN', 'Only the Owner can create Manager accounts.')
    }

    if (!data.allBranches && data.branchIds.length === 0) {
      throw new AppError(400, 'BRANCH_REQUIRED', 'Assign at least one branch or enable all-branch access.')
    }

    if (data.branchIds.length > 0) {
      const validCount = await prisma.branch.count({
        where: { id: { in: data.branchIds }, businessId: auth.businessId },
      })
      if (validCount !== data.branchIds.length) {
        throw new AppError(400, 'INVALID_BRANCHES', 'One or more selected branches are invalid.')
      }
    }

    const passwordHash = await hashPassword(data.password)

    const created = await prisma.user.create({
      data: {
        businessId: auth.businessId,
        fullName: data.fullName,
        username: data.username.toLowerCase(),
        email: data.email ? data.email.toLowerCase() : null,
        phone: data.phone || null,
        passwordHash,
        role: data.role,
        status: data.status,
        allBranches: data.allBranches,
        branchAccess:
          !data.allBranches && data.branchIds.length > 0
            ? {
                create: data.branchIds.map((branchId) => ({ branchId })),
              }
            : undefined,
      },
      include: {
        branchAccess: {
          include: { branch: { select: { id: true, name: true } } },
        },
      },
    })

    res.status(201).json({ staff: formatStaff(created) })
  } catch (err) {
    next(err)
  }
})

staffRouter.patch('/:id', validateBody(updateStaffSchema), async (req, res, next) => {
  try {
    const auth = req.auth!
    const targetId = String(req.params.id)
    const data = req.body as z.infer<typeof updateStaffSchema>

    const target = await prisma.user.findFirst({
      where: { id: targetId, businessId: auth.businessId },
    })
    if (!target) {
      throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff member not found.')
    }

    if (target.role === 'OWNER') {
      if (auth.userId !== target.id) {
        throw new AppError(403, 'OWNER_PROTECTED', 'The Owner account cannot be modified by another user.')
      }
      if (data.role && data.role !== 'OWNER') {
        throw new AppError(403, 'OWNER_PROTECTED', 'The Owner role cannot be downgraded.')
      }
      if (data.status && data.status !== 'ACTIVE') {
        throw new AppError(403, 'OWNER_PROTECTED', 'The Owner account cannot be deactivated.')
      }
    }

    if (data.role === 'OWNER' && target.role !== 'OWNER') {
      throw new AppError(403, 'FORBIDDEN', 'Cannot promote a staff member to Owner.')
    }

    if (auth.role === 'MANAGER' && (target.role === 'MANAGER' || data.role === 'MANAGER')) {
      throw new AppError(403, 'FORBIDDEN', 'Only the Owner can manage Manager accounts.')
    }

    if (data.branchIds && data.branchIds.length > 0) {
      const validCount = await prisma.branch.count({
        where: { id: { in: data.branchIds }, businessId: auth.businessId },
      })
      if (validCount !== data.branchIds.length) {
        throw new AppError(400, 'INVALID_BRANCHES', 'One or more selected branches are invalid.')
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (data.branchIds !== undefined) {
        await tx.userBranchAccess.deleteMany({ where: { userId: target.id } })
        if (!data.allBranches && data.branchIds.length > 0) {
          await tx.userBranchAccess.createMany({
            data: data.branchIds.map((branchId) => ({ userId: target.id, branchId })),
          })
        }
      }

      if (data.status && data.status !== 'ACTIVE') {
        await tx.session.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: new Date() },
        })
      }

      return tx.user.update({
        where: { id: target.id },
        data: {
          ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
          ...(data.email !== undefined
            ? { email: data.email ? data.email.toLowerCase() : null }
            : {}),
          ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
          ...(data.role !== undefined ? { role: data.role } : {}),
          ...(data.status !== undefined ? { status: data.status } : {}),
          ...(data.allBranches !== undefined ? { allBranches: data.allBranches } : {}),
        },
        include: {
          branchAccess: {
            include: { branch: { select: { id: true, name: true } } },
          },
        },
      })
    })

    res.json({ staff: formatStaff(updated) })
  } catch (err) {
    next(err)
  }
})

staffRouter.patch('/:id/status', validateBody(statusSchema), async (req, res, next) => {
  try {
    const auth = req.auth!
    const targetId = String(req.params.id)
    const { status } = req.body as z.infer<typeof statusSchema>

    const target = await prisma.user.findFirst({
      where: { id: targetId, businessId: auth.businessId },
    })
    if (!target) {
      throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff member not found.')
    }

    if (target.role === 'OWNER') {
      throw new AppError(403, 'OWNER_PROTECTED', 'The Owner account cannot be deactivated.')
    }

    if (auth.role === 'MANAGER' && target.role === 'MANAGER') {
      throw new AppError(403, 'FORBIDDEN', 'Only the Owner can change a Manager status.')
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (status !== 'ACTIVE') {
        await tx.session.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: new Date() },
        })
      }

      return tx.user.update({
        where: { id: target.id },
        data: { status },
        include: {
          branchAccess: {
            include: { branch: { select: { id: true, name: true } } },
          },
        },
      })
    })

    res.json({ staff: formatStaff(updated) })
  } catch (err) {
    next(err)
  }
})

staffRouter.post('/:id/reset-password', validateBody(resetPasswordSchema), async (req, res, next) => {
  try {
    const auth = req.auth!
    const targetId = String(req.params.id)
    const { newPassword } = req.body as z.infer<typeof resetPasswordSchema>

    const target = await prisma.user.findFirst({
      where: { id: targetId, businessId: auth.businessId },
    })
    if (!target) {
      throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff member not found.')
    }

    if (target.role === 'OWNER' && auth.userId !== target.id) {
      throw new AppError(403, 'OWNER_PROTECTED', 'Only the Owner can reset the Owner password.')
    }

    if (auth.role === 'MANAGER' && target.role === 'MANAGER' && auth.userId !== target.id) {
      throw new AppError(403, 'FORBIDDEN', 'Only the Owner can reset another Manager password.')
    }

    const passwordHash = await hashPassword(newPassword)

    await prisma.$transaction([
      prisma.user.update({
        where: { id: target.id },
        data: { passwordHash },
      }),
      prisma.session.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ])

    res.json({ message: 'Password reset successfully and active sessions revoked.' })
  } catch (err) {
    next(err)
  }
})
