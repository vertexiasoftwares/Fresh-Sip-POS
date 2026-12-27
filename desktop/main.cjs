const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron')
const { spawn, execFile } = require('node:child_process')
const crypto = require('node:crypto')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const http = require('node:http')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')

const execFileRaw = promisify(execFile)
function execFileAsync(file, args, opts = {}) {
  return execFileRaw(file, args, { windowsHide: true, ...opts })
}

// Single-instance lock
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
  process.exit(0)
}

let mainWindow = null
let splashWindow = null
let backendProc = null
let pgProc = null
let pgStartedByUs = false
let isQuitting = false

function getDataRoot() {
  return path.join(process.env.LOCALAPPDATA || app.getPath('userData'), 'VertexiaPOS')
}

function getPgBinDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'pgsql', 'bin')
  }
  const localPg = path.join(__dirname, 'resources', 'pgsql', 'bin')
  if (fs.existsSync(localPg)) return localPg
  return 'C:\\Program Files\\PostgreSQL\\16\\bin'
}

function getServerDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'server')
    : path.join(__dirname, 'build-stage', 'server')
}

function getFrontendDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'frontend')
    : path.join(__dirname, 'build-stage', 'frontend')
}

function randomSecret() {
  return crypto.randomBytes(24).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)
}

function writeLog(logFile, msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`
  try {
    fs.appendFileSync(logFile, line)
  } catch {
    // Ignore log write failures
  }
}

function setSplashStatus() {
  // Concentric loader splash intentionally hides internal port/db text
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once('error', () => resolve(false))
    srv.once('listening', () => srv.close(() => resolve(true)))
    srv.listen(port, '127.0.0.1')
  })
}

async function findFreePort(startPort) {
  for (let p = startPort; p < startPort + 50; p += 1) {
    if (await isPortFree(p)) return p
  }
  throw new Error(`No free loopback port found starting from ${startPort}`)
}

async function protectFilePermissions(filePath) {
  if (process.platform !== 'win32') return
  const user = process.env.USERNAME
  if (!user) return
  try {
    await execFileAsync(
      'icacls',
      [filePath, '/inheritance:r', '/grant:r', `${user}:(R,W)`],
      { timeout: 10000 }
    )
  } catch {
    // Non-fatal on restricted environments
  }
}

async function loadOrCreateRuntimeConfig(configDir) {
  await fsp.mkdir(configDir, { recursive: true })
  const cfgPath = path.join(configDir, 'runtime.json')
  try {
    return JSON.parse(await fsp.readFile(cfgPath, 'utf8'))
  } catch {
    const cfg = {
      pgAdminUser: 'pgadmin',
      pgAdminPass: randomSecret(),
      appDbUser: 'vertexia_prod_app',
      appDbPass: randomSecret(),
      appDbName: 'vertexia_prod_pos',
      preferredPgPort: 5435,
      preferredBackendPort: 4010,
    }
    await fsp.writeFile(cfgPath, JSON.stringify(cfg, null, 2), 'utf8')
    await protectFilePermissions(cfgPath)
    return cfg
  }
}

async function saveRuntimeConfig(configDir, cfg) {
  const cfgPath = path.join(configDir, 'runtime.json')
  await fsp.writeFile(cfgPath, JSON.stringify(cfg, null, 2), 'utf8')
}

async function isPgAccepting(pgIsReady, port) {
  try {
    await execFileAsync(pgIsReady, ['-h', '127.0.0.1', '-p', String(port)], { timeout: 3000 })
    return true
  } catch {
    return false
  }
}

async function stopPgIfPidExists(pgCtl, pgDataDir, logFile) {
  const pidFile = path.join(pgDataDir, 'postmaster.pid')
  if (!fs.existsSync(pidFile)) return
  writeLog(logFile, 'Found existing postmaster.pid; attempting clean stop before startup...')
  try {
    await execFileAsync(pgCtl, ['-D', pgDataDir, 'stop', '-m', 'fast'], { timeout: 8000 })
  } catch {
    // If stale PID, postgres.exe cleans it up or we remove only if process is dead
    try {
      const pidText = await fsp.readFile(pidFile, 'utf8')
      const pid = Number(pidText.split(/\r?\n/)[0]?.trim())
      if (pid && !Number.isNaN(pid)) {
        try {
          process.kill(pid, 0)
          // Process is alive, wait briefly
          await new Promise((r) => setTimeout(r, 800))
        } catch {
          // Stale lock file from dead process
          await fsp.rm(pidFile, { force: true }).catch(() => {})
        }
      }
    } catch {
      // Ignore
    }
  }
}

async function ensurePostgresRunning(pgBinDir, pgDataDir, runtimeCfg, logFile) {
  const pgIsReady = path.join(pgBinDir, 'pg_isready.exe')
  const initdb = path.join(pgBinDir, 'initdb.exe')
  const pgCtl = path.join(pgBinDir, 'pg_ctl.exe')
  const postgresExe = path.join(pgBinDir, 'postgres.exe')
  const psql = path.join(pgBinDir, 'psql.exe')

  for (const bin of [pgIsReady, initdb, pgCtl, postgresExe, psql]) {
    if (!fs.existsSync(bin)) {
      throw new Error(`Required PostgreSQL binary missing: ${bin}`)
    }
  }

  const isFirstInit = !fs.existsSync(path.join(pgDataDir, 'PG_VERSION'))
  if (isFirstInit) {
    setSplashStatus('Initializing local database...')
    writeLog(logFile, 'Initializing production PostgreSQL data directory...')
    const pwFile = path.join(os.tmpdir(), `vx-pg-${Date.now()}.tmp`)
    await fsp.writeFile(pwFile, runtimeCfg.pgAdminPass, { encoding: 'ascii' })
    try {
      await execFileAsync(
        initdb,
        [
          '-D',
          pgDataDir,
          '-U',
          runtimeCfg.pgAdminUser,
          '-A',
          'scram-sha-256',
          '--pwfile',
          pwFile,
          '-E',
          'UTF8',
        ],
        { timeout: 45000 }
      )
    } finally {
      await fsp.rm(pwFile, { force: true }).catch(() => {})
    }
  }

  // Ensure any leftover/orphaned postgres on this pgDataDir is stopped cleanly
  await stopPgIfPidExists(pgCtl, pgDataDir, logFile)

  let pgPort = null
  let lastStartPort = runtimeCfg.preferredPgPort || 5435
  const pgLogPath = path.join(path.dirname(pgDataDir), 'logs', 'postgres.log')
  const confPath = path.join(pgDataDir, 'postgresql.conf')

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const candidatePort = await findFreePort(lastStartPort)
    lastStartPort = candidatePort + 1

    // Ensure loopback-only & configured port
    let conf = await fsp.readFile(confPath, 'utf8')
    conf = conf.replace(/^#?\s*port\s*=.*$/gm, `port = ${candidatePort}`)
    conf = conf.replace(/^#?\s*listen_addresses\s*=.*$/gm, "listen_addresses = '127.0.0.1'")
    if (!conf.includes(`port = ${candidatePort}`)) conf += `\nport = ${candidatePort}\n`
    if (!conf.includes("listen_addresses = '127.0.0.1'")) conf += "\nlisten_addresses = '127.0.0.1'\n"
    await fsp.writeFile(confPath, conf, 'utf8')

    const pgLogFd = fs.openSync(pgLogPath, 'a')
    setSplashStatus(`Starting local database on port ${candidatePort}...`)
    writeLog(logFile, `Spawning postgres.exe directly on 127.0.0.1:${candidatePort}...`)

    // Spawn postgres.exe directly with detached:false + windowsHide:true so no console window appears
    let pgExited = false
    let pgExitCode = null
    pgProc = spawn(
      postgresExe,
      ['-D', pgDataDir, '-p', String(candidatePort), '-c', 'listen_addresses=127.0.0.1'],
      {
        detached: false,
        stdio: ['ignore', pgLogFd, pgLogFd],
        windowsHide: true,
      }
    )
    pgProc.on('exit', (code) => {
      pgExited = true
      pgExitCode = code
    })
    fs.closeSync(pgLogFd)
    pgStartedByUs = true

    let ready = false
    const deadline = Date.now() + 25000
    while (Date.now() < deadline) {
      if (await isPgAccepting(pgIsReady, candidatePort)) {
        ready = true
        break
      }
      if (pgExited) {
        writeLog(logFile, `postgres.exe on port ${candidatePort} exited early (code=${pgExitCode}).`)
        break
      }
      await new Promise((r) => setTimeout(r, 150))
    }

    if (ready) {
      pgPort = candidatePort
      break
    }
    pgStartedByUs = false
    pgProc = null
  }

  if (!pgPort) {
    throw new Error(`PostgreSQL failed to start on loopback ports starting from ${runtimeCfg.preferredPgPort || 5435}. Check ${pgLogPath}`)
  }
  writeLog(logFile, `PostgreSQL ready on 127.0.0.1:${pgPort}.`)

  // Idempotent role & database creation (skipped on normal restarts once provisioned)
  if (isFirstInit || !runtimeCfg.dbProvisioned) {
    const env = { ...process.env, PGPASSWORD: runtimeCfg.pgAdminPass }
    const roleRes = await execFileAsync(
      psql,
      [
        '-U',
        runtimeCfg.pgAdminUser,
        '-h',
        '127.0.0.1',
        '-p',
        String(pgPort),
        '-d',
        'postgres',
        '-tAc',
        `SELECT 1 FROM pg_roles WHERE rolname = '${runtimeCfg.appDbUser}'`,
      ],
      { env, timeout: 10000 }
    )
    if (roleRes.stdout.trim() !== '1') {
      writeLog(logFile, `Creating restricted role ${runtimeCfg.appDbUser}...`)
      await execFileAsync(
        psql,
        [
          '-U',
          runtimeCfg.pgAdminUser,
          '-h',
          '127.0.0.1',
          '-p',
          String(pgPort),
          '-d',
          'postgres',
          '-v',
          'ON_ERROR_STOP=1',
          '-c',
          `CREATE ROLE ${runtimeCfg.appDbUser} WITH LOGIN PASSWORD '${runtimeCfg.appDbPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION;`,
        ],
        { env, timeout: 10000 }
      )
    }

    const dbRes = await execFileAsync(
      psql,
      [
        '-U',
        runtimeCfg.pgAdminUser,
        '-h',
        '127.0.0.1',
        '-p',
        String(pgPort),
        '-d',
        'postgres',
        '-tAc',
        `SELECT 1 FROM pg_database WHERE datname = '${runtimeCfg.appDbName}'`,
      ],
      { env, timeout: 10000 }
    )
    if (dbRes.stdout.trim() !== '1') {
      writeLog(logFile, `Creating database ${runtimeCfg.appDbName}...`)
      await execFileAsync(
        psql,
        [
          '-U',
          runtimeCfg.pgAdminUser,
          '-h',
          '127.0.0.1',
          '-p',
          String(pgPort),
          '-d',
          'postgres',
          '-v',
          'ON_ERROR_STOP=1',
          '-c',
          `CREATE DATABASE ${runtimeCfg.appDbName} OWNER ${runtimeCfg.appDbUser};`,
        ],
        { env, timeout: 10000 }
      )
    }
    runtimeCfg.dbProvisioned = true
    await saveRuntimeConfig(path.join(path.dirname(pgDataDir), 'config'), runtimeCfg)
  }

  return pgPort
}

