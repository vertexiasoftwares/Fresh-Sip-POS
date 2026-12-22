import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LicenseAuthority } from '../company/licenseAuthority.js';
import { createRemoteLicenseStore } from '../company/remoteLicenseStore.js';
import { createCompanyCloudPublisher } from '../company/cloudPublisher.js';
import { verifyProof } from '../services/licenseProtocol.js';
import { AdminAccounts } from '../company/adminAccounts.js';
import { createRecoveryDelivery } from '../company/recoveryDelivery.js';

const directory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(directory, '.env') });

export function createCompanyApp({ authority, username, passwordHash, jwtSecret, production = false, allowedOrigins = [], recoveryEmail = '', recoveryDelivery = { mode: 'unavailable' } }) {
  if (!username || !passwordHash || !jwtSecret || jwtSecret.length < 32) throw new Error('Set company admin credentials and a JWT secret of at least 32 characters.');
  const app = express();
  const accounts = new AdminAccounts({ authority, username, passwordHash, recoveryEmail });
  const recoveryJobs = new Set();
  app.locals.recoveryJobs = recoveryJobs;
  const background = (job) => {
    recoveryJobs.add(job);
    job.catch(() => console.error('[COMPANY] Recovery delivery failed; check recovery email configuration.')).finally(() => recoveryJobs.delete(job));
  };
  app.set('trust proxy', 'loopback');
  const limits = new Map();
  const nonces = new Map();
  const cleanup = setInterval(() => {
    for (const [key, entry] of limits) if (entry.until < Date.now()) limits.delete(key);
    for (const [key, expiry] of nonces) if (expiry < Date.now()) nonces.delete(key);
  }, 60000);
  cleanup.unref();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
    if (production) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  app.use(express.json({ limit: '20kb' }));
  const rateLimit = (label, max) => (req, res, next) => {
    const key = `${label}:${req.ip}`;
    let entry = limits.get(key);
    if (!entry || entry.until < Date.now()) { entry = { count: 0, until: Date.now() + 60000 }; limits.set(key, entry); }
    if (++entry.count > max) { res.set('Retry-After', '60'); return res.status(429).json({ code: 'RATE_LIMITED', message: 'Too many requests. Please try again in one minute.' }); }
    next();
  };
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  const requireAdmin = async (req, res, next) => {
    try {
      const cookie = req.headers.cookie?.split(';').map((item) => item.trim()).find((item) => item.startsWith('vertexia_admin_session='))?.slice('vertexia_admin_session='.length);
      const session = jwt.verify(cookie, jwtSecret, { algorithms: ['HS256'] });
      if (session.scope !== 'vertexia-admin' || session.sub !== username) throw new Error();
      if ((await accounts.get()).firebaseUid) throw new Error();
      if (Number(session.version || 0) !== (await accounts.get()).sessionVersion) throw new Error();
      req.admin = username;
      next();
    } catch { res.status(401).json({ message: 'Authentication required' }); }
  };
  app.use('/admin-api', (req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin) {
      const ownOrigins = [`http://${req.headers.host}`, `https://${req.headers.host}`, ...allowedOrigins];
      if (!ownOrigins.includes(req.headers.origin)) return res.status(403).json({ message: 'Invalid request origin' });
    }
    next();
  });
  app.post('/admin-api/auth/login', rateLimit('admin-login', 10), wrap(async (req, res) => {
    const account = await accounts.get();
    if (account.firebaseUid) return res.status(403).json({ message: 'Company administration has moved to https://medkit-pos.web.app. Sign in there with your existing company credentials.' });
    const passwordValid = await bcrypt.compare(String(req.body?.password || ''), account.passwordHash);
    if (String(req.body?.username || '').trim() !== username || !passwordValid) return res.status(401).json({ message: 'Invalid admin credentials' });
    res.cookie('vertexia_admin_session', jwt.sign({ sub: username, scope: 'vertexia-admin', version: account.sessionVersion }, jwtSecret, { expiresIn: '8h' }), { httpOnly: true, sameSite: 'strict', secure: production, maxAge: 28800000 });
    res.json({ user: { username, role: 'Vertexia Admin' } });
  }));
  app.post('/admin-api/auth/logout', requireAdmin, (req, res) => {
    res.clearCookie('vertexia_admin_session', { httpOnly: true, sameSite: 'strict', secure: production }); res.status(204).end();
  });
  app.get('/admin-api/auth/session', requireAdmin, (req, res) => res.json({ user: { username, role: 'Vertexia Admin' } }));
  app.get('/admin-api/auth/recovery-options', (req, res) => res.json({ mode: recoveryDelivery.mode }));
  app.post('/admin-api/auth/forgot-password', rateLimit('forgot-password', 5), (req, res) => {
    if (recoveryDelivery.mode === 'unavailable') return res.status(503).json({ message: 'Recovery email is not configured. Contact the company server operator.' });
    const identifier = String(req.body?.identifier || '').slice(0, 254);
    background((async () => { const reset = await accounts.requestReset(identifier); if (reset) await recoveryDelivery.send(reset); })());
    res.status(202).json({ message: 'If this matches the company account, a recovery message will be delivered. The link expires in 20 minutes.' });
  });
  app.post('/admin-api/auth/reset-password', rateLimit('reset-password', 5), wrap(async (req, res) => {
    if (req.body?.newPassword !== req.body?.confirmPassword) return res.status(400).json({ message: 'The new passwords do not match.' });
    const result = await accounts.resetPassword(req.body?.token, req.body?.newPassword);
    res.clearCookie('vertexia_admin_session', { httpOnly: true, sameSite: 'strict', secure: production });
    if (recoveryDelivery.mode !== 'unavailable') background(recoveryDelivery.send({ ...result, changed: true }));
    res.json({ message: 'Password reset. Sign in with your new password.' });
  }));
  app.post('/admin-api/auth/change-password', requireAdmin, rateLimit('change-password', 5), wrap(async (req, res) => {
    if (req.body?.newPassword !== req.body?.confirmPassword) return res.status(400).json({ message: 'The new passwords do not match.' });
    await accounts.changePassword(req.body?.currentPassword, req.body?.newPassword);
    res.clearCookie('vertexia_admin_session', { httpOnly: true, sameSite: 'strict', secure: production });
    if (recoveryDelivery.mode !== 'unavailable') background(recoveryDelivery.send({ email: (await accounts.get()).recoveryEmail, changed: true }));
    res.json({ message: 'Password changed. Sign in again on all devices.' });
  }));
  app.get('/admin-api/auth/account', requireAdmin, wrap(async (req, res) => {
    const account = await accounts.get(); res.json({ username: account.username, recoveryEmail: account.recoveryEmail, deliveryMode: recoveryDelivery.mode });
  }));
  app.get('/license-api/contact', rateLimit('contact', 60), wrap(async (req, res) => res.json(await authority.settings())));
  for (const action of ['register', 'activate', 'refresh']) {
    app.post(`/license-api/${action}`, rateLimit(action, action === 'activate' ? 15 : 60), wrap(async (req, res) => {
      let device;
      try { device = verifyProof(req.body, action); } catch { return res.status(401).json({ code: 'INVALID_DEVICE_PROOF', message: 'Device verification failed. Check your computer date and time.' }); }
      const nonce = `${device.deviceId}:${device.nonce}`;
      if (nonces.has(nonce)) return res.status(409).json({ code: 'REPLAYED_REQUEST', message: 'This request has already been used.' });
      nonces.set(nonce, Date.now() + 600000);
      res.json(await authority[action](device.payload || {}, device));
    }));
  }
  app.use('/admin-api', requireAdmin);
  app.get('/admin-api/customers', wrap(async (req, res) => res.json(await authority.customers())));
  app.get('/admin-api/licenses', wrap(async (req, res) => res.json((await authority.customers()).filter((item) => item.license).map((item) => ({ ...item.license, business_id: item.business_id, business_name: item.business_name })))));
  app.post('/admin-api/licenses/:businessId/issue', wrap(async (req, res) => res.json(await authority.issue(req.params.businessId, req.body || {}, req.admin))));
  app.post('/admin-api/licenses/:businessId/manage', wrap(async (req, res) => res.json(await authority.manage(req.params.businessId, req.body || {}, req.admin))));
  app.post('/admin-api/licenses/:businessId/key', rateLimit('key-view', 30), wrap(async (req, res) => res.json(await authority.revealKey(req.params.businessId, req.admin))));
  app.post('/admin-api/licenses/:businessId/key/save', rateLimit('key-save', 10), wrap(async (req, res) => res.json(await authority.saveExistingKey(req.params.businessId, req.body || {}, req.admin))));
  app.get('/admin-api/settings', wrap(async (req, res) => res.json(await authority.settings())));
  app.put('/admin-api/settings', wrap(async (req, res) => res.json(await authority.settings(req.body || {}, req.admin))));
  app.get('/admin-api/activity', wrap(async (req, res) => res.json((await authority.read()).activity)));
  app.get('/admin-api/dashboard', wrap(async (req, res) => {
    const customers = (await authority.customers()).filter((item) => !item.archived);
    res.json({ stats: { customers: customers.length, pending: customers.filter((item) => !item.license).length, paid: customers.filter((item) => item.license?.status === 'ACTIVE').length, expired: customers.filter((item) => item.license?.status === 'EXPIRED').length, suspended: customers.filter((item) => item.license?.status === 'SUSPENDED').length }, recentActivity: (await authority.read()).activity.slice(0, 20) });
  }));
  app.use(['/admin-api', '/license-api'], (req, res) => res.status(404).json({ message: 'Endpoint not found' }));
  app.use(express.static(path.join(directory, 'dist')));
  app.get('/{*path}', (req, res) => res.sendFile(path.join(directory, 'dist', 'index.html')));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (!error.code || !error.status) console.error('[COMPANY] Request failed:', error.message);
    res.status(error.status || 503).json({ code: error.code || 'COMPANY_UNAVAILABLE', message: error.status ? error.message : 'Company licensing service is temporarily unavailable.' });
  });
  return app;
}

