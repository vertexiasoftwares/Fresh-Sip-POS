import type { NextFunction, Request, Response } from 'express'
import { AppError } from '../lib/errors.js'

interface AttemptRecord {
  count: number
  resetAt: number
}

export function createRateLimiter(options: { windowMs: number; maxAttempts: number }) {
  const attempts = new Map<string, AttemptRecord>()

  return (req: Request, _res: Response, next: NextFunction) => {
    const key = req.ip || 'unknown'
    const now = Date.now()
    const current = attempts.get(key)

    if (!current || current.resetAt <= now) {
      attempts.set(key, { count: 1, resetAt: now + options.windowMs })
      next()
      return
    }

    if (current.count >= options.maxAttempts) {
      next(
        new AppError(
          429,
          'TOO_MANY_REQUESTS',
          'Too many login attempts. Please wait a few minutes and try again.'
        )
      )
      return
    }

    current.count += 1
    next()
  }
}