async function runPrismaMigrations(serverDir, databaseUrl, logFile) {
  setSplashStatus('Applying database migrations...')
  writeLog(logFile, 'Applying Prisma migrations...')
  const prismaCli = path.join(serverDir, 'node_modules', 'prisma', 'build', 'index.js')
  if (!fs.existsSync(prismaCli)) {
    throw new Error(`Prisma CLI not found in packaged server: ${prismaCli}`)
  }
  const { stdout, stderr } = await execFileAsync(
    process.execPath,
    [prismaCli, 'migrate', 'deploy'],
    {
      cwd: serverDir,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        DATABASE_URL: databaseUrl,
      },
      timeout: 45000,
    }
  )
  if (stdout) writeLog(logFile, `[prisma] ${stdout.trim()}`)
  if (stderr) writeLog(logFile, `[prisma:err] ${stderr.trim()}`)
}

function pollBackendReady(port, timeoutMs = 25000) {
  const start = Date.now()
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(`http://127.0.0.1:${port}/api/health/ready`, (res) => {
        res.resume()
        if (res.statusCode === 200) {
          resolve()
        } else if (Date.now() - start > timeoutMs) {
          reject(new Error(`Backend readiness returned HTTP ${res.statusCode}`))
        } else {
          setTimeout(attempt, 150)
        }
      })
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error('Backend failed to respond to /api/health/ready within timeout'))
        } else {
          setTimeout(attempt, 150)
        }
      })
    }
    attempt()
  })
}

