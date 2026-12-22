import React, { useState } from 'react'
import { KeyRound, Copy, RefreshCw, Check, ShieldCheck, AlertCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import AuthHeroPanel from './auth/AuthHeroPanel'

export default function LicenseActivationPage({ onBackToLogin }) {
  const { license, licenseRegistration, setupBusinessPreview, refreshAuth } = useAuth()
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [copied, setCopied] = useState(false)

  const shopName = setupBusinessPreview?.name || licenseRegistration?.businessName || 'Vertexia POS'
  const logoUrl = setupBusinessPreview?.logoUrl || '/pos-logo-new.png'
  const contact = license?.contact || {}
  const registrationId = licenseRegistration?.businessId || 'Pending registration'

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(registrationId)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setError('Select and copy your Registration ID below.')
    }
  }

  const handleActivate = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSuccessMsg('')
    try {
      const data = await apiFetch('/api/license/activate', {
        method: 'POST',
        body: { key: key.trim() },
      })
      if (!data.license?.accessAllowed) {
        throw new Error(data.license?.message || 'Activation failed.')
      }
      setSuccessMsg('License activated successfully! Redirecting to sign in...')
      await refreshAuth()
    } catch (err) {
      setError(err.message || 'Activation failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleVerifyOnline = async () => {
    setBusy(true)
    setError('')
    setSuccessMsg('')
    try {
      const data = await apiFetch('/api/license/refresh', { method: 'POST' })
      if (!data.license?.accessAllowed) {
        setError(data.message || 'License is not active yet.')
      } else {
        setSuccessMsg('License verified! Redirecting to sign in...')
        await refreshAuth()
      }
    } catch (err) {
      setError(err.message || 'Verification failed. Check your internet connection.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid h-full min-h-0 w-full grid-cols-1 overflow-hidden bg-white font-sans text-slate-900 lg:grid-cols-2">
      <AuthHeroPanel
        shopName={shopName}
        logoUrl={logoUrl}
        subtitle="License Activation"
        badges={['Device Bound', 'Offline Grace', 'Cloud Managed', 'Vertexia Protected']}
        description="Activate your Vertexia POS installation with the license key issued from the Vertexia Company Portal."
        contact={contact}
        footerPrompt={license?.accessAllowed ? 'Your license is active.' : undefined}
        footerActionLabel={license?.accessAllowed ? 'Go to Sign In' : undefined}
        onFooterAction={license?.accessAllowed ? onBackToLogin : undefined}
      />

      <div className="flex h-full min-h-0 w-full flex-col items-center justify-center overflow-y-auto bg-white p-6 sm:p-10 lg:p-14">
        <div className="mx-auto my-auto w-full max-w-[430px] py-4">
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-2.5 flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-[#d9f0de] bg-white p-1.5 shadow-xs">
              <img src={logoUrl} alt={shopName} className="h-full w-full object-contain" />
            </div>
            <h1 className="text-2xl font-bold tracking-wide text-[#1b7a2f] uppercase">
              {shopName}
            </h1>
            <p className="mt-1 text-xs font-medium tracking-wide text-slate-500">
              Activate your POS license to continue
            </p>
          </div>

          <div className="mb-4 rounded-xl border border-[#d9f0de] bg-[#edf7ef]/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wide text-[#0f5621] uppercase">
                Business Registration ID
              </span>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-[#1b7a2f] border border-[#b5e1bf]">
                {license?.status || 'ACTIVATION_REQUIRED'}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 truncate rounded-lg border border-[#b5e1bf] bg-white px-3 py-2 font-mono text-xs font-semibold text-[#0a421a]">
                {registrationId}
              </code>
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#b5e1bf] bg-white px-3 py-2 text-xs font-semibold text-[#1b7a2f] hover:bg-[#d9f0de]/50"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[#0f5621]/85">
              {license?.message ||
                'Share this Registration ID with Vertexia to generate your activation key.'}
            </p>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-[#b5e1bf] bg-[#edf7ef] p-3 text-xs font-medium text-[#0f5621]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1b7a2f]" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleActivate} className="space-y-4">
            <label className="block text-xs font-semibold text-slate-700">
              Activation Key
              <div className="relative mt-1.5">
                <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="Paste your Vertexia activation key"
                  className="w-full rounded-lg border border-slate-300 py-2.5 pr-3.5 pl-10 font-mono text-sm outline-none transition focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={busy || !key.trim()}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#1b7a2f] py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#166a27] disabled:opacity-60"
            >
              <ShieldCheck size={16} />
              {busy ? 'Activating...' : 'Activate License'}
            </button>
          </form>

          <button
            type="button"
            disabled={busy}
            onClick={handleVerifyOnline}
            className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw size={14} className={busy ? 'animate-spin' : ''} />
            Verify Online Status
          </button>

          {license?.accessAllowed && onBackToLogin && (
            <button
              type="button"
              onClick={onBackToLogin}
              className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#edf7ef] py-2.5 text-xs font-bold text-[#0f5621] transition hover:bg-[#d9f0de]"
            >
              Back to Sign In →
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
