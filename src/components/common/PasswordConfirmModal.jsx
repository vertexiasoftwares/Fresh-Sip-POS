import React, { useState } from 'react'
import { AlertCircle, Eye, EyeOff, Lock } from 'lucide-react'

export default function PasswordConfirmModal({ isOpen, onClose, onConfirm, title, message }) {
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleClose = () => {
    if (loading) return
    setPassword('')
    setShowPassword(false)
    setError('')
    onClose?.()
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await onConfirm(password)
      setPassword('')
      setShowPassword(false)
      onClose?.()
    } catch (err) {
      setError(err?.message || 'Incorrect password. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#e6ede8] bg-white shadow-2xl"
      >
        <div className="p-6">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#e3f4e6]">
              <Lock className="h-6 w-6 text-[#0f5a23]" />
            </div>
            <div>
              <h3 className="text-[16px] font-bold text-[#111827]">
                {title || 'Confirm Action'}
              </h3>
              <p className="text-[12.5px] text-[#6b7280]">
                {message || 'Enter your password to continue'}
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-[12px] font-semibold text-[#374151]">
                Account Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe6e1] px-4 py-2.5 pr-11 text-[13px] outline-none transition focus:border-[#1b7a2f] focus:ring-2 focus:ring-[#1b7a2f]/15"
                  placeholder="Enter your password"
                  autoFocus
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute top-1/2 right-3.5 -translate-y-1/2 text-[#9ca3af] hover:text-[#4b5563]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <p className="text-[12px] font-medium text-red-800">{error}</p>
              </div>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleClose}
                disabled={loading}
                className="flex-1 rounded-xl border border-[#dfe6e1] px-4 py-2.5 text-[12.5px] font-semibold text-[#374151] transition hover:bg-[#f8faf8] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || !password}
                className="flex-1 rounded-xl bg-[#0d4d1e] px-4 py-2.5 text-[12.5px] font-bold text-white shadow-sm transition hover:bg-[#14652a] disabled:opacity-50"
              >
                {loading ? 'Verifying...' : 'Confirm'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
