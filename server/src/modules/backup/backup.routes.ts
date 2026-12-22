import { Router } from 'express'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { env } from '../../config/env.js'
import { AppError } from '../../lib/errors.js'
import { logger } from '../../lib/logger.js'
import { prisma } from '../../lib/prisma.js'
import { requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'

const execFileAsync = promisify(execFile)

const CURRENT_SCHEMA_VERSION = '0005_production_batches_and_settings'
const APP_VERSION = '1.0.0'

export interface DesktopBackupConfig {
  autoBackupEnabled: boolean
  frequency: 'DAILY' | 'WEEKLY'
  backupTime: string
  destinationDir: string
  retentionDays: number
  lastBackupAt: string | null
  lastBackupStatus: 'SUCCESS' | 'FAILED' | null
  lastBackupError: string | null
  printerName: string
  silentPrint: boolean
  autoPrintAfterCheckout: boolean
  lanEnabled: boolean
}

let restoreInProgress = false
export function isRestoreInProgress() {
  return restoreInProgress
}

function getConfigFilePath() {
  return path.join(env.CONFIG_DIR, 'desktop-settings.json')
}

export async function readDesktopConfig(): Promise<DesktopBackupConfig> {
  const defaults: DesktopBackupConfig = {
    autoBackupEnabled: true,
    frequency: 'DAILY',
    backupTime: '22:00',
    destinationDir: env.BACKUP_DIR,
    retentionDays: 14,
    lastBackupAt: null,
    lastBackupStatus: null,
    lastBackupError: null,
    printerName: '',
    silentPrint: false,
    autoPrintAfterCheckout: false,
    lanEnabled: false,
  }
  try {
    const raw = await fs.readFile(getConfigFilePath(), 'utf8')
    return { ...defaults, ...JSON.parse(raw) }
  } catch {
    return defaults
  }
}

async function writeDesktopConfig(cfg: DesktopBackupConfig) {
  await fs.mkdir(env.CONFIG_DIR, { recursive: true })
  await fs.writeFile(getConfigFilePath(), JSON.stringify(cfg, null, 2), 'utf8')
}

function parsePgConnection(dbUrl: string) {
  const u = new URL(dbUrl)
  return {
    host: u.hostname,
    port: u.port || '5432',
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ''),
  }
}

async function copyDirSafe(src: string, dest: string) {
  try {
    await fs.access(src)
  } catch {
    return
  }
  await fs.mkdir(dest, { recursive: true })
  const entries = await fs.readdir(src, { withFileTypes: true })
  for (const entry of entries) {
    const sPath = path.join(src, entry.name)
    const dPath = path.join(dest, entry.name)
    if (entry.isDirectory()) {
      await copyDirSafe(sPath, dPath)
    } else {
      await fs.copyFile(sPath, dPath)
    }
  }
}

async function applyRetentionPolicy(destinationDir: string, retentionDays: number) {
  if (retentionDays <= 0) return
  const cutoff = Date.now() - retentionDays * 86400_000
  try {
    const entries = await fs.readdir(destinationDir, { withFileTypes: true })
    for (const e of entries) {
      if (!e.isDirectory() || !e.name.startsWith('vertexia-backup-')) continue
      const full = path.join(destinationDir, e.name)
      const stat = await fs.stat(full)
      if (stat.mtimeMs < cutoff) {
        await fs.rm(full, { recursive: true, force: true })
      }
    }
  } catch {
    // Non-fatal retention cleanup error
  }
}

