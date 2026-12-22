import { useCallback, useEffect, useState } from 'react';
import { Activity as ActivityIcon, ArrowUpRight, Building2, CheckCircle2, Clock3, KeyRound, LayoutDashboard, LogOut, Monitor, RefreshCw, Settings2, ShieldCheck, ShieldOff, Users } from 'lucide-react';
import { api } from './api';
import { AccountSecurity, Login, ResetPassword } from './AuthViews';
import LicenseClients from './LicenseClients';

const navigation = [['Dashboard', LayoutDashboard], ['Customers', Users], ['Licenses', KeyRound], ['Activity', ActivityIcon], ['Settings', Settings2], ['Security', ShieldCheck]];
const stats = [['Customers', 'customers', Building2], ['Awaiting activation', 'pending', Clock3], ['Active licenses', 'paid', CheckCircle2], ['Expired', 'expired', KeyRound], ['Suspended', 'suspended', ShieldOff]];
const date = (value) => value ? new Date(value).toLocaleString() : '—';

function ContactSettings({ action }) {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState('');
  useEffect(() => { api('/settings').then(setForm).catch((failure) => setLoadError(failure.message)); }, []);
  if (!form) return <p role={loadError ? 'alert' : 'status'}>{loadError || 'Loading company settings...'}</p>;
  const save = async (event) => { event.preventDefault(); setSaved(false); const result = await action(() => api('/settings', { method: 'PUT', body: JSON.stringify(form) })); if (result) setSaved(true); };
  return <section className="settings-panel"><h2>Client support details</h2><p className="muted">These details appear on the client’s activation page under “How do I get a license key?”</p><form onSubmit={save}>{[['companyName', 'Company name'], ['phone', 'Phone with country code'], ['whatsapp', 'WhatsApp with country code'], ['email', 'Email'], ['instructions', 'License purchase instructions']].map(([field, label]) => <label key={field}>{label}<input required={field === 'companyName'} type={field === 'email' ? 'email' : 'text'} value={form[field] || ''} maxLength={254} onChange={(event) => setForm({ ...form, [field]: event.target.value })} /></label>)}<button className="primary-button">Save contact details</button>{saved && <p role="status">Contact details saved.</p>}</form></section>;
}

function Activity({ items }) {
  return <section className="activity-panel"><h2>Company activity</h2>{!items.length && <p>No activity yet.</p>}{items.map((item) => <article key={item.id}><strong>{item.event.replaceAll('_', ' ')}</strong><span>{item.business_id || 'Company settings'}</span><small>{date(item.created_at)}{item.details?.actor ? ` · ${item.details.actor}` : ''}</small></article>)}</section>;
}

