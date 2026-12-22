import type { NextFunction, Request, Response } from 'express'
import type { StaffRole } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { AppError } from '../lib/errors.js'
import { hashSessionToken } from '../lib/password.js'

export const SESSION_COOKIE_NAME = 'vertexia_sid'

export interface AuthContext {
  sessionId: string
  userId: string
  businessId: string
  role: StaffRole
  fullName: string
  username: string
  email: string | null
  allBranches: boolean
  allowedBranchIds: string[]
  activeBranchId: string | null
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext
    }
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME]
    if (!rawToken || typeof rawToken !== 'string') {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.')
    }

    const tokenHash = hashSessionToken(rawToken)
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            branchAccess: { select: { branchId: true } },
          },
        },
      },
    })

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new AppError(401, 'UNAUTHORIZED', 'Session expired or invalid.')
    }

    if (session.user.status !== 'ACTIVE') {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Your account is currently inactive.')
    }

    // Update lastUsedAt asynchronously (non-blocking)
    void prisma.session
      .update({
        where: { id: session.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => {})

    req.auth = {
      sessionId: session.id,
      userId: session.user.id,
      businessId: session.user.businessId,
      role: session.user.role,
      fullName: session.user.fullName,
      username: session.user.username,
      email: session.user.email,
      allBranches: session.user.allBranches || session.user.role === 'OWNER',
      allowedBranchIds: session.user.branchAccess.map((b) => b.branchId),
      activeBranchId: session.activeBranchId,
    }

    next()
  } catch (err) {
    next(err)
  }
}

export function requireRoles(...roles: StaffRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'))
      return
    }
    if (!roles.includes(req.auth.role)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'))
      return
    }
    next()
  }
}

export function hasBranchAccess(auth: AuthContext, branchId: string): boolean {
  if (auth.allBranches || auth.role === 'OWNER') {
    return true
  }
  return auth.allowedBranchIds.includes(branchId)
}