export async function runFullBackup(targetDirOverride?: string) {
  const cfg = await readDesktopConfig()
  const destRoot = targetDirOverride || cfg.destinationDir || env.BACKUP_DIR
  await fs.mkdir(destRoot, { recursive: true })

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupFolder = path.join(destRoot, `vertexia-backup-${stamp}`)
  await fs.mkdir(backupFolder, { recursive: true })

  const dumpFile = path.join(backupFolder, 'database.dump')
  const pgDumpExe = path.join(env.PG_BIN_DIR, 'pg_dump.exe')
  const pg = parsePgConnection(env.DATABASE_URL)

  try {
    await execFileAsync(
      pgDumpExe,
      ['-h', pg.host, '-p', pg.port, '-U', pg.user, '-Fc', '-f', dumpFile, pg.database],
      { env: { ...process.env, PGPASSWORD: pg.password }, windowsHide: true }
    )

    await copyDirSafe(env.UPLOADS_DIR, path.join(backupFolder, 'uploads'))

    const business = await prisma.business.findFirst({ select: { name: true } })
    const manifest = {
      appVersion: APP_VERSION,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      businessName: business?.name || 'Vertexia POS',
      createdAt: new Date().toISOString(),
      includesUploads: true,
    }
    await fs.writeFile(
      path.join(backupFolder, 'manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf8'
    )

    cfg.lastBackupAt = manifest.createdAt
    cfg.lastBackupStatus = 'SUCCESS'
    cfg.lastBackupError = null
    await writeDesktopConfig(cfg)
    await applyRetentionPolicy(destRoot, cfg.retentionDays)

    return { backupPath: backupFolder, manifest }
  } catch (err) {
    cfg.lastBackupStatus = 'FAILED'
    cfg.lastBackupError = err instanceof Error ? err.message : String(err)
    await writeDesktopConfig(cfg).catch(() => {})
    await fs.rm(backupFolder, { recursive: true, force: true }).catch(() => {})
    throw err
  }
}

export async function listBackups(destinationDir: string) {
  try {
    const entries = await fs.readdir(destinationDir, { withFileTypes: true })
    const results: Array<{
      name: string
      path: string
      createdAt: string
      businessName: string
      schemaVersion: string
    }> = []
    for (const e of entries) {
      if (!e.isDirectory() || !e.name.startsWith('vertexia-backup-')) continue
      const full = path.join(destinationDir, e.name)
      try {
        const raw = await fs.readFile(path.join(full, 'manifest.json'), 'utf8')
        const m = JSON.parse(raw)
        results.push({
          name: e.name,
          path: full,
          createdAt: m.createdAt,
          businessName: m.businessName,
          schemaVersion: m.schemaVersion,
        })
      } catch {
        // Ignore incomplete backup folder
      }
    }
    return results.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  } catch {
    return []
  }
}

export async function restoreFromBackup(backupPath: string) {
  const manifestPath = path.join(backupPath, 'manifest.json')
  const dumpPath = path.join(backupPath, 'database.dump')

  let manifest: { schemaVersion?: string }
  try {
    manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
    await fs.access(dumpPath)
  } catch {
    throw new AppError(
      400,
      'INVALID_BACKUP',
      'Selected backup folder is missing manifest.json or database.dump.'
    )
  }

  if (manifest.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    throw new AppError(
      400,
      'INCOMPATIBLE_BACKUP_SCHEMA',
      `Backup schema (${manifest.schemaVersion}) does not match current version (${CURRENT_SCHEMA_VERSION}).`
    )
  }

  restoreInProgress = true
  try {
    // Create safety backup of current state before overwriting
    await runFullBackup()

    const pgRestoreExe = path.join(env.PG_BIN_DIR, 'pg_restore.exe')
    const pg = parsePgConnection(env.DATABASE_URL)

    await execFileAsync(
      pgRestoreExe,
      [
        '--clean',
        '--if-exists',
        '--no-owner',
        '--no-acl',
        '-h',
        pg.host,
        '-p',
        pg.port,
        '-U',
        pg.user,
        '-d',
        pg.database,
        dumpPath,
      ],
      { env: { ...process.env, PGPASSWORD: pg.password }, windowsHide: true }
    )

    const backupUploads = path.join(backupPath, 'uploads')
    await copyDirSafe(backupUploads, env.UPLOADS_DIR)

    return { restoredFrom: backupPath, manifest }
  } finally {
    restoreInProgress = false
  }
}

export function initAutoBackupScheduler() {
  const check = async () => {
    try {
      const cfg = await readDesktopConfig()
      if (!cfg.autoBackupEnabled) return

      const now = new Date()
      const minIntervalMs = cfg.frequency === 'WEEKLY' ? 7 * 86400_000 : 24 * 3600_000
      const lastMs = cfg.lastBackupAt ? new Date(cfg.lastBackupAt).getTime() : 0

      // Catch up missed backup if elapsed time exceeds frequency interval
      if (now.getTime() - lastMs >= minIntervalMs) {
        logger.info('Running scheduled/missed automatic backup')
        await runFullBackup()
      }
    } catch (err) {
      logger.error('Automatic backup failed', {
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  // Run check 30s after startup (catch up missed backups) and every 30 minutes
  setTimeout(() => void check(), 30_000).unref()
  setInterval(() => void check(), 30 * 60_000).unref()
}

const configSchema = z.object({
  autoBackupEnabled: z.boolean().optional(),
  frequency: z.enum(['DAILY', 'WEEKLY']).optional(),
  backupTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  destinationDir: z.string().trim().min(1).optional(),
  retentionDays: z.number().int().min(1).max(365).optional(),
  printerName: z.string().max(200).optional(),
  silentPrint: z.boolean().optional(),
  autoPrintAfterCheckout: z.boolean().optional(),
  lanEnabled: z.boolean().optional(),
})

export const backupRouter = Router()

backupRouter.use(requireAuth)

backupRouter.get('/status', async (_req, res, next) => {
  try {
    const cfg = await readDesktopConfig()
    const history = await listBackups(cfg.destinationDir || env.BACKUP_DIR)
    res.json({ config: cfg, history })
  } catch (err) {
    next(err)
  }
})

backupRouter.put(
  '/config',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(configSchema),
  async (req, res, next) => {
    try {
      const current = await readDesktopConfig()
      const updated = { ...current, ...(req.body as Partial<DesktopBackupConfig>) }
      await writeDesktopConfig(updated)
      res.json({ config: updated })
    } catch (err) {
      next(err)
    }
  }
)

backupRouter.post(
  '/run',
  requireRoles('OWNER', 'MANAGER'),
  async (req, res, next) => {
    try {
      const targetDir =
        typeof req.body?.destinationDir === 'string' && req.body.destinationDir.trim()
          ? req.body.destinationDir.trim()
          : undefined
      const result = await runFullBackup(targetDir)
      res.status(201).json(result)
    } catch (err) {
      next(err)
    }
  }
)

backupRouter.post(
  '/restore',
  requireRoles('OWNER'),
  validateBody(z.object({ backupPath: z.string().min(1), confirm: z.literal(true) })),
  async (req, res, next) => {
    try {
      const { backupPath } = req.body as { backupPath: string }
      const result = await restoreFromBackup(backupPath)
      res.json(result)
    } catch (err) {
      next(err)
    }
  }
)