function Overview({ data, customers, activity, onClients }) {
  const [today] = useState(() => Date.now());
  const live = customers.filter((item) => !item.archived);
  const active = live.filter((item) => item.license?.status === 'ACTIVE');
  const permanent = active.filter((item) => item.license.license_type === 'PERMANENT').length;
  const devices = live.reduce((total, item) => total + item.devices.filter((device) => !device.revoked_at).length, 0);
  const renewals = active.filter((item) => item.license.license_type !== 'PERMANENT' && Date.parse(item.license.expires_at) <= today + 30 * 86400000).sort((a, b) => Date.parse(a.license.expires_at) - Date.parse(b.license.expires_at));

  const isGarage = (c) => {
    const type = String(c.business_type || '').toLowerCase();
    const name = String(c.business_name || '').toLowerCase();
    const id = String(c.business_id || '').toLowerCase();
    return id.startsWith('biz_gar') || type.includes('garage') || type.includes('workshop') || type.includes('auto') || name.includes('garage') || name.includes('auto') || name.includes('workshop');
  };

  const isRetail = (c) => {
    if (isGarage(c)) return false;
    if (c.product === 'retail-pos' || c.license?.product === 'retail-pos') return true;
    if (c.product === 'medkit-pos' || c.license?.product === 'medkit-pos') return false;
    const type = String(c.business_type || '').toLowerCase();
    const name = String(c.business_name || '').toLowerCase();
    const id = String(c.business_id || '').toLowerCase();
    return id.startsWith('biz_retail') || type.includes('retail') || type.includes('mart') || type.includes('supermarket') || type.includes('grocery') || type.includes('pos') || name.includes('mart') || name.includes('retail') || (!type.includes('pharmacy') && (type.includes('store') || type.includes('shop')));
  };

  const garageCount = live.filter(isGarage).length;
  const retailCount = live.filter(isRetail).length;
  const pharmacyCount = live.filter((c) => !isGarage(c) && !isRetail(c)).length;

  return <><div className="page-heading"><div><h2>Client overview</h2><p>Unified overview of your retail marts ({retailCount}), pharmacies ({pharmacyCount}) and auto workshops ({garageCount}).</p></div><button className="primary-button" onClick={onClients}><KeyRound size={16} />Manage licenses</button></div>
    <section className="stats-grid" aria-label="Client statistics">{stats.map(([label, field, Icon]) => <article className={`stat-card stat-${field}`} key={field}><div><p>{label}</p><Icon size={18} /></div><strong>{data?.stats?.[field] ?? '—'}</strong><small>{field === 'customers' ? `Registered (${retailCount} Retail, ${pharmacyCount} POS, ${garageCount} Garages)` : field === 'pending' ? 'License key needed' : field === 'paid' ? 'Current company licenses' : field === 'expired' ? 'Renewal required' : 'Access paused by company'}</small></article>)}</section>
    <div className="overview-grid"><section className="overview-panel"><div className="section-heading"><div><h3>License portfolio</h3><p>Active client access</p></div><ShieldCheck size={20} /></div><div className="portfolio-total"><strong>{active.length}</strong><span>active licenses</span></div><div className="portfolio-bar" aria-hidden="true"><span style={{ width: active.length ? `${permanent / active.length * 100}%` : '0%' }} /></div><div className="portfolio-legend"><span><i />Permanent<strong>{permanent}</strong></span><span><i />With expiry<strong>{active.length - permanent}</strong></span></div><div className="device-total"><Monitor size={19} /><span>Activated computers</span><strong>{devices}</strong></div><p className="panel-note">Permanent licenses remain under company suspension controls.</p></section>
      <section className="overview-panel"><div className="section-heading"><div><h3>Upcoming renewals</h3><p>Expiring in the next 30 days</p></div><span className="count-badge">{renewals.length}</span></div>{renewals.length ? renewals.slice(0, 5).map((item) => <div className="renewal-row" key={item.business_id}><div><strong>{item.business_name}</strong><small>{item.city}</small></div><span>{new Date(item.license.expires_at).toLocaleDateString()}</span></div>) : <div className="empty-state"><CheckCircle2 size={26} /><strong>No renewals due</strong><p>There are no active dated licenses expiring in the next 30 days.</p></div>}<button className="text-button" onClick={onClients}>View all licenses<ArrowUpRight size={15} /></button></section></div>
    <div className="overview-grid lower-grid"><section className="overview-panel registrations-panel"><div className="section-heading"><div><h3>Recent registrations</h3><p>Your latest client marts, pharmacies and auto workshops</p></div><button className="text-button" onClick={onClients}>View clients<ArrowUpRight size={15} /></button></div>{live.length ? <div className="table-wrap"><table><thead><tr><th>Client / System</th><th>Location</th><th>License</th></tr></thead><tbody>{live.slice().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 5).map((item) => <tr key={item.business_id}><td><div><strong>{item.business_name}</strong><small style={{ color: isRetail(item) ? '#6d4aff' : isGarage(item) ? '#f95932' : '#10b981', fontWeight: 600 }}>{isRetail(item) ? '🛒 Retail POS' : isGarage(item) ? '🚗 Auto Workshop' : '🏥 Pharmacy'} · {item.owner_name}</small></div></td><td>{item.city}</td><td><span className={`license-status ${item.license?.status === 'ACTIVE' ? '' : 'expired'}`}>{item.license?.status || 'PENDING'}</span></td></tr>)}</tbody></table></div> : <div className="empty-state"><Building2 size={26} /><strong>Waiting for your first client</strong><p>Registrations appear here after client setup.</p></div>}</section><Activity items={activity.slice(0, 5)} /></div>
  </>;
}

