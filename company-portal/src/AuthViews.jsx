import { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck } from 'lucide-react';
import { api } from './api';

function AuthShell({ children }) {
  return <main className="login-shell"><aside className="login-intro"><div className="sidebar-brand"><div className="brand-mark">V</div><span>VERTEXIA<small>Company workspace</small></span></div><div><p className="eyebrow">MedKit POS administration</p><h1>One place to manage<br />every client license.</h1><p>Register pharmacies, issue activation keys and manage access across your client computers.</p><div className="login-assurance"><ShieldCheck size={20} /><span>Company access only</span></div></div><small>Vertexia Agency · MedKit POS</small></aside><section className="login-panel">{children}</section></main>;
}

export function Login({ onLogin }) {
  const [form, setForm] = useState({ username: '', password: '' });
  const [forgot, setForgot] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [mode, setMode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/auth/recovery-options').then((data) => setMode(data.mode)).catch(() => {}); }, []);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (forgot) setMessage((await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ identifier }) })).message);
      else onLogin((await api('/auth/login', { method: 'POST', body: JSON.stringify(form) })).user);
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };
  return <AuthShell><div className="auth-icon"><KeyRound size={24} /></div><p className="eyebrow">Company administration</p><h2>{forgot ? 'Recover your account' : 'Welcome back'}</h2><p className="muted">{forgot ? 'Enter the company username or recovery email to request a password reset link.' : 'Sign in to your Vertexia company workspace.'}</p><form onSubmit={submit}>
    {forgot ? <label>Username or recovery email<input required autoComplete="username" value={identifier} maxLength={254} onChange={(event) => setIdentifier(event.target.value)} /></label> : <><label>Username<input required autoComplete="username" value={form.username} maxLength={254} onChange={(event) => setForm({ ...form, username: event.target.value })} /></label><label>Password<input required type="password" autoComplete="current-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label></>}
    {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="success-note" role="status">{message}</p>}
    {forgot && mode === 'local' && <div className="info-note"><strong>Local demo recovery</strong><p>The recovery message is saved on the company PC at <code>company/secrets/recovery/latest-password-reset.txt</code>. Open its link to choose a new password.</p></div>}
    <button className="primary-button" disabled={busy}>{busy ? 'Please wait...' : forgot ? 'Send reset link' : 'Sign in'}</button>
  </form><button className="text-button auth-back" disabled={busy} onClick={() => { setForgot(!forgot); setError(''); setMessage(''); }}>{forgot ? <><ArrowLeft size={15} />Back to sign in</> : 'Forgot password?'}</button><p className="auth-footnote">Access is restricted to your company administration account.</p></AuthShell>;
}

export function ResetPassword({ token, onDone }) {
  const [form, setForm] = useState({ newPassword: '', confirmPassword: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { setMessage((await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ ...form, token }) })).message); setForm({ newPassword: '', confirmPassword: '' }); }
    catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };
  return <AuthShell><div className="auth-icon"><ShieldCheck size={24} /></div><p className="eyebrow">Account recovery</p><h2>Set a new password</h2><p className="muted">Choose at least 12 characters. Recovery links work once.</p>{message ? <><p className="success-note" role="status">{message}</p><button className="primary-button" onClick={onDone}>Continue to sign in</button></> : <form onSubmit={submit}><PasswordFields form={form} setForm={setForm} />{error && <p className="form-error" role="alert">{error}</p>}<button className="primary-button" disabled={busy}>{busy ? 'Resetting...' : 'Reset password'}</button></form>}<button className="text-button auth-back" onClick={onDone}><ArrowLeft size={15} />Back to sign in</button></AuthShell>;
}

function PasswordFields({ form, setForm }) {
  return <><label>New password<input type="password" required minLength={12} autoComplete="new-password" value={form.newPassword} onChange={(event) => setForm({ ...form, newPassword: event.target.value })} /></label><label>Confirm new password<input type="password" required minLength={12} autoComplete="new-password" value={form.confirmPassword} onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })} /></label></>;
}

export function AccountSecurity({ onChanged }) {
  const [account, setAccount] = useState(null);
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => { api('/auth/account').then(setAccount).catch((failure) => setError(failure.message)); }, []);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { setMessage((await api('/auth/change-password', { method: 'POST', body: JSON.stringify(form) })).message); setForm({ currentPassword: '', newPassword: '', confirmPassword: '' }); }
    catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };
  return <section className="settings-panel"><div className="section-heading"><div><h2>Password & recovery</h2><p>Manage access to your company workspace.</p></div><ShieldCheck size={22} /></div><div className="account-summary"><span>Company account<strong>{account?.username || 'Loading...'}</strong></span><span>Recovery email<strong>{account?.recoveryEmail || 'Not configured'}</strong></span></div>{account?.deliveryMode === 'local' && <p className="info-note">Local demo: recovery links are saved in <code>company/secrets/recovery/latest-password-reset.txt</code> on the company PC. Configure SMTP on hosting to deliver recovery emails.</p>}{message ? <><p className="success-note" role="status">{message}</p><button className="primary-button" onClick={onChanged}>Sign in with new password</button></> : <form onSubmit={submit}><label>Current password<input required type="password" autoComplete="current-password" value={form.currentPassword} onChange={(event) => setForm({ ...form, currentPassword: event.target.value })} /></label><PasswordFields form={form} setForm={setForm} /><p className="muted">Use at least 12 characters. Changing or resetting your password signs out all earlier admin sessions.</p><button className="primary-button" disabled={busy || !account}>{busy ? 'Updating password...' : 'Change password'}</button></form>}{error && <p className="form-error" role="alert">{error}</p>}</section>;
}
