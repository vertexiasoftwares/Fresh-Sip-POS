import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ClipboardList,
  CheckCircle2,
  Hourglass,
  XCircle,
  Printer,
  RotateCcw,
  Eye,
  X,
  ArrowLeft,
  ArrowRight,
  Search,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'
import DateRangeFilter, { getDateBounds } from './common/DateRangeFilter'
import ReceiptModal from './ReceiptModal'

function StatusBadge({ status }) {
  const styles = {
    COMPLETED: { bg: 'bg-[#ddf3e1] text-[#156d29]', label: 'Completed', icon: CheckCircle2 },
    HELD: { bg: 'bg-[#fff3dc] text-[#b86e0c]', label: 'Held', icon: Hourglass },
    CANCELLED: { bg: 'bg-[#fde5e5] text-[#c62828]', label: 'Cancelled', icon: XCircle },
    PARTIALLY_REFUNDED: {
      bg: 'bg-[#fef2da] text-[#b4690e]',
      label: 'Part. Refunded',
      icon: RotateCcw,
    },
    REFUNDED: { bg: 'bg-[#eef1ef] text-[#4b5563]', label: 'Refunded', icon: RotateCcw },
  }
  const cfg = styles[status] || styles.HELD
  const Icon = cfg.icon
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ${cfg.bg}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>{cfg.label}</span>
    </span>
  )
}