function startBackendProcess(params) {
  const { serverDir, frontendDir, dataRoot, pgBinDir, backendPort, host, databaseUrl, logFile } = params
  const entry = path.join(serverDir, 'dist', 'index.js')
  if (!fs.existsSync(entry)) {
    throw new Error(`Backend entry not found: ${entry}`)
  }

  writeLog(logFile, `Starting backend on ${host}:${backendPort}...`)
  backendProc = spawn(process.execPath, [entry], {
    cwd: serverDir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      HOST: host,
      PORT: String(backendPort),
      DATABASE_URL: databaseUrl,
      CORS_ORIGIN: `http://127.0.0.1:${backendPort}`,
      UPLOADS_DIR: path.join(dataRoot, 'uploads'),
      BACKUP_DIR: path.join(dataRoot, 'backups'),
      CONFIG_DIR: path.join(dataRoot, 'config'),
      FRONTEND_DIST_DIR: frontendDir,
      PG_BIN_DIR: pgBinDir,
      COOKIE_SECURE: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })

  backendProc.stdout.on('data', (d) => writeLog(logFile, `[backend] ${d.toString().trim()}`))
  backendProc.stderr.on('data', (d) => writeLog(logFile, `[backend:err] ${d.toString().trim()}`))
  backendProc.on('exit', (code) => {
    writeLog(logFile, `Backend exited with code ${code}`)
    if (!isQuitting) {
      setTimeout(() => startBackendProcess(params), 1500)
    }
  })
}

