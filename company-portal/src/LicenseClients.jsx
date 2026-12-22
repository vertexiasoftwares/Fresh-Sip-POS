import { useEffect, useRef, useState } from 'react';
import { Check, Copy, KeyRound, Trash2, X } from 'lucide-react';
import { api } from './api';

const date = (value) => value ? new Date(value).toLocaleString() : '—';
const defaultExpiry = () => new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

function LicenseDialog({ busy, onClose, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.focus();
    return () => previous?.focus();
  }, []);
  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape' && !busy) onClose();
      if (event.key !== 'Tab') return;
      const elements = [...dialog.current.querySelectorAll('button:not(:disabled), input:not(:disabled)')];
      const first = elements[0], last = elements.at(-1);
      if (!elements.length) { event.preventDefault(); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [busy, onClose]);
  return <div className="trial-modal-backdrop"><section ref={dialog} tabIndex={-1} className="trial-modal license-modal" role="dialog" aria-modal="true" aria-labelledby="issue-heading"><button className="modal-close-button" type="button" aria-label="Close license details" disabled={busy} onClick={onClose}><X size={18} /></button>{children}</section></div>;
}

export default function LicenseClients({ customers, reload, action, busy, actionError }) {
  const [selected, setSelected] = useState(null);
  const [shownKey, setShownKey] = useState('');
  const [mode, setMode] = useState('issue');
  const [form, setForm] = useState(() => ({ expiresAt: defaultExpiry(), maxDevices: 1, permanent: false }));
  const [todayTimestamp] = useState(() => Date.now());
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [existingKey, setExistingKey] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [copiedDb, setCopiedDb] = useState('');

  const copyDb = async (name) => {
    try {
      await navigator.clipboard.writeText(name);
      setCopiedDb(name);
      setTimeout(() => setCopiedDb(''), 2500);
    } catch (_) {}
  };

  const isGarage = (c) => {
    const type = String(c.business_type || '').toLowerCase();
    const name = String(c.business_name || '').toLowerCase();
    const id = String(c.business_id || '').toLowerCase();
    return id.startsWith('biz_gar') || type.includes('garage') || type.includes('workshop') || type.includes('auto') || name.includes('garage') || name.includes('auto') || name.includes('workshop');
  };

  const isSodaShop = (c) => {
    const type = String(c.business_type || '').toLowerCase();
    const name = String(c.business_name || '').toLowerCase();
    const id = String(c.business_id || '').toLowerCase();
    return id.startsWith('biz_soda') || type.includes('beverage') || type.includes('soda') || type.includes('dessert') || type.includes('ice cream') || type.includes('milkshake') || type.includes('juice') || name.includes('soda') || name.includes('fresh sip');
  };

  const isRetail = (c) => {
    if (isGarage(c) || isSodaShop(c)) return false;
    if (c.product === 'retail-pos' || c.license?.product === 'retail-pos') return true;
    if (c.product === 'medkit-pos' || c.license?.product === 'medkit-pos') return false;
    const type = String(c.business_type || '').toLowerCase();
    const name = String(c.business_name || '').toLowerCase();
    const id = String(c.business_id || '').toLowerCase();
    return id.startsWith('biz_retail') || type.includes('retail') || type.includes('mart') || type.includes('supermarket') || type.includes('grocery') || type.includes('pos') || name.includes('mart') || name.includes('retail') || (!type.includes('pharmacy') && (type.includes('store') || type.includes('shop')));
  };

  const isPharmacy = (c) => !isGarage(c) && !isSodaShop(c) && !isRetail(c);

  const extractDbName = (customer) => {
    if (customer.database_name) return customer.database_name;
    if (customer.databaseName) return customer.databaseName;
    const match = String(customer.business_type || '').match(/\[DB:\s*([^\]]+)\]/);
    if (match && match[1]) return match[1];
    if (isGarage(customer)) {
      const cleanName = String(customer.business_name || 'garage').toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_').slice(0, 22) || 'workshop';
      const cleanId = String(customer.business_id || '').replace(/[^a-z0-9]/g, '').slice(-8);
      return `garage_${cleanName}_${cleanId}`;
    }
    return null;
  };

  const garageCount = customers.filter(isGarage).length;
  const sodaCount = customers.filter(isSodaShop).length;
  const retailCount = customers.filter(isRetail).length;
  const pharmacyCount = customers.filter(isPharmacy).length;

  const close = () => { setSelected(null); setShownKey(''); setExistingKey(''); setCopied(false); setCopyError(''); };
  const open = (customer, operation = 'issue') => {
    setSelected(customer); setMode(operation); setShownKey(''); setExistingKey(''); setCopied(false); setCopyError('');
    setForm({ expiresAt: Date.parse(customer.license?.expires_at) > todayTimestamp ? customer.license.expires_at.slice(0, 10) : defaultExpiry(), maxDevices: customer.license?.max_devices || 1, permanent: customer.license?.license_type === 'PERMANENT' });
  };
  const reveal = async (customer) => {
    open(customer, customer.license.key_saved ? 'key' : 'legacy');
    if (!customer.license.key_saved) return;
    const result = await action(() => api(`/licenses/${customer.business_id}/key`, { method: 'POST', body: JSON.stringify({}) }));
    if (result) { setShownKey(result.key); await reload(); }
  };
  const saveExisting = async (event) => {
    event.preventDefault();
    const result = await action(async () => {
      await api(`/licenses/${selected.business_id}/key/save`, { method: 'POST', body: JSON.stringify({ key: existingKey }) });
      return api(`/licenses/${selected.business_id}/key`, { method: 'POST', body: JSON.stringify({}) });
    });
    if (result) { setExistingKey(''); setMode('key'); setShownKey(result.key); await reload(); }
  };
  const submit = async (event) => {
    event.preventDefault();
    const expiresAt = form.permanent ? null : new Date(`${form.expiresAt}T23:59:59.999Z`).toISOString();
    const result = await action(() => api(`/licenses/${selected.business_id}/${mode === 'issue' ? 'issue' : 'manage'}`, {
      method: 'POST', body: JSON.stringify(mode === 'issue' ? { expiresAt, permanent: form.permanent, unlimitedDevices: true } : { action: 'renew', expiresAt, permanent: form.permanent }),
    }));
    if (result) { if (result.key) setShownKey(result.key); else close(); await reload(); }
  };
  const manage = async (customer, operation, deviceId) => {
    const result = await action(() => api(`/licenses/${customer.business_id}/manage`, { method: 'POST', body: JSON.stringify({ action: operation, deviceId }) }));
    if (result) await reload();
  };
  const copy = async () => {
    setCopyError('');
    try { await navigator.clipboard.writeText(shownKey); setCopied(true); }
    catch { setCopied(false); setCopyError('Copy was unavailable. Select the key text and copy it manually.'); }
  };

  const filtered = customers.filter((customer) => {
    const dbName = extractDbName(customer) || '';
    const matchesSearch = `${customer.business_name} ${customer.city} ${customer.business_id} ${customer.phone} ${customer.business_type || ''} ${dbName}`.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;
    if (categoryFilter === 'garage') return isGarage(customer);
    if (categoryFilter === 'soda') return isSodaShop(customer);
    if (categoryFilter === 'retail') return isRetail(customer);
    if (categoryFilter === 'pharmacy') return isPharmacy(customer);
    return true;
  });

  return <>
    <section className="license-toolbar">
      <div>
        <h2>Client licensing</h2>
        <p>Unified license control for Pharmacies, Retail Stores / Marts, and Auto Workshops.</p>
      </div>
      <input aria-label="Search clients" placeholder="Search name, city or Registration ID" value={search} onChange={(event) => setSearch(event.target.value)} />
      <button onClick={reload} disabled={busy}>Refresh</button>
    </section>

    {/* Category Filter Pills */}
    <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
      <button
        type="button"
        onClick={() => setCategoryFilter('all')}
        style={{
          padding: '6px 14px',
          borderRadius: '20px',
          border: '1px solid #cbd5e1',
          background: categoryFilter === 'all' ? '#1e293b' : '#ffffff',
          color: categoryFilter === 'all' ? '#ffffff' : '#334155',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          transition: 'all 0.15s ease',
        }}
      >
        All Systems ({customers.length})
      </button>
      <button
        type="button"
        onClick={() => setCategoryFilter('soda')}
        style={{
          padding: '6px 14px',
          borderRadius: '20px',
          border: '1px solid #1b7a2f',
          background: categoryFilter === 'soda' ? '#1b7a2f' : '#edf7ef',
          color: categoryFilter === 'soda' ? '#ffffff' : '#0f5621',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          transition: 'all 0.15s ease',
        }}
      >
        🥤 Soda Shops ({sodaCount})
      </button>
      <button
        type="button"
        onClick={() => setCategoryFilter('retail')}
        style={{
          padding: '6px 14px',
          borderRadius: '20px',
          border: '1px solid #6d4aff',
          background: categoryFilter === 'retail' ? '#6d4aff' : '#f5f3ff',
          color: categoryFilter === 'retail' ? '#ffffff' : '#6d4aff',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          transition: 'all 0.15s ease',
        }}
      >
        🛒 Retail POS / Marts ({retailCount})
      </button>
      <button
        type="button"
        onClick={() => setCategoryFilter('pharmacy')}
        style={{
          padding: '6px 14px',
          borderRadius: '20px',
          border: '1px solid #10b981',
          background: categoryFilter === 'pharmacy' ? '#10b981' : '#f0fdf4',
          color: categoryFilter === 'pharmacy' ? '#ffffff' : '#047857',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          transition: 'all 0.15s ease',
        }}
      >
        🏥 Pharmacies ({pharmacyCount})
      </button>
      <button
        type="button"
        onClick={() => setCategoryFilter('garage')}
        style={{
          padding: '6px 14px',
          borderRadius: '20px',
          border: '1px solid #f95932',
          background: categoryFilter === 'garage' ? '#f95932' : '#fff7ed',
          color: categoryFilter === 'garage' ? '#ffffff' : '#c2410c',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          transition: 'all 0.15s ease',
        }}
      >
        🚗 Auto Workshops / Garages ({garageCount})
      </button>
    </div>

    {!filtered.length && <section className="coming-soon"><h2>No matching registrations</h2><p>After a client registers their POS or Garage CRM, their installation appears here. Use Refresh to see new registrations.</p></section>}
    <div className="license-client-list">{filtered.map((customer) => {
      const status = customer.archived ? 'ARCHIVED' : customer.license?.status || 'ACTIVATION REQUIRED';
      const garage = isGarage(customer);
      const soda = isSodaShop(customer);
      const retail = isRetail(customer);
      const dbName = extractDbName(customer);
      return <article className="license-client" key={customer.business_id}>
        <div className="license-client-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>{customer.business_name}</h3>
              <span style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '12px',
                background: garage ? '#ffedd5' : soda ? '#dcfce7' : retail ? '#ede9fe' : '#d1fae5',
                color: garage ? '#c2410c' : soda ? '#15803d' : retail ? '#6d28d9' : '#065f46',
                border: `1px solid ${garage ? '#fdba74' : soda ? '#86efac' : retail ? '#c4b5fd' : '#a7f3d0'}`,
              }}>
                {garage ? '🚗 Auto Workshop / Garage' : soda ? '🥤 Soda & Beverage POS' : retail ? '🛒 Retail POS / Mart' : '🏥 Pharmacy POS'}
              </span>
            </div>
            <p style={{ marginTop: '4px' }}>{customer.owner_name} · {customer.city} · {customer.phone}</p>
            <code>{customer.business_id}</code>
            {dbName && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', fontWeight: 600, color: '#475569' }}>🗄️ Atlas DB:</span>
                <code style={{ fontSize: '11px', fontWeight: 700, background: '#f1f5f9', color: '#0f172a', padding: '2px 6px', borderRadius: '4px' }}>
                  {dbName}
                </code>
                <button
                  type="button"
                  onClick={() => copyDb(dbName)}
                  style={{
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    padding: '2px 6px',
                    color: copiedDb === dbName ? '#10b981' : '#f95932',
                    fontSize: '10px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                  }}
                  title="Copy MongoDB Atlas database name"
                >
                  {copiedDb === dbName ? <Check size={11} /> : <Copy size={11} />}
                  <span>{copiedDb === dbName ? 'Copied' : 'Copy DB'}</span>
                </button>
              </div>
            )}
          </div>
          <span className={`license-status ${status === 'ACTIVE' ? '' : 'expired'}`}>{status}</span>
        </div>
        <div className="license-client-meta"><span>License validity<strong>{customer.license?.license_type === 'PERMANENT' ? 'Permanent · No expiry' : date(customer.license?.expires_at)}</strong></span><span>Computers<strong>{customer.devices.filter((device) => !device.revoked_at).length} active · Unlimited</strong></span>{customer.license?.key_hint && <span>Key ending<strong>{customer.license.key_hint}</strong></span>}</div>
        <div className="license-actions">
          {customer.license && <button className="activate-button" disabled={busy} onClick={() => reveal(customer)}><KeyRound size={14} />View / copy license key</button>}
          {customer.archived ? <button disabled={busy} onClick={() => manage(customer, 'restore')}>Restore client</button> : <>
            {!customer.license && <button className="activate-button" disabled={busy} onClick={() => open(customer)}>Generate license key</button>}
            {customer.license && <><button disabled={busy} onClick={() => open(customer, 'renew')}>Change validity</button><button className="lock-button" disabled={busy} onClick={() => manage(customer, customer.license.status === 'SUSPENDED' ? 'resume' : 'suspend')}>{customer.license.status === 'SUSPENDED' ? 'Resume' : 'Suspend'}</button><button disabled={busy} onClick={() => open(customer)}>Replace key</button></>}
            <button className="delete-button" disabled={busy} onClick={() => { if (window.confirm(`Archive ${customer.business_name} and suspend its license?`)) manage(customer, 'archive'); }}>Archive</button>
          </>}
          <button
            type="button"
            className="delete-button"
            style={{ backgroundColor: '#dc2626', color: '#ffffff', borderColor: '#b91c1c' }}
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Permanently DELETE "${customer.business_name}" (${customer.business_id})?\n\nThis will completely remove this client from the admin database.`)) {
                manage(customer, 'delete');
              }
            }}
          >
            <Trash2 size={13} style={{ marginRight: '4px', verticalAlign: '-1px' }} />Delete
          </button>
        </div>
        {customer.devices.length > 0 && <details className="license-devices" open={customer.devices.some((device) => device.revoked_at)}><summary>Registered computers ({customer.devices.length})</summary><p className="device-help">Unlimited computers are supported per license. Remove activation blocks an individual computer; Restore computer lets it use the existing license again.</p>{customer.devices.map((device) => <div key={device.device_id}><span><strong>{device.name}<span className={`device-state ${device.revoked_at ? 'removed' : ''}`}>{device.revoked_at ? 'Activation removed' : 'Activated'}</span></strong><small>{device.device_id.slice(0, 16)} · Product: {device.product || customer.product || 'medkit-pos'} · Last verified {date(device.last_seen_at)}</small></span>{device.revoked_at ? <button disabled={busy || customer.archived || !customer.license} onClick={() => manage(customer, 'restore-device', device.device_id)}>Restore computer</button> : <button disabled={busy} onClick={() => { if (window.confirm(`Remove activation for ${device.name}? This blocks this PC at its next online check, even with a new key. Use Restore computer to undo. Existing offline access may continue for up to 7 days.`)) manage(customer, 'release-device', device.device_id); }}>Remove activation</button>}</div>)}</details>}
      </article>;
    })}</div>
    {selected && <LicenseDialog busy={busy} onClose={close}>
      <h2 id="issue-heading">{shownKey ? 'Client license key' : mode === 'key' ? 'Saved license key' : mode === 'legacy' ? 'Save the original license key' : mode === 'renew' ? 'Change license validity' : 'Issue license key'}</h2><p>{selected.business_name} · {selected.city}</p><code className="registration-code">{selected.business_id}</code>
      {shownKey ? <><div className="issued-key"><code>{shownKey}</code><button onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'Copied' : 'Copy key'}</button></div><p className="muted">This is the client's saved activation key. Use View / copy license key whenever you need it again. Viewing or copying preserves the key, validity and access status.</p>{copyError && <p className="form-error" role="alert">{copyError}</p>}<button className="primary-button" disabled={busy} onClick={close}>Done</button></>
        : mode === 'key' ? <><p className="muted" role="status">{busy ? 'Loading saved key...' : 'The key could not be loaded. Close this window and try again.'}</p>{actionError && <p className="form-error" role="alert">{actionError}</p>}</>
        : mode === 'legacy' ? <><p className="info-note">Older keys were saved only as hashes, so their original text cannot be recovered. If you kept the original key, enter it once below. It will be verified and saved without changing the client's license.</p><form onSubmit={saveExisting}><label>Original license key<input required autoComplete="off" spellCheck={false} maxLength={100} placeholder="VR-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX or MK-..." value={existingKey} onChange={(event) => setExistingKey(event.target.value)} /></label>{actionError && <p className="form-error" role="alert">{actionError}</p>}<div className="trial-modal-actions"><button className="primary-button" disabled={busy}>{busy ? 'Saving...' : 'Save existing key'}</button><button type="button" disabled={busy} onClick={close}>Cancel</button></div></form><p className="muted">If you no longer have the original key, close this window and use Replace key to issue a replacement. Replacing is a separate action and disables activation with the old key.</p></>
        : <form onSubmit={submit}>
          <label className="checkbox-field"><input type="checkbox" checked={form.permanent} onChange={(event) => setForm({ ...form, permanent: event.target.checked })} /><span>Permanent license<small>No expiry date. Company can still suspend access.</small></span></label>
          {!form.permanent && <label>Valid through (UTC)<input type="date" required value={form.expiresAt} min={new Date(todayTimestamp).toISOString().slice(0, 10)} onChange={(event) => setForm({ ...form, expiresAt: event.target.value })} /></label>}
          {selected.license && mode === 'issue' && <p className="info-note">This generates a different key and disables activation with the old key. To keep the same key, use View / copy license key or Change validity.</p>}
          {actionError && <p className="form-error" role="alert">{actionError}</p>}<div className="trial-modal-actions"><button className="primary-modal-button" disabled={busy}>{busy ? 'Saving...' : mode === 'renew' ? 'Change license validity' : 'Generate key'}</button><button type="button" disabled={busy} onClick={close}>Cancel</button></div>
        </form>}
    </LicenseDialog>}
  </>;
}
