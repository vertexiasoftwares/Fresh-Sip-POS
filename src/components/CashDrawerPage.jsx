import React, { useCallback, useEffect, useState } from 'react'
import {
  Wallet,
  Unlock,
  Lock,
  ArrowUpCircle,
  ArrowDownCircle,
  Download,
  Printer,
  History,
  Plus,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'
import { exportToExcel, exportToPdf } from '../utils/exportUtils'

export default function CashDrawerPage({ onNotify }) {
  const { user, business } = useAuth()
  const [currentShift, setCurrentShift] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)

  const [openingCash, setOpeningCash] = useState('0')
  const [actualCash, setActualCash] = useState('')
  const [closeNotes, setCloseNotes] = useState('')
  const [moveForm, setMoveForm] = useState({ type: 'CASH_IN', amount: '', reason: '' })
  const [busy, setBusy] = useState(false)

  const loadShifts = useCallback(async () => {
    setLoading(true)
    try {
      const [currRes, listRes] = await Promise.all([
        apiFetch('/api/shifts/current'),
        apiFetch('/api/shifts?limit=30'),
      ])
      setCurrentShift(currRes.shift || null)
      setHistory(listRes.shifts || [])
      if (currRes.shift) {
        setActualCash(String(currRes.shift.expectedCash ?? 0))
      }
    } catch (err) {
      onNotify?.(err.message || 'Failed to load cash shifts.')
    } finally {
      setLoading(false)
    }
  }, [onNotify])

  useEffect(() => {
    loadShifts()
  }, [loadShifts, user?.activeBranchId])

  const handleOpenShift = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch('/api/shifts/open', {
        method: 'POST',
        body: { openingCash: Number(openingCash) || 0 },
      })
      onNotify?.('Cash shift opened.')
      await loadShifts()
    } catch (err) {
      onNotify?.(err.message || 'Failed to open shift.')
    } finally {
      setBusy(false)
    }
  }

  const handleCashMovement = async (e) => {
    e.preventDefault()
    if (!currentShift) return
    setBusy(true)
    try {
      await apiFetch(`/api/shifts/${currentShift.id}/cash-movement`, {
        method: 'POST',
        body: {
          type: moveForm.type,
          amount: Number(moveForm.amount) || 0,
          reason: moveForm.reason.trim() || 'Drawer adjustment',
        },
      })
      setMoveForm({ type: 'CASH_IN', amount: '', reason: '' })
      onNotify?.('Cash movement recorded.')
      await loadShifts()
    } catch (err) {
      onNotify?.(err.message || 'Failed to record cash movement.')
    } finally {
      setBusy(false)
    }
  }

  const handleCloseShift = async (e) => {
    e.preventDefault()
    if (!currentShift) return
    setBusy(true)
    try {
      await apiFetch(`/api/shifts/${currentShift.id}/close`, {
        method: 'POST',
        body: {
          actualCash: Number(actualCash) || 0,
          notes: closeNotes.trim() || undefined,
        },
      })
      setCloseNotes('')
      onNotify?.('Cash shift closed and reconciled.')
      await loadShifts()
    } catch (err) {
      onNotify?.(err.message || 'Failed to close shift.')
    } finally {
      setBusy(false)
    }
  }

  const getShiftExportRows = () =>
    history.map((s) => ({
      Shift: s.shiftNumber || s.id.slice(0, 8),
      Cashier: s.user?.fullName || s.cashierName || '-',
      Status: s.status,
      Opening: s.openingCash ?? 0,
      CashSales: s.cashSales ?? 0,
      CashRefunds: s.cashRefunds ?? 0,
      Expected: s.expectedCash ?? 0,
      Actual: s.actualCash ?? '-',
      Difference: s.difference ?? '-',
      OpenedAt: s.openedAt ? new Date(s.openedAt).toLocaleString() : '-',
    }))

  const handleExportExcel = () => {
    exportToExcel('fresh-sip-cash-shifts.xlsx', getShiftExportRows(), 'CashShifts')
    onNotify?.('Cash shifts exported as Excel (.xlsx).')
  }

  const handleExportPdf = () => {
    exportToPdf({
      title: `${business?.name || 'Fresh Sip'} — Cash Shifts Report`,
      subtitle: 'Cashier drawer shifts & reconciliation',
      columns: [
        { key: 'Shift', label: 'Shift' },
        { key: 'Cashier', label: 'Cashier' },
        { key: 'Status', label: 'Status' },
        { key: 'Opening', label: 'Opening' },
        { key: 'CashSales', label: 'Cash Sales' },
        { key: 'Expected', label: 'Expected' },
        { key: 'Actual', label: 'Actual' },
        { key: 'Difference', label: 'Diff' },
      ],
      rows: getShiftExportRows(),
    })
  }

  return (
    <div className="w-full flex-1 space-y-5 px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Wallet className="h-8 w-8 text-[#1b7a2f]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-gray-900">
              Cash Drawer &amp; Shifts
            </h1>
            <p className="text-[12px] font-medium text-gray-500">
              Manage cashier shifts, cash in/out entries &amp; closing reconciliation
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0f5621] shadow-xs hover:bg-[#edf7ef]"
          >
            <Download className="h-4 w-4" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1b7a2f] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#166a27]"
          >
            <Printer className="h-4 w-4" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="dashboard-card p-8 text-center text-sm text-gray-500">
          Loading cash drawer status...
        </div>
      ) : !currentShift ? (
        <div className="dashboard-card p-6">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700 border border-amber-200">
                <Lock className="h-3.5 w-3.5" />
                No Active Shift
              </span>
              <h2 className="mt-2 text-lg font-bold text-gray-900">Open a Cashier Shift</h2>
              <p className="text-xs text-gray-500">
                Enter your starting drawer cash balance to begin processing POS sales.
              </p>
            </div>
            <form onSubmit={handleOpenShift} className="flex flex-wrap items-end gap-3">
              <label className="block text-xs font-semibold text-gray-700">
                Opening Cash (PKR)
                <input
                  type="number"
                  min="0"
                  required
                  value={openingCash}
                  onChange={(e) => setOpeningCash(e.target.value)}
                  className="mt-1 block w-44 rounded-lg border border-gray-300 px-3 py-2 text-sm tabular-nums outline-none focus:border-[#1b7a2f]"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1b7a2f] px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-[#166a27] disabled:opacity-60"
              >
                <Unlock className="h-4 w-4" />
                <span>Open Shift</span>
              </button>
            </form>
          </div>
        </div>
      ) : (
        <>
          {/* Active Shift KPI Cards matching Pharmacy POS */}
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            {[
              { label: 'Opening Cash', val: currentShift.openingCash ?? 0 },
              { label: 'Cash Sales', val: currentShift.cashSales ?? 0 },
              { label: 'Cash Refunds', val: currentShift.cashRefunds ?? 0 },
              { label: 'Cash In / Out Net', val: (currentShift.cashIn ?? 0) - (currentShift.cashOut ?? 0) },
              { label: 'Expected Drawer', val: currentShift.expectedCash ?? 0, highlight: true },
            ].map((card) => (
              <div
                key={card.label}
                className={`relative overflow-hidden rounded-xl border p-4 shadow-sm ${
                  card.highlight
                    ? 'border-[#b5e1bf] bg-[#edf7ef]'
                    : 'border-gray-100 bg-white'
                }`}
              >
                <p className="text-[11px] font-semibold tracking-wide text-gray-500 uppercase">
                  {card.label}
                </p>
                <p className="mt-1.5 text-xl font-bold text-gray-900 tabular-nums">
                  {formatPKR(card.val)}
                </p>
              </div>
            ))}
          </section>

          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Cash In / Cash Out */}
            <form onSubmit={handleCashMovement} className="dashboard-card space-y-3 p-5">
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#1b7a2f]" />
                <h3 className="text-sm font-bold text-gray-900">Record Cash In / Out</h3>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setMoveForm((f) => ({ ...f, type: 'CASH_IN' }))}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-bold ${
                    moveForm.type === 'CASH_IN'
                      ? 'border-[#1b7a2f] bg-[#edf7ef] text-[#0f5621]'
                      : 'border-gray-200 bg-white text-gray-600'
                  }`}
                >
                  <ArrowUpCircle className="h-4 w-4" />
                  Cash In
                </button>
                <button
                  type="button"
                  onClick={() => setMoveForm((f) => ({ ...f, type: 'CASH_OUT' }))}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-bold ${
                    moveForm.type === 'CASH_OUT'
                      ? 'border-red-500 bg-red-50 text-red-700'
                      : 'border-gray-200 bg-white text-gray-600'
                  }`}
                >
                  <ArrowDownCircle className="h-4 w-4" />
                  Cash Out
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="number"
                  min="1"
                  required
                  placeholder="Amount (PKR)"
                  value={moveForm.amount}
                  onChange={(e) => setMoveForm((f) => ({ ...f, amount: e.target.value }))}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-xs tabular-nums"
                />
                <input
                  type="text"
                  required
                  placeholder="Reason / Note"
                  value={moveForm.reason}
                  onChange={(e) => setMoveForm((f) => ({ ...f, reason: e.target.value }))}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#1b7a2f] px-4 py-2 text-xs font-bold text-white hover:bg-[#166a27]"
              >
                Save Movement
              </button>
            </form>

            {/* Close Shift */}
            <form onSubmit={handleCloseShift} className="dashboard-card space-y-3 p-5">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#1b7a2f]" />
                <h3 className="text-sm font-bold text-gray-900">Close &amp; Reconcile Shift</h3>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-gray-700">
                  Actual Closing Cash (PKR)
                  <input
                    type="number"
                    min="0"
                    required
                    value={actualCash}
                    onChange={(e) => setActualCash(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-xs tabular-nums"
                  />
                </label>
                <label className="block text-xs font-semibold text-gray-700">
                  Closing Notes
                  <input
                    type="text"
                    placeholder="Optional notes"
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-xs"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
              >
                Close Shift
              </button>
            </form>
          </section>
        </>
      )}

      {/* Shift History Table */}
      <div className="dashboard-card p-5">
        <div className="mb-3 flex items-center gap-2">
          <History className="h-4 w-4 text-[#1b7a2f]" />
          <h3 className="text-sm font-bold text-gray-900">Shift History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-gray-100 text-[11px] font-bold text-gray-500 uppercase">
                <th className="py-2.5 pr-3">Shift</th>
                <th className="py-2.5 pr-3">Cashier</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Opening</th>
                <th className="py-2.5 pr-3">Cash Sales</th>
                <th className="py-2.5 pr-3">Expected</th>
                <th className="py-2.5 pr-3">Actual</th>
                <th className="py-2.5">Difference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {history.map((s) => (
                <tr key={s.id} className="hover:bg-gray-50">
                  <td className="py-2.5 pr-3 font-semibold text-gray-900">
                    {s.shiftNumber || s.id.slice(0, 8)}
                  </td>
                  <td className="py-2.5 pr-3 text-gray-700">{s.user?.fullName || '-'}</td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                        s.status === 'OPEN'
                          ? 'bg-[#edf7ef] text-[#1b7a2f]'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3">{formatPKR(s.openingCash ?? 0)}</td>
                  <td className="py-2.5 pr-3">{formatPKR(s.cashSales ?? 0)}</td>
                  <td className="py-2.5 pr-3 font-semibold">{formatPKR(s.expectedCash ?? 0)}</td>
                  <td className="py-2.5 pr-3">
                    {s.actualCash !== null && s.actualCash !== undefined ? formatPKR(s.actualCash) : '-'}
                  </td>
                  <td className="py-2.5 font-semibold">
                    {s.difference !== null && s.difference !== undefined ? formatPKR(s.difference) : '-'}
                  </td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-gray-400">
                    No shifts recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
