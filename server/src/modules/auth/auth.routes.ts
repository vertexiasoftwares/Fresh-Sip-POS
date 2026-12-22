import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../../lib/password.js'
import { validateBody } from '../../middleware/validate.js'
import {
  SESSION_COOKIE_NAME,
  hasBranchAccess,
  requireAuth,
} from '../../middleware/auth.js'
import { createRateLimiter } from '../../middleware/rateLimit.js'
import { env } from '../../config/env.js'

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
  branchId: z.string().optional(),
})

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
})

const selectBranchSchema = z.object({
  branchId: z.string().min(1),
})

const loginLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxAttempts: 15,
})

export const authRouter = Router()

authRouter.post('/login', loginLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const { identifier, password, branchId } = req.body as z.infer<typeof loginSchema>
    const normalized = identifier.toLowerCase()

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ username: normalized }, { email: normalized }],
      },
      include: {
        branchAccess: { select: { branchId: true } },
        business: {
          include: {
            branches: { where: { isActive: true }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
          },
        },
      },
    })

    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password.')
    }

    if (user.status !== 'ACTIVE') {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Your account is inactive or on leave. Contact the owner.')
    }

    const passwordValid = await verifyPassword(user.passwordHash, password)
    if (!passwordValid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password.')
    }

    const activeBranches = user.business.branches
    const allowedBranches =
      user.allBranches || user.role === 'OWNER'
        ? activeBranches
        : activeBranches.filter((b) => user.branchAccess.some((a) => a.branchId === b.id))

    if (allowedBranches.length === 0) {
      throw new AppError(403, 'NO_BRANCH_ACCESS', 'No active branch is assigned to your account.')
    }

    let selectedBranchId = allowedBranches[0].id
    if (branchId) {
      const requested = allowedBranches.find((b) => b.id === branchId)
      if (!requested) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to the selected branch.')
      }
      selectedBranchId = requested.id
    } else if (
      user.business.activeBranchId &&
      allowedBranches.some((b) => b.id === user.business.activeBranchId)
    ) {
      selectedBranchId = user.business.activeBranchId
    }

    const rawToken = generateSessionToken()
    const tokenHash = hashSessionToken(rawToken)
    const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3600 * 1000)

    await prisma.session.create({
      data: {
        tokenHash,
        userId: user.id,
        activeBranchId: selectedBranchId,
        expiresAt,
        ipAddress: req.ip || null,
        userAgent: req.get('user-agent') || null,
      },
    })

    res.cookie(SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.COOKIE_SECURE,
      expires: expiresAt,
      path: '/',
    })

    res.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        phone: user.phone,
        role: user.role,
        allBranches: user.allBranches || user.role === 'OWNER',
        allowedBranchIds: allowedBranches.map((b) => b.id),
        activeBranchId: selectedBranchId,
      },
    })
  } catch (err) {
    next(err)
  }
})

authRouter.post('/logout', async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME]
    if (rawToken && typeof rawToken === 'string') {
      const tokenHash = hashSessionToken(rawToken)
      await prisma.session.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      })
    }

    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' })
    res.json({ message: 'Logged out successfully.' })
  } catch (err) {
    next(err)
  }
})

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const auth = req.auth!
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: {
        id: true,
        fullName: true,
        username: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        allBranches: true,
      },
    })

    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'User not found.')
    }

    res.json({
      user: {
        ...user,
        allBranches: auth.allBranches,
        allowedBranchIds: auth.allowedBranchIds,
        activeBranchId: auth.activeBranchId,
      },
    })
  } catch (err) {
    next(err)
  }
})

authRouter.post(
  '/change-password',
  requireAuth,
  validateBody(changePasswordSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>

      const user = await prisma.user.findUnique({ where: { id: auth.userId } })
      if (!user) {
        throw new AppError(404, 'NOT_FOUND', 'User not found.')
      }

      const valid = await verifyPassword(user.passwordHash, currentPassword)
      if (!valid) {
        throw new AppError(400, 'INVALID_PASSWORD', 'Current password is incorrect.')
      }

      const passwordHash = await hashPassword(newPassword)
      await prisma.$transaction([
        prisma.user.update({
          where: { id: user.id },
          data: { passwordHash },
        }),
        prisma.session.updateMany({
          where: {
            userId: user.id,
            id: { not: auth.sessionId },
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        }),
      ])

      res.json({ message: 'Password updated successfully.' })
    } catch (err) {
      next(err)
    }
  }
)

authRouter.post(
  '/select-branch',
  requireAuth,
  validateBody(selectBranchSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const { branchId } = req.body as z.infer<typeof selectBranchSchema>

      const branch = await prisma.branch.findFirst({
        where: { id: branchId, businessId: auth.businessId, isActive: true },
      })

      if (!branch) {
        throw new AppError(404, 'BRANCH_NOT_FOUND', 'Active branch not found.')
      }

      if (!hasBranchAccess(auth, branch.id)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      await prisma.session.update({
        where: { id: auth.sessionId },
        data: { activeBranchId: branch.id },
      })

      res.json({ activeBranchId: branch.id })
    } catch (err) {
      next(err)
    }
  }
)

authRouter.post('/verify-password', requireAuth, async (req, res, next) => {
  try {
    const password = typeof req.body?.password === 'string' ? req.body.password : ''
    if (!password) {
      res.json({ valid: false })
      return
    }
    const user = await prisma.user.findUnique({
      where: { id: req.auth!.userId },
      select: { passwordHash: true },
    })
    if (!user) {
      res.json({ valid: false })
      return
    }
    const valid = await verifyPassword(user.passwordHash, password)
    res.json({ valid })
  } catch (err) {
    next(err)
  }
})
