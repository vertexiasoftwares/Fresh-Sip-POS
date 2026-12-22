import crypto from 'node:crypto'

export const DAY = 86_400_000

export const hash = (value: string): string =>
  crypto.createHash('sha256').update(value).digest('hex')

export const validId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value)

export const deviceIdFor = (publicKey: string, machineId: string): string =>
  hash(`${publicKey}\n${machineId}`)

export const ALLOWED_LICENSE_PRODUCTS = new Set(['medkit-pos', 'retail-pos', 'garage-crm'])

export interface SignedLicensePayload {
  version: number
  product: string
  licenseId: string
  businessId: string
  deviceId: string
  status: string
  permanent?: boolean
  issuedAt: number
  expiresAt: number | null
  offlineUntil: number
}

export function decodeSigned(
  token: string,
  publicKey: string,
  expectedProduct: string | null = null
): SignedLicensePayload {
  const parts = String(token || '').split('.')
  if (
    parts.length !== 2 ||
    parts[0].length > 20000 ||
    !crypto.verify(null, Buffer.from(parts[0]), publicKey, Buffer.from(parts[1], 'base64url'))
  ) {
    throw new Error('Invalid license signature')
  }
  const result = JSON.parse(Buffer.from(parts[0], 'base64url').toString()) as SignedLicensePayload
  const validProduct = expectedProduct
    ? result.product === expectedProduct
    : ALLOWED_LICENSE_PRODUCTS.has(result.product)
  if (result.version !== 1 || !validProduct) {
    throw new Error('Invalid license product')
  }
  return result
}

export interface DeviceIdentity {
  publicKey: string
  privateKey: string
  machineId: string
}

export function createProof(
  action: string,
  payload: Record<string, unknown>,
  identity: DeviceIdentity,
  now = Date.now()
) {
  const body = {
    action,
    payload,
    publicKey: identity.publicKey,
    machineId: identity.machineId,
    timestamp: now,
    nonce: crypto.randomBytes(24).toString('hex'),
  }
  return {
    ...body,
    signature: crypto
      .sign(null, Buffer.from(JSON.stringify(body)), identity.privateKey)
      .toString('base64url'),
  }
}
