import dotenv from 'dotenv'
import path from 'node:path'
import { z } from 'zod'

dotenv.config()

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  SESSION_TTL_HOURS: z.coerce.number().min(1).max(720).default(12),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  UPLOADS_DIR: z.string().default(path.resolve(process.cwd(), 'uploads')),
  FRONTEND_DIST_DIR: z.string().optional(),
  BACKUP_DIR: z.string().default(path.resolve(process.cwd(), 'backups')),
  CONFIG_DIR: z.string().default(path.resolve(process.cwd(), 'config')),
  PG_BIN_DIR: z.string().default('C:\\Program Files\\PostgreSQL\\16\\bin'),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = parsed.data
