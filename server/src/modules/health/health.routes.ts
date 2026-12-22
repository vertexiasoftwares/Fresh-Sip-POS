import { Router } from 'express'
import { prisma } from '../../lib/prisma.js'

export const healthRouter = Router()

healthRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'vertexia-pos-backend',
    timestamp: new Date().toISOString(),
  })
})

healthRouter.get('/health/ready', async (_req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({
      status: 'ready',
      database: 'connected',
      timestamp: new Date().toISOString(),
    })
  } catch (err) {
    next(err)
  }
})
