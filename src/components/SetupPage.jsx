import React, { useState } from 'react'
import {
  Store,
  User,
  Phone,
  Mail,
  MapPin,
  Lock,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  ArrowRight,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import AuthHeroPanel from './auth/AuthHeroPanel'

const AVAILABLE_MODULES = [
  { key: 'SODA', label: 'Soda' },
  { key: 'ICE_CREAM', label: 'Ice Cream' },
  { key: 'MILKSHAKES', label: 'Milkshakes' },
  { key: 'JUICES', label: 'Juices' },
  { key: 'DESSERTS', label: 'Desserts' },
  { key: 'OTHER_PRODUCTS', label: 'Other Products' },
]

export default function SetupPage({ onBackToLogin }) {
  const { completeSetup } = useAuth()
  const [form, setForm] = useState({
    businessName: 'Fresh Sip',
    tagline: 'Soda & Ice Cream Shop',
    contactNumber: '',
    address: 'Main Branch, Karachi',
    currency: 'PKR',
    timezone: 'Asia/Karachi',
    branchName: 'Main Branch',
    branchCode: 'MAIN',
    ownerName: '',
    ownerUsername: '',
    ownerEmail: '',
    ownerPhone: '',
    ownerPassword: '',
    confirmPassword: '',
  })
  const [enabledModules, setEnabledModules] = useState([
    'SODA',
    'ICE_CREAM',
    'MILKSHAKES',
    'JUICES',
  ])
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const toggleModule = (key) => {
    setEnabledModules((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (enabledModules.length === 0) {
      setError('Select at least one product module to enable.')
      return
    }
    if (form.ownerPassword !== form.confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      await completeSetup({
        businessName: form.businessName,
        tagline: form.tagline,
        contactNumber: form.contactNumber || undefined,
        address: form.address || undefined,
        currency: form.currency,
        timezone: form.timezone,
        branchName: form.branchName,
        branchCode: form.branchCode,
        branchLocation: form.address || undefined,
        enabledModules,
        ownerName: form.ownerName,
        ownerUsername: form.ownerUsername,
        ownerEmail: form.ownerEmail || '',
        ownerPhone: form.ownerPhone || undefined,
        ownerPassword: form.ownerPassword,
      })
    } catch (err) {
      setError(err.message || 'Initial setup failed.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="grid h-full min-h-0 w-full grid-cols-1 overflow-hidden bg-white font-sans text-slate-900 lg:grid-cols-2">
      <AuthHeroPanel
        shopName={form.businessName || 'Fresh Sip'}
        subtitle="First-Time Shop Registration"
        badges={['Custom Modules', 'Smart Recipes', 'Offline Ready', 'Cloud Licensed']}
        description="Register your beverage & dessert shop, enable your product modules, and create your owner account."
        footerPrompt={onBackToLogin ? 'Already have a registered shop?' : undefined}
        footerActionLabel={onBackToLogin ? 'Sign In' : undefined}
        onFooterAction={onBackToLogin}
      />

      <div className="flex h-full min-h-0 w-full flex-col items-center overflow-y-auto bg-white p-6 sm:p-10 lg:px-14 lg:py-8">
        <div className="mx-auto my-auto w-full max-w-[460px] py-2">
          <div className="mb-5 flex flex-col items-center text-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-[#d9f0de] bg-white p-1.5 shadow-xs">
              <img src="/pos-logo-new.png" alt="Fresh Sip POS" className="h-full w-full object-contain" />
            </div>
            <h1 className="text-xl font-bold tracking-wide text-[#1b7a2f] uppercase">
              Register Your Shop
            </h1>
            <p className="mt-0.5 text-xs font-medium text-slate-400">
              Complete business setup, branch &amp; owner account
            </p>
          </div>

          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Shop Name
                <div className="relative mt-1">
                  <Store className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={form.businessName}
                    onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                  />
                </div>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Tagline
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Shop Phone *
                <div className="relative mt-1">
                  <Phone className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={form.contactNumber}
                    onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
                    placeholder="0300-1234567"
                    className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                  />
                </div>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                City / Address *
                <div className="relative mt-1">
                  <MapPin className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                  />
                </div>
              </label>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700">
                Enabled Product Modules
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {AVAILABLE_MODULES.map((mod) => {
                  const active = enabledModules.includes(mod.key)
                  return (
                    <button
                      key={mod.key}
                      type="button"
                      onClick={() => toggleModule(mod.key)}
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                        active
                          ? 'border-[#1b7a2f] bg-[#edf7ef] text-[#0f5621]'
                          : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                      }`}
                    >
                      <span>{mod.label}</span>
                      {active && <Check className="h-3.5 w-3.5 text-[#1b7a2f]" />}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Owner Full Name
                <div className="relative mt-1">
                  <User className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={form.ownerName}
                    onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                    placeholder="e.g. Ali Raza"
                    className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                  />
                </div>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Owner Username
                <input
                  type="text"
                  required
                  value={form.ownerUsername}
                  onChange={(e) => setForm({ ...form, ownerUsername: e.target.value })}
                  placeholder="e.g. owner"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                Owner Email (optional)
                <div className="relative mt-1">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    value={form.ownerEmail}
                    onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
                    placeholder="owner@shop.pk"
                    className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs outline-none focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                  />
                </div>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Password
                <div className="relative mt-1">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={form.ownerPassword}
                    onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })}
                    placeholder="Min 8 characters"
                    className="w-full rounded-lg border border-slate-300 py-2 pr-8 pl-9 text-xs outline-none focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Confirm Password
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={form.confirmPassword}
                  onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                  placeholder="Re-enter password"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#d9f0de]"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#1b7a2f] py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#166a27] disabled:opacity-60"
            >
              <span>{submitting ? 'Registering Shop...' : 'Register & Continue'}</span>
              <ArrowRight size={16} />
            </button>
          </form>

          {onBackToLogin && (
            <div className="mt-4 border-t border-slate-100 pt-3 text-center">
              <button
                type="button"
                onClick={onBackToLogin}
                className="text-xs font-semibold text-[#1b7a2f] hover:underline"
              >
                Already registered? Back to Sign In →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
