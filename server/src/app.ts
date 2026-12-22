import express from 'express'
import path from 'node:path'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import { env } from './config/env.js'
import { logger } from './lib/logger.js'
import { errorHandler } from './middleware/errorHandler.js'
import { healthRouter } from './modules/health/health.routes.js'
import { setupRouter } from './modules/setup/setup.routes.js'
import { authRouter } from './modules/auth/auth.routes.js'
import { businessRouter } from './modules/business/business.routes.js'
import { staffRouter } from './modules/staff/staff.routes.js'
import { catalogRouter } from './modules/catalog/catalog.routes.js'
import { inventoryRouter } from './modules/inventory/inventory.routes.js'
import { recipesRouter } from './modules/recipes/recipes.routes.js'
import { uploadsRouter } from './modules/uploads/uploads.routes.js'
import { shiftsRouter } from './modules/shifts/shifts.routes.js'
import { ordersRouter } from './modules/orders/orders.routes.js'
import { suppliersRouter } from './modules/suppliers/suppliers.routes.js'
import { purchasesRouter } from './modules/purchases/purchases.routes.js'
import { expensesRouter } from './modules/expenses/expenses.routes.js'
import { customersRouter } from './modules/customers/customers.routes.js'
import { productionRouter } from './modules/production/production.routes.js'
import { reportsRouter } from './modules/reports/reports.routes.js'
import { backupRouter, isRestoreInProgress } from './modules/backup/backup.routes.js'
import { licenseRouter, createLicenseGateMiddleware } from './modules/license/license.routes.js'

export function createApp() {
  const app = express()

  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  )
  app.use(express.json({ limit: '2mb' }))
  app.use(cookieParser())

  app.use((req, res, next) => {
    const start = Date.now()
    res.on('finish', () => {
      logger.info('http_request', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        ms: Date.now() - start,
      })
    })
    next()
  })

  app.use('/uploads', express.static(path.resolve(env.UPLOADS_DIR)))

  app.use((req, res, next) => {
    if (isRestoreInProgress() && req.method !== 'GET' && !req.path.startsWith('/api/health')) {
      res.status(503).json({
        error: {
          code: 'RESTORE_IN_PROGRESS',
          message: 'Database restore is in progress. Please wait.',
        },
      })
      return
    }
    next()
  })

  app.use('/api', healthRouter)
  app.use('/api/setup', setupRouter)
  app.use('/api/license', licenseRouter)
  app.use(createLicenseGateMiddleware())
  app.use('/api/auth', authRouter)
  app.use('/api/business', businessRouter)
  app.use('/api/staff', staffRouter)
  app.use('/api/catalog', catalogRouter)
  app.use('/api/inventory', inventoryRouter)
  app.use('/api/recipes', recipesRouter)
  app.use('/api/uploads', uploadsRouter)
  app.use('/api/shifts', shiftsRouter)
  app.use('/api/orders', ordersRouter)
  app.use('/api/suppliers', suppliersRouter)
  app.use('/api/purchases', purchasesRouter)
  app.use('/api/expenses', expensesRouter)
  app.use('/api/customers', customersRouter)
  app.use('/api/production', productionRouter)
  app.use('/api/reports', reportsRouter)
  app.use('/api/backup', backupRouter)

  if (env.FRONTEND_DIST_DIR) {
    const distDir = path.resolve(env.FRONTEND_DIST_DIR)
    app.use(express.static(distDir))
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  }

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found.',
      },
    })
  })

  app.use(errorHandler)

  return app
}
