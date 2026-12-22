const endpoint = import.meta.env.VITE_COMPANY_API_URL || '';
const storageKey = 'vertexia-company-session';
let session;
try { session = JSON.parse(sessionStorage.getItem(storageKey) || 'null'); } catch { session = null; }
let refreshing;
const save = value => {
  session = value;
  try { if (value) sessionStorage.setItem(storageKey, JSON.stringify(value)); else sessionStorage.removeItem(storageKey); } catch { /* Memory-only access remains available. */ }
};
const accept = data => save({ idToken: data.idToken, refreshToken: data.refreshToken, expiresAt: Date.now() + data.expiresIn * 1000 });
async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${endpoint || '/admin-api'}${path}`, { ...options, credentials: endpoint ? 'omit' : 'include',
      signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/json',
        ...(endpoint && session?.idToken ? { Authorization: `Bearer ${session.idToken}` } : {}), ...options.headers } });
  } catch { throw new Error('Company service could not be reached. Check your connection and try again.'); }
  const result = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    if (endpoint && response.status === 401 && !['/auth/login', '/auth/change-password'].includes(path)) {
      save(null); window.dispatchEvent(new Event('company-session-expired'));
    }
    throw new Error(result?.message || 'Request failed');
  }
  return result;
}
export async function api(path, options = {}) {
  if (endpoint && !path.startsWith('/auth/') && !session) throw new Error('Sign in to the company workspace.');
  if (endpoint && session && session.expiresAt <= Date.now() + 60000 && path !== '/auth/login') {
    refreshing ||= request('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: session.refreshToken }) })
      .then(accept).finally(() => { refreshing = null; });
    await refreshing;
  }
  try {
    const data = await request(path, options);
    if (endpoint && path === '/auth/login') accept(data);
    return data;
  } finally {
    if (endpoint && path === '/auth/logout') save(null);
  }
}