async function createWindows() {
  const dataRoot = getDataRoot()
  const pgDataDir = path.join(dataRoot, 'pgdata')
  const configDir = path.join(dataRoot, 'config')
  const logsDir = path.join(dataRoot, 'logs')
  const uploadsDir = path.join(dataRoot, 'uploads')
  const backupsDir = path.join(dataRoot, 'backups')
  await fsp.mkdir(logsDir, { recursive: true })
  await fsp.mkdir(uploadsDir, { recursive: true })
  await fsp.mkdir(backupsDir, { recursive: true })

  const logFile = path.join(logsDir, 'app.log')
  writeLog(logFile, '=== Vertexia POS desktop startup ===')

  if (!splashWindow || splashWindow.isDestroyed()) {
    splashWindow = new BrowserWindow({
      width: 460,
      height: 270,
      frame: false,
      resizable: false,
      center: true,
      icon: path.join(__dirname, 'assets', 'icon.ico'),
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    void splashWindow.loadFile(path.join(__dirname, 'splash.html')).catch((err) => {
      writeLog(logFile, `Splash load warning: ${err instanceof Error ? err.message : String(err)}`)
    })
  }

  const runtimeCfg = await loadOrCreateRuntimeConfig(configDir)

  let host = '127.0.0.1'
  try {
    const desk = JSON.parse(await fsp.readFile(path.join(configDir, 'desktop-settings.json'), 'utf8'))
    if (desk.lanEnabled === true) host = '0.0.0.0'
  } catch {
    // Default loopback-only
  }

  const pgBinDir = getPgBinDir()
  const serverDir = getServerDir()
  const frontendDir = getFrontendDir()

  const pgPort = await ensurePostgresRunning(pgBinDir, pgDataDir, runtimeCfg, logFile)

  const databaseUrl = `postgresql://${encodeURIComponent(runtimeCfg.appDbUser)}:${encodeURIComponent(
    runtimeCfg.appDbPass
  )}@127.0.0.1:${pgPort}/${runtimeCfg.appDbName}?schema=public`

  const currentVersion = app.getVersion()
  if (runtimeCfg.appliedAppVersion !== currentVersion) {
    await runPrismaMigrations(serverDir, databaseUrl, logFile)
    runtimeCfg.appliedAppVersion = currentVersion
    await saveRuntimeConfig(configDir, runtimeCfg)
  } else {
    writeLog(logFile, `Migrations already applied for v${currentVersion}; skipping migrate deploy.`)
  }

  const backendPort = await findFreePort(runtimeCfg.preferredBackendPort || 4010)
  setSplashStatus('Starting POS backend service...')
  startBackendProcess({
    serverDir,
    frontendDir,
    dataRoot,
    pgBinDir,
    backendPort,
    host,
    databaseUrl,
    logFile,
  })

  setSplashStatus('Verifying database & backend readiness...')
  await pollBackendReady(backendPort)
  writeLog(logFile, `Backend ready on http://127.0.0.1:${backendPort}`)

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 700,
    frame: false,
    fullscreenable: true,
    backgroundColor: '#f4f7f5',
    title: 'Fresh Sip POS',
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  })

  const getWinState = () =>
    !mainWindow || mainWindow.isDestroyed()
      ? null
      : {
          maximized: mainWindow.isMaximized(),
          fullscreen: mainWindow.isFullScreen(),
          minimized: mainWindow.isMinimized(),
          version: app.getVersion(),
          zoomLevel: mainWindow.webContents.getZoomLevel(),
        }

  const publishWinState = () => {
    const state = getWinState()
    if (state && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('vertexia:window-state-changed', state)
    }
  }

  mainWindow.on('maximize', publishWinState)
  mainWindow.on('unmaximize', publishWinState)
  mainWindow.on('enter-full-screen', publishWinState)
  mainWindow.on('leave-full-screen', publishWinState)

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return
    if (input.key === 'F11') {
      event.preventDefault()
      mainWindow.setFullScreen(!mainWindow.isFullScreen())
      publishWinState()
      return
    }
    if (!input.control || input.alt) return
    if (input.key === '+' || input.key === '=') {
      event.preventDefault()
      mainWindow.webContents.setZoomLevel(Math.min(3, mainWindow.webContents.getZoomLevel() + 0.5))
      publishWinState()
    } else if (input.key === '-' || input.key === '_') {
      event.preventDefault()
      mainWindow.webContents.setZoomLevel(Math.max(-3, mainWindow.webContents.getZoomLevel() - 0.5))
      publishWinState()
    } else if (input.key === '0') {
      event.preventDefault()
      mainWindow.webContents.setZoomLevel(0)
      publishWinState()
    }
  })

  const allowedOrigin = `http://127.0.0.1:${backendPort}`
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://wa.me/') || url.startsWith('mailto:') || url.startsWith('tel:')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('mailto:') || url.startsWith('tel:') || url.startsWith('https://wa.me/')) {
      event.preventDefault()
      void shell.openExternal(url)
      return
    }
    if (!url.startsWith(allowedOrigin)) {
      event.preventDefault()
    }
  })

  await mainWindow.loadURL(allowedOrigin)
  mainWindow.maximize()
  mainWindow.show()
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close()
    splashWindow = null
  }
}

