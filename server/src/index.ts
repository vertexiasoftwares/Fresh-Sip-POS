import { env } from './config/env.js'
import { logger } from './lib/logger.js'
import { prisma } from './lib/prisma.js'
import { createApp } from './app.js'
import { initAutoBackupScheduler } from './modules/backup/backup.routes.js'

async function start() {
  await prisma.$connect()
  const app = createApp()

  const server = app.listen(env.PORT, env.HOST, () => {
    logger.info('Vertexia POS backend started', {
      host: env.HOST,
      port: env.PORT,
      env: env.NODE_ENV,
    })
    if (env.NODE_ENV === 'production') {
      initAutoBackupScheduler()
    }
  })

  const shutdown = async () => {
    logger.info('Shutting down backend...')
    server.close(async () => {
      await prisma.$disconnect()
      process.exit(0)
    })
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

start().catch((err) => {
  logger.error('Failed to start backend', {
    error: err instanceof Error ? err.message : String(err),
  })
  process.exit(1)
})
