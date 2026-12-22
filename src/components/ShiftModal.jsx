import React, { useCallback, useEffect, useState } from 'react'
import { Wallet, X, ArrowDownCircle, ArrowUpCircle, Lock, Unlock } from 'lucide-react'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'
import { useAuth } from '../context/AuthContext'

export default function ShiftModal({ open, onClose, onShiftChanged, onNotify }) {
  const { user } = useAuth()
  const [shift, setShift] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [openingCash, setOpeningCash] = useState('0')
  const [actualClosingCash, setActualClosingCash] = useState('')
  const [closingNotes, setClosingNotes] = useState('')
  const [moveType, setMoveType] = useState('CASH_IN')
  const [moveAmount, setMoveAmount] = useState('')
  const [moveReason, setMoveReason] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const canCashOut = user?.role === 'OWNER' || user?.role === 'MANAGER'

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [curRes, histRes] = await Promise.all([
        apiFetch('/api/shifts/current'),
        apiFetch('/api/shifts'),
      ])
      setShift(curRes.shift)
      setHistory(histRes.shifts || [])
      if (curRes.shift) {
        setActualClosingCash(String(curRes.shift.expectedCash ?? 0))
      }
    } catch (err) {
      onNotify?.(err.message || 'Failed to load shift data.')
    } finally {
      setLoading(false)
    }
  }, [onNotify])

  useEffect(() => {
    if (open) loadData()
  }, [open, loadData])

  if (!open) return null

  const handleOpenShift = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res = await apiFetch('/api/shifts/open', {
        method: 'POST',
        body: { openingCash: Number(openingCash) || 0 },
      })
      onNotify?.('Cashier shift opened.')
      onShiftChanged?.(res.shift)
      await loadData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to open shift.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCashMovement = async (e) => {
    e.preventDefault()
    if (!shift) return
    setSubmitting(true)
    try {
      await apiFetch(`/api/shifts/${shift.id}/cash-movement`, {
        method: 'POST',
        body: {
          type: moveType,
          amount: Number(moveAmount),
          reason: moveReason.trim(),
        },
      })
      setMoveAmount('')
      setMoveReason('')
      onNotify?.('Cash movement recorded.')
      await loadData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to record cash movement.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCloseShift = async (e) => {
    e.preventDefault()
    if (!shift) return
    setSubmitting(true)
    try {
      const res = await apiFetch(`/api/shifts/${shift.id}/close`, {
        method: 'POST',
        body: {
          actualClosingCash: Number(actualClosingCash) || 0,
          closingNotes: closingNotes.trim() || undefined,
        },
      })
      onNotify?.(
        `Shift closed. Difference: ${formatPKR(res.shift.cashDifference ?? 0)}`
      )
      onShiftChanged?.(null)
      setClosingNotes('')
      await loadData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to close shift.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#e6ede8] bg-white p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-[#0d4d1e]" />
            <h2 className="text-[17px] font-bold text-[#111827]">Cashier Shift &amp; Drawer</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#6b7280] hover:bg-[#f3f6f4]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading ? (
          <p className="py-8 text-center text-[13px] text-[#6b7280]">Loading shift...</p>
        ) : !shift ? (
          <form onSubmit={handleOpenShift} className="mt-4 space-y-3 rounded-xl border border-[#e7ede8] bg-[#f8faf8] p-4">
            <div className="flex items-center gap-2 text-[14px] font-bold text-[#0d4d1e]">
              <Unlock className="h-4 w-4" />
              <span>Open New Shift</span>
            </div>
            <p className="text-[12px] text-[#6b7280]">
              An active shift is required before completing POS sales.
            </p>
            <label className="block text-[12px] font-semibold text-[#1f2937]">
              Opening Cash Balance (PKR)
              <input
                type="number"
                min="0"
                step="any"
                required
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-3 py-2 text-[13px]"
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#14652a]"
            >
              {submitting ? 'Opening...' : 'Open Shift'}
            </button>
          </form>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Active Shift Summary */}
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#dceadf] bg-[#f4faf5] p-3.5 text-[12px] sm:grid-cols-3">
              <div>
                <p className="text-[#6b7280]">Opening Cash</p>
                <p className="font-bold text-[#111827]">{formatPKR(shift.openingCash)}</p>
              </div>
              <div>
                <p className="text-[#6b7280]">Cash Sales</p>
                <p className="font-bold text-[#156d29]">{formatPKR(shift.cashSales)}</p>
              </div>
              <div>
                <p className="text-[#6b7280]">Cash Refunds</p>
                <p className="font-bold text-[#c62828]">-{formatPKR(shift.cashRefunds)}</p>
              </div>
              <div>
                <p className="text-[#6b7280]">Cash In</p>
                <p className="font-bold text-[#156d29]">+{formatPKR(shift.cashIn)}</p>
              </div>
              <div>
                <p className="text-[#6b7280]">Cash Out</p>
                <p className="font-bold text-[#c62828]">-{formatPKR(shift.cashOut)}</p>
              </div>
              <div>
                <p className="text-[#6b7280]">Expected Drawer</p>
                <p className="text-[14px] font-extrabold text-[#0d4d1e]">
                  {formatPKR(shift.expectedCash)}
                </p>
              </div>
            </div>

            {/* Cash In / Out */}
            <form onSubmit={handleCashMovement} className="space-y-2.5 rounded-xl border border-[#e7ede8] p-3.5">
              <p className="text-[12.5px] font-bold text-[#111827]">Drawer Cash Movement</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  value={moveType}
                  onChange={(e) => setMoveType(e.target.value)}
                  className="rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-1.5 text-[12px]"
                >
                  <option value="CASH_IN">Cash In (+)</option>
                  {canCashOut && <option value="CASH_OUT">Cash Out (-)</option>}
                </select>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  placeholder="Amount (PKR)"
                  value={moveAmount}
                  onChange={(e) => setMoveAmount(e.target.value)}
                  className="rounded-xl border border-[#dfe6e1] px-2.5 py-1.5 text-[12px]"
                />
                <input
                  type="text"
                  required
                  placeholder="Reason"
                  value={moveReason}
                  onChange={(e) => setMoveReason(e.target.value)}
                  className="rounded-xl border border-[#dfe6e1] px-2.5 py-1.5 text-[12px]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#cfe2d3] bg-[#eff8f1] px-3 py-1.5 text-[11.5px] font-semibold text-[#0f5a23]"
              >
                {moveType === 'CASH_IN' ? (
                  <ArrowDownCircle className="h-3.5 w-3.5" />
                ) : (
                  <ArrowUpCircle className="h-3.5 w-3.5" />
                )}
                <span>Record Movement</span>
              </button>
            </form>

            {/* Close Shift */}
            <form onSubmit={handleCloseShift} className="space-y-2.5 rounded-xl border border-[#f5d5d5] bg-[#fffafa] p-3.5">
              <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-[#991b1b]">
                <Lock className="h-4 w-4" />
                <span>Close Shift</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Actual Closing Cash (PKR)
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={actualClosingCash}
                    onChange={(e) => setActualClosingCash(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-1.5 text-[12.5px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Closing Notes
                  <input
                    type="text"
                    value={closingNotes}
                    onChange={(e) => setClosingNotes(e.target.value)}
                    placeholder="Optional variance note"
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-1.5 text-[12.5px]"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-[#b91c1c] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#991b1b]"
              >
                {submitting ? 'Closing...' : 'Close Shift'}
              </button>
            </form>
          </div>
        )}

        {/* Recent Shift History */}
        {history.length > 0 && (
          <div className="mt-4 border-t border-[#edf2ee] pt-3">
            <p className="text-[12px] font-bold text-[#111827]">Recent Shifts</p>
            <div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto text-[11px]">
              {history.slice(0, 6).map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between rounded-lg bg-[#f8faf8] px-2.5 py-1.5"
                >
                  <span>
                    {new Date(h.openedAt).toLocaleDateString()} • {h.cashier?.fullName || 'Staff'} (
                    {h.status})
                  </span>
                  <span className="font-semibold">
                    Open: {formatPKR(h.openingCash)}
                    {h.actualClosingCash !== null ? ` • Close: ${formatPKR(h.actualClosingCash)}` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