export async function startCompanyServer() {
  const databasePath = path.resolve(process.env.COMPANY_LICENSE_DB_PATH || path.join(directory, 'data', 'licenses.json'));
  const keyPath = process.env.COMPANY_SIGNING_KEY_PATH;
  if (!keyPath) throw new Error('COMPANY_SIGNING_KEY_PATH is required. Run npm run license:configure first.');
  await fs.mkdir(path.dirname(databasePath), { recursive: true });
  const lockPath = `${databasePath}.lock`;
  try {
    const pid = Number(await fs.readFile(lockPath, 'utf8'));
    try { process.kill(pid, 0); throw new Error('Company database is already in use by another process'); }
    catch (error) { if (error.code !== 'ESRCH') throw error; await fs.unlink(lockPath); }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const lock = await fs.open(lockPath, 'wx', 0o600);
  await lock.writeFile(String(process.pid)); await lock.close();
  try {
    const privateKey = await fs.readFile(keyPath, 'utf8');
    const publish = createCompanyCloudPublisher({ privateKey, apiUrl: process.env.MEDKIT_CLOUD_API_URL || 'https://iaqevipmygglullkzzsf.supabase.co/functions/v1/medkit-api' });
    const store = process.env.COMPANY_CLOUD_STORE === '1' ? createRemoteLicenseStore({ privateKey,
      apiUrl: process.env.MEDKIT_CLOUD_API_URL || 'https://iaqevipmygglullkzzsf.supabase.co/functions/v1/medkit-api' }) : null;
    const authority = new LicenseAuthority({ databasePath, privateKey, onChanged: publish, store });
    const publishTimer = setInterval(() => authority.read().then(publish).catch(() => {}), 60000);
    publishTimer.unref();
    await authority.mutate(() => null);
    const app = createCompanyApp({ authority, username: process.env.ADMIN_USERNAME, passwordHash: process.env.ADMIN_PASSWORD_HASH, jwtSecret: process.env.ADMIN_JWT_SECRET, production: process.env.NODE_ENV === 'production', allowedOrigins: (process.env.ADMIN_ORIGINS || 'http://localhost:8081,http://127.0.0.1:8081').split(','), recoveryEmail: process.env.ADMIN_RECOVERY_EMAIL, recoveryDelivery: createRecoveryDelivery() });
    const server = app.listen(Number(process.env.ADMIN_PORT || 5001), process.env.ADMIN_HOST || '127.0.0.1', () => console.log('[COMPANY] Licensing and admin ready on port', server.address().port));
    const stop = () => server.close(async () => { clearInterval(publishTimer); await Promise.allSettled([...app.locals.recoveryJobs]); await authority.queue; await fs.unlink(lockPath).catch(() => {}); process.exit(0); });
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    return server;
  } catch (error) { await fs.unlink(lockPath).catch(() => {}); throw error; }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) startCompanyServer().catch((error) => { console.error(error.message); process.exitCode = 1; });
