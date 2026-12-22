import React, { useCallback, useEffect, useState } from 'react'
import { PackagePlus, Plus, CheckCircle2, RotateCcw, Trash2, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'
import DateRangeFilter, { getDateBounds } from './common/DateRangeFilter'

const UNITS = ['PIECE', 'GRAM', 'KILOGRAM', 'MILLILITRE', 'LITRE']

export default function PurchasesPage({ onNotify }) {
  const { user } = useAuth()
  const canReturn = user?.role === 'OWNER' || user?.role === 'MANAGER'

  const [purchases, setPurchases] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [inventoryItems, setInventoryItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [range, setRange] = useState('today')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')

  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState({
    supplierId: '',
    supplierInvoiceNo: '',
    status: 'COMPLETED',
    discount: '0',
    tax: '0',
    amountPaid: '0',
    paymentMethod: 'CASH',
    cashSource: 'BUSINESS_CASH',
    notes: '',
    items: [{ inventoryItemId: '', quantity: '1', unit: 'PIECE', unitCost: '0' }],
  })

  const [returnTarget, setReturnTarget] = useState(null)
  const [returnReason, setReturnReason] = useState('')
  const [returnSettlement, setReturnSettlement] = useState('SUPPLIER_CREDIT')
  const [returnLines, setReturnLines] = useState([])
  const [saving, setSaving] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      const bounds = getDateBounds(range, dateFrom, dateTo)
      if (bounds.dateFrom) params.set('dateFrom', bounds.dateFrom)
      if (bounds.dateTo) params.set('dateTo', bounds.dateTo)
      if (statusFilter !== 'ALL') params.set('status', statusFilter)
      const qs = params.toString() ? `?${params.toString()}` : ''
      const [purRes, supRes, invRes] = await Promise.all([
        apiFetch(`/api/purchases${qs}`),
        apiFetch('/api/suppliers'),
        apiFetch('/api/inventory/items'),
      ])
      setPurchases(purRes.purchases || [])
      setSuppliers(supRes.suppliers || [])
      setInventoryItems(invRes.items || [])
    } catch (err) {
      onNotify?.(err.message || 'Failed to load purchases.')
    } finally {
      setLoading(false)
    }
  }, [range, dateFrom, dateTo, statusFilter, onNotify])

  useEffect(() => {
    loadData()
  }, [loadData, user?.activeBranchId])

  const handleCreatePurchase = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `pur-${Date.now()}`
      await apiFetch('/api/purchases', {
        method: 'POST',
        body: {
          idempotencyKey,
          supplierId: form.supplierId,
          supplierInvoiceNo: form.supplierInvoiceNo.trim() || undefined,
          status: form.status,
          discount: Number(form.discount) || 0,
          tax: Number(form.tax) || 0,
          amountPaid: Number(form.amountPaid) || 0,
          paymentMethod: form.paymentMethod,
          cashSource: form.cashSource,
          notes: form.notes.trim() || undefined,
          items: form.items.map((i) => ({
            inventoryItemId: i.inventoryItemId,
            quantity: Number(i.quantity),
            unit: i.unit,
            unitCost: Number(i.unitCost),
          })),
        },
      })
      onNotify?.('Purchase saved.')
      setCreateOpen(false)
      await loadData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to create purchase.')
    } finally {
      setSaving(false)
    }
  }

  const handleCompleteDraft = async (p) => {
    try {
      await apiFetch(`/api/purchases/${p.id}/complete`, { method: 'POST' })
      onNotify?.(`Purchase ${p.purchaseNumber} completed and stock updated.`)
      await loadData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to complete draft.')
    }
  }

  const openReturnModal = (p) => {
    setReturnTarget(p)
    setReturnReason('')
    setReturnSettlement('SUPPLIER_CREDIT')
    setReturnLines(
      (p.items || [])
        .map((i) => {
          const inv = inventoryItems.find((x) => x.id === i.inventoryItemId)
          return {
            purchaseItemId: i.id,
            name: inv?.name || i.inventoryItemId,
            remaining: i.quantity - i.returnedQty,
            quantity: 0,
          }
        })
        .filter((l) => l.remaining > 0)
    )
  }

  const handleSubmitReturn = async (e) => {
    e.preventDefault()
    if (!returnTarget) return
    const selected = returnLines.filter((l) => Number(l.quantity) > 0)
    if (selected.length === 0) {
      onNotify?.('Enter at least one return quantity.')
      return
    }
    setSaving(true)
    try {
      await apiFetch(`/api/purchases/${returnTarget.id}/return`, {
        method: 'POST',
        body: {
          reason: returnReason.trim(),
          settlement: returnSettlement,
          items: selected.map((s) => ({
            purchaseItemId: s.purchaseItemId,
            quantity: Number(s.quantity),
          })),
        },
      })
      onNotify?.(`Purchase return recorded for ${returnTarget.purchaseNumber}.`)
      setReturnTarget(null)
      await loadData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to record purchase return.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="w-full flex-1 space-y-4 px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <PackagePlus className="h-8 w-8 text-[#0f5a23]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-[#111827]">
              Purchases &amp; Receiving
            </h1>
            <p className="text-[12px] font-medium text-[#4b5563]">
              Record supplier invoices, stock receiving, and purchase returns
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DateRangeFilter
            range={range}
            onRangeChange={setRange}
            dateFrom={dateFrom}
            onDateFromChange={setDateFrom}
            dateTo={dateTo}
            onDateToChange={setDateTo}
          />
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d4d1e] px-4 py-2 text-[13px] font-semibold text-white shadow-[0_8px_18px_-8px_rgba(13,77,30,0.65)] hover:bg-[#14652a]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} />
            <span>New Purchase</span>
          </button>
        </div>
      </div>

      <div className="dashboard-card p-4 sm:p-5">
        <div className="flex flex-wrap gap-1.5">
          {['ALL', 'COMPLETED', 'DRAFT', 'PARTIALLY_RETURNED', 'RETURNED'].map((st) => (
              <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full border px-3 py-1 text-[11.5px] font-semibold ${
                statusFilter === st
                  ? 'border-[#126825] bg-[#126825] text-white'
                  : 'border-[#e6ede8] bg-[#f8faf8] text-[#1f2937]'
              }`}
            >
              {st === 'ALL' ? 'All' : st.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full table-auto border-collapse text-left">
            <thead>
              <tr className="border-b border-[#edf2ee] text-[11.5px] font-bold text-[#1f2937]">
                <th className="py-2.5 pr-2">Purchase #</th>
                <th className="py-2.5 pr-2">Supplier</th>
                <th className="py-2.5 pr-2">Date</th>
                <th className="py-2.5 pr-2">Total</th>
                <th className="py-2.5 pr-2">Paid</th>
                <th className="py-2.5 pr-2">Status</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff3f0]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[13px] text-[#6b7280]">
                    Loading purchases...
                  </td>
                </tr>
              ) : purchases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[13px] text-[#6b7280]">
                    No purchase invoices recorded yet.
                  </td>
                </tr>
              ) : (
                purchases.map((p) => (
                  <tr key={p.id} className="h-[50px] transition hover:bg-[#f7faf8]">
                    <td className="py-2 pr-2 text-[12.5px] font-bold text-[#0d4d1e]">
                      {p.purchaseNumber}
                    </td>
                    <td className="py-2 pr-2 text-[12.5px] font-semibold text-[#111827]">
                      {p.supplier?.name || '—'}
                    </td>
                    <td className="py-2 pr-2 text-[11.5px] text-[#374151]">
                      {new Date(p.purchaseDate).toLocaleDateString()}
                    </td>
                    <td className="py-2 pr-2 text-[12.5px] font-bold">{formatPKR(p.total)}</td>
                    <td className="py-2 pr-2 text-[12px] text-[#156d29]">{formatPKR(p.paid)}</td>
                    <td className="py-2 pr-2">
                      <span className="rounded-full bg-[#e3f4e6] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#156d29]">
                        {p.status} • {p.paymentStatus}
                      </span>
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {p.status === 'DRAFT' && (
                            <button
                            type="button"
                            onClick={() => handleCompleteDraft(p)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0d4d1e] px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Post</span>
                          </button>
                        )}
                        {canReturn &&
                          (p.status === 'COMPLETED' || p.status === 'PARTIALLY_RETURNED') && (
                              <button
                              type="button"
                              onClick={() => openReturnModal(p)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#f8dcdc] bg-[#fff6f6] px-2.5 py-1 text-[11px] font-semibold text-[#c62828]"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Return</span>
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
      </div>

      {/* Create Purchase Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setCreateOpen(false)}
        >
          <form
            onSubmit={handleCreatePurchase}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h2 className="text-[16px] font-bold">New Purchase Invoice</h2>
                <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <label className="block text-[11.5px] font-semibold">
                  Supplier *
                  <select
                    required
                    value={form.supplierId}
                    onChange={(e) => setForm((f) => ({ ...f, supplierId: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                  >
                    <option value="">Select supplier...</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Supplier Invoice #
                  <input
                    type="text"
                    value={form.supplierInvoiceNo}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, supplierInvoiceNo: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Posting Status
                  <select
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                  >
                    <option value="COMPLETED">Complete &amp; Receive Stock</option>
                    <option value="DRAFT">Save as Draft</option>
                  </select>
                </label>
              </div>

              {/* Items */}
              <div className="space-y-2 rounded-xl border border-[#e7ede8] bg-[#f8faf8] p-3">
                <p className="text-[12px] font-bold text-[#0d4d1e]">Purchase Items</p>
                {form.items.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <select
                      required
                      value={row.inventoryItemId}
                      onChange={(e) => {
                        const inv = inventoryItems.find((i) => i.id === e.target.value)
                        setForm((f) => ({
                          ...f,
                          items: f.items.map((r, i) =>
                            i === idx
                              ? { ...r, inventoryItemId: e.target.value, unit: inv?.baseUnit || r.unit }
                              : r
                          ),
                        }))
                      }}
                      className="col-span-5 rounded-lg border border-[#dfe6e1] bg-white px-2 py-1.5 text-[12px]"
                    >
                      <option value="">Select item...</option>
                      {inventoryItems.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.name} ({inv.baseUnit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      required
                      placeholder="Qty"
                      value={row.quantity}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          items: f.items.map((r, i) =>
                            i === idx ? { ...r, quantity: e.target.value } : r
                          ),
                        }))
                      }
                      className="col-span-2 rounded-lg border border-[#dfe6e1] bg-white px-2 py-1.5 text-[12px]"
                    />
                    <select
                      value={row.unit}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          items: f.items.map((r, i) =>
                            i === idx ? { ...r, unit: e.target.value } : r
                          ),
                        }))
                      }
                      className="col-span-2 rounded-lg border border-[#dfe6e1] bg-white px-1.5 py-1.5 text-[11px]"
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      placeholder="Unit Cost"
                      value={row.unitCost}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          items: f.items.map((r, i) =>
                            i === idx ? { ...r, unitCost: e.target.value } : r
                          ),
                        }))
                      }
                      className="col-span-2 rounded-lg border border-[#dfe6e1] bg-white px-2 py-1.5 text-[12px]"
                    />
                      <button
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          items: f.items.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-1 text-[#d32f2f]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                  <button
                  type="button"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      items: [
                        ...f.items,
                        { inventoryItemId: '', quantity: '1', unit: 'PIECE', unitCost: '0' },
                      ],
                    }))
                  }
                  className="text-[11.5px] font-semibold text-[#0d4d1e] hover:underline"
                >
                  + Add Item
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <label className="block text-[11.5px] font-semibold">
                  Discount (PKR)
                  <input
                    type="number"
                    min="0"
                    value={form.discount}
                    onChange={(e) => setForm((f) => ({ ...f, discount: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-2.5 py-1.5 text-[12px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Tax (PKR)
                  <input
                    type="number"
                    min="0"
                    value={form.tax}
                    onChange={(e) => setForm((f) => ({ ...f, tax: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-2.5 py-1.5 text-[12px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Amount Paid (PKR)
                  <input
                    type="number"
                    min="0"
                    value={form.amountPaid}
                    onChange={(e) => setForm((f) => ({ ...f, amountPaid: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-2.5 py-1.5 text-[12px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Cash Source
                  <select
                    value={form.cashSource}
                    onChange={(e) => setForm((f) => ({ ...f, cashSource: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2 py-1.5 text-[12px]"
                  >
                    <option value="BUSINESS_CASH">Business Cash</option>
                    <option value="DRAWER">Cashier Drawer</option>
                    <option value="BANK_DIGITAL">Bank / Digital</option>
                  </select>
                </label>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
                <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
                <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Save Purchase'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Return Modal */}
      {returnTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setReturnTarget(null)}
        >
          <form
            onSubmit={handleSubmitReturn}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h3 className="text-[16px] font-bold">
                Purchase Return — {returnTarget.purchaseNumber}
              </h3>
                <button type="button" onClick={() => setReturnTarget(null)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              {returnLines.map((line, idx) => (
                <div
                  key={line.purchaseItemId}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[#f8faf8] p-2.5 text-[12px]"
                >
                  <div>
                    <p className="font-semibold">{line.name}</p>
                    <p className="text-[10.5px] text-[#6b7280]">Max: {line.remaining}</p>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={line.remaining}
                    step="any"
                    value={line.quantity}
                    onChange={(e) =>
                      setReturnLines((arr) =>
                        arr.map((r, i) =>
                          i === idx ? { ...r, quantity: Number(e.target.value) } : r
                        )
                      )
                    }
                    className="w-24 rounded-lg border border-[#dfe6e1] bg-white px-2 py-1 text-center"
                  />
                </div>
              ))}
              <select
                value={returnSettlement}
                onChange={(e) => setReturnSettlement(e.target.value)}
                className="w-full rounded-xl border border-[#dfe6e1] bg-white px-3 py-2 text-[12px]"
              >
                <option value="SUPPLIER_CREDIT">Supplier Credit (Reduce Payable)</option>
                <option value="CASH_REFUND">Cash Refund from Supplier</option>
              </select>
              <input
                type="text"
                required
                placeholder="Return reason *"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                className="w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12px]"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
                <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
                <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#c62828] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {saving ? 'Processing...' : 'Confirm Return'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