function Dashboard({ user, onLogout }) {
  const [page, setPage] = useState('Dashboard');
  const [data, setData] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [activity, setActivity] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const reload = useCallback(async () => {
    setRefreshing(true);
    try {
      const [dashboard, clients, events] = await Promise.all([api('/dashboard'), api('/customers'), api('/activity')]);
      setData(dashboard); setCustomers(clients); setActivity(events); setError('');
    } catch (failure) { setError(failure.message); } finally { setRefreshing(false); }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  const action = async (fn) => { setBusy(true); setError(''); try { return await fn(); } catch (failure) { setError(failure.message); return null; } finally { setBusy(false); } };
  const onClients = () => { reload(); setPage('Licenses'); };
  return <div className="app-shell"><aside className="sidebar"><div className="sidebar-brand"><div className="brand-mark small">V</div><span>VERTEXIA<small>Company workspace</small></span></div><p className="nav-caption">MANAGEMENT</p><nav aria-label="Admin navigation">{navigation.map(([item, Icon]) => <button key={item} className={`nav-item ${page === item ? 'active' : ''}`} aria-current={page === item ? 'page' : undefined} onClick={() => { setPage(item); setError(''); }}><Icon size={18} />{item}</button>)}</nav><div className="sidebar-footer"><div><ShieldCheck size={18} /><span>MedKit & Garage CRM<small>Unified licensing</small></span></div><p>Vertexia Agency</p></div></aside><main className="workspace"><header className="topbar"><div className="breadcrumb">Company workspace<span>/</span><strong>{page}</strong></div><div className="account"><div className="account-avatar">{user.username.slice(0, 1).toUpperCase()}</div><span>{user.username}<small>Company administrator</small></span><button className="icon-button" title="Log out" aria-label="Log out" onClick={onLogout}><LogOut size={17} /></button></div></header><div className="content">{page !== 'Dashboard' && <div className="page-heading"><div><p className="eyebrow">Company administration</p><h1>{page}</h1></div></div>}<div className="workspace-status"><span><i className={data ? 'status-dot' : 'status-dot unavailable'} />{data ? 'Company service connected' : 'Connecting to company service'}</span><button className="text-button" onClick={reload} disabled={refreshing}><RefreshCw size={14} className={refreshing ? 'spinning' : ''} />{refreshing ? 'Refreshing...' : 'Refresh data'}</button></div>{error && <p className="action-error" role="alert">{error}</p>}{page === 'Security' ? <AccountSecurity onChanged={onLogout} /> : page === 'Settings' ? <ContactSettings action={action} /> : page === 'Activity' ? <Activity items={activity} /> : page === 'Customers' || page === 'Licenses' ? <LicenseClients customers={customers} reload={reload} action={action} busy={busy} actionError={error} /> : <Overview data={data} customers={customers} activity={activity} onClients={onClients} />}</div><footer className="workspace-footer"><span>MedKit POS & Garage CRM · Company Administration</span><span>Powered by Vertexia Agency</span></footer></main></div>;
}

export default function App() {
  const [user, setUser] = useState(undefined);
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('reset') || new URLSearchParams(window.location.search).get('oobCode'));
  useEffect(() => {
    if (resetToken) window.history.replaceState(null, '', window.location.pathname);
    api('/auth/session').then((data) => setUser(data.user)).catch(() => setUser(null));
  }, [resetToken]);
  useEffect(() => { const expired = () => setUser(null); window.addEventListener('company-session-expired', expired);
    return () => window.removeEventListener('company-session-expired', expired); }, []);
  const logout = async () => { await api('/auth/logout', { method: 'POST', body: JSON.stringify({}) }).catch(() => {}); setUser(null); };
  if (resetToken) return <ResetPassword token={resetToken} onDone={() => { setResetToken(null); setUser(null); }} />;
  if (user === undefined) return <div className="loading">Loading company workspace...</div>;
  return user ? <Dashboard user={user} onLogout={logout} /> : <Login onLogin={setUser} />;
}
