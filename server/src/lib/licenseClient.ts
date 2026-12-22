import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { env } from '../config/env.js'
import {
  DAY,
  createProof,
  decodeSigned,
  deviceIdFor,
  hash,
  type DeviceIdentity,
} from './licenseProtocol.js'

export interface LicenseConfig {
  serverUrl?: string
  publicKey?: string
  allowLocalhost?: boolean
}

export interface LicenseRegistration {
  businessId: string
  installationId?: string
  deviceIdentifier?: string
  businessName: string
  ownerName: string
  phone?: string
  email?: string
  city?: string
  businessType?: string
}

export interface LicenseContact {
  companyName?: string
  instructions?: string
  phone?: string
  whatsapp?: string
  email?: string
}

export interface LicenseStatus {
  status: string
  accessAllowed: boolean
  configured: boolean
  online: boolean
  deviceId: string
  license_id?: string
  license_type?: string
  expires_at?: string | null
  offline_until?: string
  last_verified_at?: string
  message: string
  contact: LicenseContact
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return null
    throw err
  }
}

function atomicWrite(file: string, value: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  const fd = fs.openSync(tmp, 'w', 0o600)
  try {
    fs.writeFileSync(fd, JSON.stringify(value, null, 2))
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
  fs.renameSync(tmp, file)
}

export function machineFingerprint(): string {
  if (process.platform === 'win32') {
    const result = execFileSync(
      'reg.exe',
      ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'],
      { encoding: 'utf8', windowsHide: true, timeout: 5000 }
    )
    const id = result.match(/MachineGuid\s+REG_SZ\s+(\S+)/)?.[1]
    if (!id) throw new Error('Unable to identify this Windows computer')
    return hash(id.trim().toLowerCase())
  }
  try {
    return hash(fs.readFileSync('/etc/machine-id', 'utf8').trim())
  } catch {
    return hash(`${process.platform}:${os.hostname()}`)
  }
}

interface CacheState {
  receipt?: string | null
  lastSeen?: number
  contact?: LicenseContact
  mac?: string
}

export class LicenseClient {
  dataDir: string
  config: LicenseConfig
  lastAttempt = 0
  online = false
  lastError: (Error & { code?: string; status?: number }) | null = null
  contact: LicenseContact = {
    companyName: 'Vertexia',
    instructions: 'Contact Vertexia with the Registration ID shown below to receive your activation key.',
    phone: '+92 317 298 1931',
    whatsapp: '923172981931',
    email: 'support@vertexiaagency.com',
  }
  cachePath: string
  registrationPath: string
  identity: DeviceIdentity
  deviceId: string
  installationId: string
  cache: CacheState | null = null
  bootWall = Date.now()
  bootMono = performance.now()
  pending: Promise<void> | null = null

  constructor(dataDir: string, config: LicenseConfig) {
    this.dataDir = dataDir
    this.config = config || {}
    this.cachePath = path.join(dataDir, 'license-cache.json')
    this.registrationPath = path.join(dataDir, 'license-registration.json')
    const identityPath = path.join(dataDir, 'license-device.json')
    const machineId = machineFingerprint()

    let keys = readJson<{ publicKey: string; privateKey: string }>(identityPath)
    if (!keys) {
      const pair = crypto.generateKeyPairSync('ed25519')
      keys = {
        publicKey: pair.publicKey.export({ type: 'spki', format: 'pem' }) as string,
        privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
      }
      atomicWrite(identityPath, keys)
    }

    this.identity = { ...keys, machineId }
    this.deviceId = deviceIdFor(keys.publicKey, machineId)
    this.installationId = `inst_${this.deviceId.slice(0, 40)}`

    try {
      this.cache = readJson<CacheState>(this.cachePath)
    } catch {
      this.cache = null
      this.lastError = Object.assign(
        new Error('The saved license needs online verification. Activate again or contact support.'),
        { code: 'INVALID_CACHE' }
      )
    }
    if (this.cache?.contact) this.contact = this.cache.contact
  }

  get configured(): boolean {
    try {
      if (!this.config.serverUrl || !this.config.publicKey) return false
      const url = new URL(this.config.serverUrl)
      const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
      return (
        !url.username &&
        !url.password &&
        (url.protocol === 'https:' ||
          (url.protocol === 'http:' && local && this.config.allowLocalhost === true))
      )
    } catch {
      return false
    }
  }

  readRegistration(): LicenseRegistration | null {
    return readJson<LicenseRegistration>(this.registrationPath)
  }

  saveRegistration(registration: LicenseRegistration) {
    atomicWrite(this.registrationPath, registration)
  }

  private mac(state: Omit<CacheState, 'mac'>): string {
    return crypto
      .createHmac('sha256', this.identity.privateKey)
      .update(JSON.stringify(state))
      .digest('hex')
  }

  private persist(receipt: string | null | undefined = this.cache?.receipt) {
    const state: Omit<CacheState, 'mac'> = {
      receipt,
      lastSeen: Math.max(Date.now(), this.cache?.lastSeen || 0),
      contact: this.contact,
    }
    this.cache = { ...state, mac: this.mac(state) }
    atomicWrite(this.cachePath, this.cache)
  }

  inspect(businessId: string | null): LicenseStatus {
    const base: LicenseStatus = {
      status: 'ACTIVATION_REQUIRED',
      accessAllowed: false,
      configured: this.configured,
      online: this.online,
      deviceId: this.deviceId,
      message: this.lastError?.message || 'Enter the license key supplied by Vertexia.',
      contact: this.contact,
    }
    if (!this.configured) {
      return {
        ...base,
        status: 'SERVICE_NOT_CONFIGURED',
        message: 'Company licensing connection has not been configured. Contact Vertexia.',
      }
    }
    if (!businessId || !this.cache?.receipt) return base

    try {
      const { mac, ...state } = this.cache
      if (mac !== this.mac(state)) throw new Error('License cache was changed')
      const license = decodeSigned(this.cache.receipt, this.config.publicKey!, null)
      const permanent = license.permanent === true && license.expiresAt === null
      if (
        license.businessId !== businessId ||
        license.deviceId !== this.deviceId ||
        !Number.isFinite(license.issuedAt) ||
        (!permanent && !Number.isFinite(license.expiresAt)) ||
        !Number.isFinite(license.offlineUntil) ||
        license.offlineUntil > license.issuedAt + 7 * DAY ||
        (!permanent && license.expiresAt !== null && license.offlineUntil > license.expiresAt)
      ) {
        throw new Error('License belongs to another installation')
      }

      const now = Date.now()
      const monotonicWall = this.bootWall + performance.now() - this.bootMono
      if (now < Math.max(this.cache.lastSeen || 0, license.issuedAt, monotonicWall) - 300_000) {
        return {
          ...base,
          status: 'CLOCK_ERROR',
          message: 'Your computer date or time moved backwards. Correct the clock and verify online.',
        }
      }
      if (license.status !== 'ACTIVE') {
        return {
          ...base,
          status: license.status,
          message:
            license.status === 'SUSPENDED'
              ? 'Your license is suspended. Contact Vertexia.'
              : license.status === 'DEVICE_RELEASED'
                ? 'This computer activation was removed. Contact Vertexia to restore it, then retry verification.'
                : 'A valid license is required. Contact Vertexia for activation or renewal.',
        }
      }
      if (!permanent && license.expiresAt !== null && now >= license.expiresAt) {
        return {
          ...base,
          status: 'EXPIRED',
          message: 'Your license has expired. Contact Vertexia for renewal.',
        }
      }
      if (now >= license.offlineUntil) {
        return {
          ...base,
          status: 'ONLINE_CHECK_REQUIRED',
          message: 'Connect to the internet to verify your license. The offline allowance has ended.',
        }
      }

      if (now - (this.cache.lastSeen || 0) > 60_000) this.persist()
      return {
        ...base,
        status: 'ACTIVE',
        accessAllowed: true,
        license_id: license.licenseId,
        license_type: permanent ? 'PERMANENT' : 'DATED',
        expires_at: permanent || license.expiresAt === null ? null : new Date(license.expiresAt).toISOString(),
        offline_until: new Date(license.offlineUntil).toISOString(),
        last_verified_at: new Date(license.issuedAt).toISOString(),
        message: this.online ? 'License verified.' : 'Working offline. Connect before your offline allowance ends.',
      }
    } catch {
      return {
        ...base,
        status: 'INVALID_LICENSE',
        message: 'This license cannot be verified on this computer. Activate again or contact support.',
      }
    }
  }

  private async request(action: string, payload: Record<string, unknown>) {
    if (!this.configured) {
      throw Object.assign(new Error('The company licensing service is not configured.'), {
        code: 'SERVICE_NOT_CONFIGURED',
        status: 503,
      })
    }
    let response: Response
    try {
      response = await fetch(`${this.config.serverUrl!.replace(/\/$/, '')}/license-api/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(createProof(action, payload, this.identity, Date.now())),
        signal: AbortSignal.timeout(7000),
        redirect: 'error',
      })
    } catch {
      throw Object.assign(
        new Error('Cannot reach the company licensing server. Check your internet connection and retry.'),
        { code: 'NETWORK_ERROR', status: 503 }
      )
    }
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
    if (!response.ok) {
      throw Object.assign(new Error((data.message as string) || 'Company verification failed.'), {
        code: (data.code as string) || 'COMPANY_ERROR',
        status: response.status,
      })
    }
    return data
  }

  private accept(data: Record<string, unknown>, businessId: string) {
    const receipt = decodeSigned(String(data.receipt || ''), this.config.publicKey!, null)
    if (
      receipt.businessId !== businessId ||
      receipt.deviceId !== this.deviceId ||
      Math.abs(Date.now() - receipt.issuedAt) > 300_000
    ) {
      throw Object.assign(
        new Error('Company returned an invalid license or your computer clock is incorrect.'),
        { code: 'INVALID_LICENSE', status: 502 }
      )
    }
    if (data.contact && typeof data.contact === 'object') {
      this.contact = data.contact as LicenseContact
    }
    this.bootWall = Date.now()
    this.bootMono = performance.now()
    this.cache = null
    this.persist(String(data.receipt))
    this.online = true
    this.lastError = null
  }

  async register(registration: LicenseRegistration) {
    const result = await this.request('register', {
      ...(registration as unknown as Record<string, unknown>),
      product: 'retail-pos',
    })
    if (result.contact && typeof result.contact === 'object') {
      this.contact = result.contact as LicenseContact
    }
    return { ...result, license: this.inspect(registration.businessId) }
  }

  async status(registration: LicenseRegistration | null, force = false): Promise<LicenseStatus> {
    if (!registration?.businessId) return this.inspect(null)
    if (!this.configured) return this.inspect(registration.businessId)

    const existing = this.inspect(registration.businessId)
    const now = Date.now()
    const interval = this.lastError ? 15_000 : 15_000

    if (force || now - this.lastAttempt >= interval || !this.lastAttempt) {
      if (!this.pending) {
        this.pending = (async () => {
          this.lastAttempt = Date.now()
          try {
            await this.register(registration)
            const refreshed = await this.request('refresh', {
              businessId: registration.businessId,
              product: 'retail-pos',
            })
            this.accept(refreshed, registration.businessId)
          } catch (err: unknown) {
            const e = err as Error & { status?: number; code?: string }
            this.online = false
            this.lastError = e
            if (e.status && e.status >= 400 && e.status < 500 && e.status !== 429) {
              this.cache = null
              try {
                atomicWrite(this.cachePath, null)
              } catch {
                // ignore
              }
            }
          }
        })().finally(() => {
          this.pending = null
        })
      }
      if (!existing.accessAllowed || force) await this.pending
    }
    return this.inspect(registration.businessId)
  }

  async activate(registration: LicenseRegistration, key: string): Promise<LicenseStatus> {
    if (this.pending) await this.pending
    await this.register(registration)
    const result = await this.request('activate', {
      businessId: registration.businessId,
      key,
      deviceName: os.hostname(),
      product: 'retail-pos',
    })
    this.accept(result, registration.businessId)
    this.lastAttempt = Date.now()
    return this.inspect(registration.businessId)
  }
}

let singletonClient: LicenseClient | null = null

export function getLicenseClient(): LicenseClient {
  if (singletonClient) return singletonClient
  const candidates = [
    process.env.VERTEXIA_LICENSE_CONFIG_PATH,
    path.resolve(process.cwd(), 'desktop-license.json'),
    path.resolve(env.CONFIG_DIR, 'desktop-license.json'),
  ].filter(Boolean) as string[]

  let config: LicenseConfig = {}
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        config = JSON.parse(fs.readFileSync(candidate, 'utf8')) as LicenseConfig
        break
      }
    } catch {
      // try next
    }
  }
  singletonClient = new LicenseClient(env.CONFIG_DIR, config)
  return singletonClient
}

export function isLicenseEnforcementEnabled(): boolean {
  if (process.env.LICENSE_ENFORCEMENT === 'true') return true
  if (process.env.LICENSE_ENFORCEMENT === 'false') return false
  return env.NODE_ENV === 'production' && getLicenseClient().configured
}