export default function OrdersPage({ searchQuery = '', onNotify }) {
  const { user, business, branches } = useAuth()
  const canRefund = user?.role === 'OWNER' || user?.role === 'MANAGER'

  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [range, setRange] = useState('today')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [paymentFilter, setPaymentFilter] = useState('ALL')
  const [localSearch, setLocalSearch] = useState('')
  const [page, setPage] = useState(1)

  const [detailOrder, setDetailOrder] = useState(null)
  const [receiptOrder, setReceiptOrder] = useState(null)

  const [refundTarget, setRefundTarget] = useState(null)
  const [refundReason, setRefundReason] = useState('')
  const [refundMethod, setRefundMethod] = useState('CASH')
  const [refundLines, setRefundLines] = useState([])
  const [submittingRefund, setSubmittingRefund] = useState(false)

  const pageSize = 10

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === user?.activeBranchId) || branches[0] || null,
    [branches, user?.activeBranchId]
  )

  const loadOrders = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      const bounds = getDateBounds(range, dateFrom, dateTo)
      if (bounds.dateFrom) params.set('dateFrom', bounds.dateFrom)
      if (bounds.dateTo) params.set('dateTo', bounds.dateTo)
      if (statusFilter !== 'ALL') params.set('status', statusFilter)
      if (paymentFilter !== 'ALL') params.set('paymentMethod', paymentFilter)
      const q = (localSearch || searchQuery).trim()
      if (q) params.set('search', q)

      const res = await apiFetch(`/api/orders?${params.toString()}`)
      setOrders(res.orders || [])
    } catch (err) {
      onNotify?.(err.message || 'Failed to load orders.')
    } finally {
      setLoading(false)
    }
  }, [range, dateFrom, dateTo, statusFilter, paymentFilter, localSearch, searchQuery, onNotify])

  useEffect(() => {
    loadOrders()
  }, [loadOrders, user?.activeBranchId])

  const totalPages = Math.max(1, Math.ceil(orders.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginated = orders.slice((safePage - 1) * pageSize, safePage * pageSize)

  const openRefundModal = (order) => {
    setRefundTarget(order)
    setRefundReason('')
    setRefundMethod('CASH')
    setRefundLines(
      (order.items || [])
        .map((i) => ({
          orderItemId: i.id,
          productName: i.productName,
          variantName: i.variantName,
          remainingQty: i.quantity - (i.refundedQty || 0),
          quantity: 0,
          stockDisposition: 'NONE',
        }))
        .filter((l) => l.remainingQty > 0)
    )
  }

  const handleSubmitRefund = async (e) => {
    e.preventDefault()
    if (!refundTarget) return
    const selected = refundLines.filter((l) => Number(l.quantity) > 0)
    if (selected.length === 0) {
      onNotify?.('Select at least one item quantity to refund.')
      return
    }
    setSubmittingRefund(true)
    try {
      await apiFetch(`/api/orders/${refundTarget.id}/refund`, {
        method: 'POST',
        body: {
          method: refundMethod,
          reason: refundReason.trim(),
          items: selected.map((s) => ({
            orderItemId: s.orderItemId,
            quantity: Number(s.quantity),
            stockDisposition: s.stockDisposition,
          })),
        },
      })
      onNotify?.(`Refund processed for ${refundTarget.orderNumber}.`)
      setRefundTarget(null)
      setDetailOrder(null)
      await loadOrders()
    } catch (err) {
      onNotify?.(err.message || 'Failed to process refund.')
    } finally {
      setSubmittingRefund(false)
    }
  }

  const handleCancelHeld = async (order) => {
    try {
      await apiFetch(`/api/orders/${order.id}/cancel`, { method: 'POST' })
      onNotify?.(`Order ${order.orderNumber} cancelled.`)
      await loadOrders()
    } catch (err) {
      onNotify?.(err.message || 'Failed to cancel order.')
    }
  }

  const summary = useMemo(() => {
    const completed = orders.filter(
      (o) => o.status === 'COMPLETED' || o.status === 'PARTIALLY_REFUNDED'
    )
    const held = orders.filter((o) => o.status === 'HELD')
    const revenue = completed.reduce((s, o) => s + (o.total || 0), 0)
    return {
      total: orders.length,
      completed: completed.length,
      held: held.length,
      revenue,
    }
  }, [orders])

  return (
    <div className="w-full flex-1 space-y-4 px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ClipboardList className="h-8 w-8 text-[#0f5a23]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-[#111827]">
              Sales &amp; Order History
            </h1>
            <p className="text-[12px] font-medium text-[#4b5563]">
              View completed orders, held orders, receipts, and refunds
            </p>
          </div>
        </div>
        <DateRangeFilter
          range={range}
          onRangeChange={(r) => {
            setRange(r)
            setPage(1)
          }}
          dateFrom={dateFrom}
          onDateFromChange={(d) => {
            setDateFrom(d)
            setPage(1)
          }}
          dateTo={dateTo}
          onDateToChange={(d) => {
            setDateTo(d)
            setPage(1)
          }}
        />
      </div>

      {/* Summary Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="dashboard-card p-3.5">
          <p className="text-[11.5px] text-[#6b7280]">Total Orders</p>
          <p className="text-[22px] font-extrabold text-[#111827]">{summary.total}</p>
        </div>
        <div className="dashboard-card p-3.5">
          <p className="text-[11.5px] text-[#6b7280]">Completed</p>
          <p className="text-[22px] font-extrabold text-[#156d29]">{summary.completed}</p>
        </div>
        <div className="dashboard-card p-3.5">
          <p className="text-[11.5px] text-[#6b7280]">Held Orders</p>
          <p className="text-[22px] font-extrabold text-[#b86e0c]">{summary.held}</p>
        </div>
        <div className="dashboard-card p-3.5">
          <p className="text-[11.5px] text-[#6b7280]">Gross Sales</p>
          <p className="text-[22px] font-extrabold text-[#0d4d1e]">{formatPKR(summary.revenue)}</p>
        </div>
      </section>

      {/* Filters & Table */}
      <div className="dashboard-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {['ALL', 'COMPLETED', 'HELD', 'PARTIALLY_REFUNDED', 'REFUNDED', 'CANCELLED'].map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st)
                    setPage(1)
                  }}
                  className={`rounded-full border px-3 py-1 text-[11.5px] font-semibold transition ${
                    statusFilter === st
                      ? 'border-[#126825] bg-[#126825] text-white'
                      : 'border-[#e6ede8] bg-[#f8faf8] text-[#1f2937]'
                  }`}
                >
                  {st === 'ALL' ? 'All' : st.replace('_', ' ')}
                </button>
              )
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value)
                setPage(1)
              }}
              className="rounded-full border border-[#e3eae5] bg-white px-3 py-1.5 text-[12px] font-semibold"
            >
              <option value="ALL">All Payments</option>
              <option value="CASH">Cash</option>
              <option value="CARD">Card</option>
              <option value="JAZZCASH">JazzCash</option>
              <option value="EASYPAISA">EasyPaisa</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
            <div className="relative w-52">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6b7280]" />
              <input
                type="text"
                value={localSearch}
                onChange={(e) => {
                  setLocalSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Order # or customer..."
                className="w-full rounded-full border border-[#e3eae5] bg-white py-1.5 pr-3 pl-8 text-[12px]"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full table-auto border-collapse text-left">
            <thead>
              <tr className="border-b border-[#edf2ee] text-[11.5px] font-bold text-[#1f2937]">
                <th className="py-2.5 pr-2">Order #</th>
                <th className="py-2.5 pr-2">Date</th>
                <th className="py-2.5 pr-2">Cashier</th>
                <th className="py-2.5 pr-2">Type</th>
                <th className="py-2.5 pr-2">Payment</th>
                <th className="py-2.5 pr-2">Total</th>
                <th className="py-2.5 pr-2">Status</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff3f0]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[13px] text-[#6b7280]">
                    Loading orders...
                  </td>
                </tr>
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[13px] text-[#6b7280]">
                    No orders found.
                  </td>
                </tr>
              ) : (
                paginated.map((o) => (
                  <tr key={o.id} className="h-[48px] transition hover:bg-[#f7faf8]">
                    <td className="py-1.5 pr-2 text-[12.5px] font-bold text-[#0d4d1e]">
                      {o.orderNumber}
                    </td>
                    <td className="py-1.5 pr-2 text-[11.5px] text-[#374151]">
                      {new Date(o.createdAt).toLocaleString()}
                    </td>
                    <td className="py-1.5 pr-2 text-[12px] text-[#111827]">
                      {o.cashier?.fullName || '—'}
                    </td>
                    <td className="py-1.5 pr-2 text-[11.5px] text-[#374151]">{o.orderType}</td>
                    <td className="py-1.5 pr-2 text-[11.5px] text-[#374151]">
                      {o.payments?.length > 0
                        ? o.payments.map((p) => p.method).join(' + ')
                        : 'Unpaid'}
                    </td>
                    <td className="py-1.5 pr-2 text-[12.5px] font-bold text-[#111827]">
                      {formatPKR(o.total)}
                    </td>
                    <td className="py-1.5 pr-2">
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="py-1.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailOrder(o)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white text-[#1f2937] hover:bg-[#f2f7f3]"
                          title="View Details"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {o.status !== 'HELD' && o.status !== 'CANCELLED' && (
                          <button
                            type="button"
                            onClick={() => setReceiptOrder(o)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white text-[#0f5a23] hover:bg-[#f2f7f3]"
                            title="Reprint Receipt"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canRefund &&
                          (o.status === 'COMPLETED' || o.status === 'PARTIALLY_REFUNDED') && (
                            <button
                              type="button"
                              onClick={() => openRefundModal(o)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#f8dcdc] bg-[#fff6f6] px-2 py-1 text-[11px] font-semibold text-[#c62828]"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Refund</span>
                            </button>
                          )}
                        {o.status === 'HELD' && (
                          <button
                            type="button"
                            onClick={() => handleCancelHeld(o)}
                            className="rounded-lg border border-[#f8dcdc] bg-[#fff6f6] px-2 py-1 text-[11px] font-semibold text-[#c62828]"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[#edf2ee] pt-3">
          <p className="text-[12px] text-[#4b5563]">
            Page {safePage} of {totalPages} ({orders.length} orders)
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e3eae5] bg-white disabled:opacity-40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e3eae5] bg-white disabled:opacity-40"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Order Detail Modal */}
      {detailOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setDetailOrder(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#111827]">
                  {detailOrder.orderNumber}
                </h3>
                <p className="text-[11.5px] text-[#6b7280]">
                  {new Date(detailOrder.createdAt).toLocaleString()} • {detailOrder.orderType}
                </p>
              </div>
              <button type="button" onClick={() => setDetailOrder(null)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>

            <div className="mt-3 divide-y divide-[#eff3f0]">
              {(detailOrder.items || []).map((i) => (
                <div key={i.id} className="flex justify-between py-2 text-[12.5px]">
                  <div>
                    <p className="font-semibold text-[#111827]">
                      {i.quantity}x {i.productName}
                      {i.variantName ? ` (${i.variantName})` : ''}
                    </p>
                    {i.refundedQty > 0 && (
                      <p className="text-[10.5px] text-[#c62828]">
                        Refunded: {i.refundedQty}
                      </p>
                    )}
                  </div>
                  <span className="font-bold">{formatPKR(i.lineTotal)}</span>
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-1 border-t border-[#edf2ee] pt-3 text-[12.5px]">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatPKR(detailOrder.subtotal)}</span>
              </div>
              {(detailOrder.itemDiscountTotal > 0 || detailOrder.orderDiscount > 0) && (
                <div className="flex justify-between text-[#156d29]">
                  <span>Discounts</span>
                  <span>
                    -{formatPKR(detailOrder.itemDiscountTotal + detailOrder.orderDiscount)}
                  </span>
                </div>
              )}
              {detailOrder.tax > 0 && (
                <div className="flex justify-between">
                  <span>Tax</span>
                  <span>{formatPKR(detailOrder.tax)}</span>
                </div>
              )}
              <div className="flex justify-between text-[14px] font-extrabold text-[#0d4d1e]">
                <span>Total</span>
                <span>{formatPKR(detailOrder.total)}</span>
              </div>
            </div>

            {detailOrder.refunds?.length > 0 && (
              <div className="mt-3 rounded-xl bg-[#fff6f6] p-3 text-[11.5px]">
                <p className="font-bold text-[#c62828]">Refund History</p>
                {detailOrder.refunds.map((r) => (
                  <p key={r.id} className="mt-1 text-[#374151]">
                    -{formatPKR(r.amount)} ({r.method}) — {r.reason}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Refund Modal */}
      {refundTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setRefundTarget(null)}
        >
          <form
            onSubmit={handleSubmitRefund}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h3 className="text-[16px] font-bold text-[#111827]">
                Process Refund — {refundTarget.orderNumber}
              </h3>
              <button type="button" onClick={() => setRefundTarget(null)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              {refundLines.map((line, idx) => (
                <div
                  key={line.orderItemId}
                  className="grid grid-cols-12 items-center gap-2 rounded-xl border border-[#e7ede8] bg-[#f8faf8] p-2.5 text-[12px]"
                >
                  <div className="col-span-5">
                    <p className="font-semibold text-[#111827]">
                      {line.productName}
                      {line.variantName ? ` (${line.variantName})` : ''}
                    </p>
                    <p className="text-[10.5px] text-[#6b7280]">
                      Max refundable: {line.remainingQty}
                    </p>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={line.remainingQty}
                    value={line.quantity}
                    onChange={(e) =>
                      setRefundLines((arr) =>
                        arr.map((r, i) =>
                          i === idx ? { ...r, quantity: Number(e.target.value) } : r
                        )
                      )
                    }
                    className="col-span-2 rounded-lg border border-[#dfe6e1] bg-white px-2 py-1 text-center"
                  />
                  <select
                    value={line.stockDisposition}
                    onChange={(e) =>
                      setRefundLines((arr) =>
                        arr.map((r, i) =>
                          i === idx ? { ...r, stockDisposition: e.target.value } : r
                        )
                      )
                    }
                    className="col-span-5 rounded-lg border border-[#dfe6e1] bg-white px-2 py-1 text-[11px]"
                  >
                    <option value="NONE">Consumed / No Stock Return</option>
                    <option value="RETURN_TO_STOCK">Return Unopened to Stock</option>
                    <option value="WASTE">Record as Waste</option>
                  </select>
                </div>
              ))}

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold">
                  Refund Method
                  <select
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                  >
                    <option value="CASH">Cash</option>
                    <option value="CARD">Card</option>
                    <option value="JAZZCASH">JazzCash</option>
                    <option value="EASYPAISA">EasyPaisa</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                  </select>
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Reason *
                  <input
                    type="text"
                    required
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="e.g. Wrong item"
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12px]"
                  />
                </label>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingRefund}
                className="rounded-xl bg-[#c62828] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {submittingRefund ? 'Processing...' : 'Confirm Refund'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ReceiptModal
        order={receiptOrder}
        business={business}
        branch={activeBranch}
        onClose={() => setReceiptOrder(null)}
      />
    </div>
  )
}