ipcMain.handle('vertexia:window-state', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return null
  return {
    maximized: mainWindow.isMaximized(),
    fullscreen: mainWindow.isFullScreen(),
    minimized: mainWindow.isMinimized(),
    version: app.getVersion(),
    zoomLevel: mainWindow.webContents.getZoomLevel(),
  }
})

ipcMain.handle('vertexia:window-control', (_event, action) => {
  if (!mainWindow || mainWindow.isDestroyed()) return null
  if (action === 'minimize') {
    if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false)
    mainWindow.minimize()
  } else if (action === 'toggle-fullscreen') {
    mainWindow.setFullScreen(!mainWindow.isFullScreen())
  } else if (action === 'toggle-maximize') {
    if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false)
    else if (mainWindow.isMaximized()) mainWindow.unmaximize()
    else mainWindow.maximize()
  } else if (action === 'close') {
    mainWindow.close()
  }
  return {
    maximized: mainWindow.isMaximized(),
    fullscreen: mainWindow.isFullScreen(),
    minimized: mainWindow.isMinimized(),
    version: app.getVersion(),
    zoomLevel: mainWindow.webContents.getZoomLevel(),
  }
})

ipcMain.handle('vertexia:zoom', (_event, action) => {
  if (!mainWindow || mainWindow.isDestroyed()) return 0
  const curr = mainWindow.webContents.getZoomLevel()
  const next =
    action === 'in'
      ? Math.min(3, curr + 0.5)
      : action === 'out'
        ? Math.max(-3, curr - 0.5)
        : 0
  mainWindow.webContents.setZoomLevel(next)
  return {
    maximized: mainWindow.isMaximized(),
    fullscreen: mainWindow.isFullScreen(),
    minimized: mainWindow.isMinimized(),
    version: app.getVersion(),
    zoomLevel: next,
  }
})

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

