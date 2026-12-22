import React, { useState } from 'react'
import { Lock, User, LogIn, AlertCircle, Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import AuthHeroPanel from './auth/AuthHeroPanel'

export default function LoginPage({ onOpenActivation, onOpenRegister }) {
  const { login, setupBusinessPreview, license, licenseEnforced, refreshAuth } = useAuth()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const shopName = setupBusinessPreview?.name || 'Vertexia POS'
  const tagline = setupBusinessPreview?.tagline || 'Beverage & Dessert Point of Sale'
  const logoUrl = setupBusinessPreview?.logoUrl || '/pos-logo-new.png'

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await login({ identifier, password })
    } catch (err) {
      setError(err.message || 'Invalid username or password.')
      if (err.status === 423 || err.code === 'LICENSE_REQUIRED') {
        await refreshAuth()
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="grid h-full min-h-0 w-full grid-cols-1 overflow-hidden bg-white font-sans text-slate-900 lg:grid-cols-2">
      <AuthHeroPanel
        shopName={shopName}
        logoUrl={logoUrl}
        subtitle="Beverage & Dessert POS"
        badges={['Custom Recipes', 'POS Billing', 'Smart Inventory', 'Offline Ready']}
        description="Configurable beverage & dessert point of sale, batch production, smart recipes, suppliers & daily cash management."
        contact={license?.contact || {}}
        footerPrompt={licenseEnforced ? 'Need to manage or activate your license?' : undefined}
        footerActionLabel={licenseEnforced ? 'Open License Activation' : undefined}
        onFooterAction={licenseEnforced ? onOpenActivation : undefined}
      />

      <div className="flex h-full min-h-0 w-full flex-col items-center justify-center overflow-y-auto bg-white p-6 sm:p-10 lg:p-14">
        <div className="mx-auto my-auto w-full max-w-[400px] py-6">
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-2.5 flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-[#d9f0de] bg-white p-1.5 shadow-xs">
              <img src={logoUrl} alt={shopName} className="h-full w-full object-contain" />
            </div>
            <h1 className="text-2xl font-bold tracking-wide text-[#1b7a2f] uppercase">
              {shopName}
            </h1>
            <p className="mt-1 text-xs font-medium tracking-wide text-slate-400">
              {tagline}
            </p>
          </div>

          {error && (
            <div className="mb-5 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block text-xs font-semibold text-slate-700">
              Username or Email
              <div className="relative mt-1.5">
                <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  autoFocus
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. owner or admin@shop.pk"
                  className="w-full rounded-lg border border-slate-300 py-2.5 pr-3.5 pl-10 text-sm outline-none transition focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                />
              </div>
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Password
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-300 py-2.5 pr-10 pl-10 text-sm outline-none transition focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#1b7a2f] py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#166a27] disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-4 border-t border-slate-100 pt-4 text-center">
            {onOpenRegister && (
              <button
                type="button"
                onClick={onOpenRegister}
                className="text-xs font-semibold text-slate-600 hover:text-[#1b7a2f] hover:underline"
              >
                Register Shop
              </button>
            )}
            {licenseEnforced && onOpenActivation && (
              <button
                type="button"
                onClick={onOpenActivation}
                className="text-xs font-semibold text-[#1b7a2f] hover:underline"
              >
                License &amp; Activation Status →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