ipcMain.handle('vertexia:get-printers', async () => {
  if (!mainWindow) return []
  return mainWindow.webContents.getPrintersAsync()
})

ipcMain.handle('vertexia:print-receipt', async (_event, opts = {}) => {
  if (!mainWindow) return false
  return new Promise((resolve, reject) => {
    mainWindow.webContents.print(
      {
        silent: Boolean(opts.silent && opts.deviceName),
        printBackground: true,
        ...(opts.deviceName ? { deviceName: opts.deviceName } : {}),
      },
      (success, failureReason) => {
        if (success) resolve(true)
        else reject(new Error(failureReason || 'Printing cancelled or failed'))
      }
    )
  })
})

ipcMain.handle('vertexia:select-folder', async () => {
  if (!mainWindow) return null
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory'],
  })
  return res.canceled ? null : res.filePaths[0]
})

async function bootWithRetry() {
  try {
    await createWindows()
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const logFile = path.join(getDataRoot(), 'logs', 'app.log')
    writeLog(logFile, `STARTUP_ERROR: ${msg}`)
    const choice = await dialog.showMessageBox({
      type: 'error',
      title: 'Fresh Sip POS Startup Error',
      message: 'Failed to start local database or backend services.',
      detail: `${msg}\n\nLogs: ${logFile}`,
      buttons: ['Retry', 'Quit'],
      defaultId: 0,
      cancelId: 1,
    })
    if (choice.response === 0) {
      await bootWithRetry()
    } else {
      await shutdownServices()
      app.quit()
    }
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  void bootWithRetry()
})

async function shutdownServices() {
  isQuitting = true
  if (backendProc && !backendProc.killed) {
    backendProc.kill('SIGTERM')
  }
  if (pgStartedByUs) {
    const pgCtl = path.join(getPgBinDir(), 'pg_ctl.exe')
    const pgDataDir = path.join(getDataRoot(), 'pgdata')
    try {
      await new Promise((resolve) => {
        const stopProc = spawn(pgCtl, ['-D', pgDataDir, 'stop', '-m', 'fast'], {
          stdio: 'ignore',
          windowsHide: true,
        })
        const t = setTimeout(() => {
          try {
            stopProc.kill()
          } catch {}
          resolve()
        }, 6000)
        stopProc.on('exit', () => {
          clearTimeout(t)
          resolve()
        })
        stopProc.on('error', () => {
          clearTimeout(t)
          resolve()
        })
      })
    } catch {
      // Ignore shutdown errors
    }
  }
}

app.on('before-quit', async (e) => {
  if (!isQuitting) {
    e.preventDefault()
    await shutdownServices()
    app.quit()
  }
})

app.on('window-all-closed', () => {
  app.quit()
})
