import React, { useCallback, useEffect, useState } from 'react'
import {
  Truck,
  Plus,
  Eye,
  Pencil,
  Archive,
  RotateCcw,
  Banknote,
  Search,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'

export default function SuppliersPage({ searchQuery = '', onNotify }) {
  const { user } = useAuth()
  const canPay = user?.role === 'OWNER' || user?.role === 'MANAGER'

  const [suppliers, setSuppliers] = useState([])
  const [loading, setLoading] = useState(true)
  const [localSearch, setLocalSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)

  const [formModal, setFormModal] = useState(null)
  const [form, setForm] = useState({
    name: '',
    companyName: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    openingBalance: '0',
    openingBalanceDirection: 'PAYABLE',
    notes: '',
  })

  const [detailSupplier, setDetailSupplier] = useState(null)
  const [payTarget, setPayTarget] = useState(null)
  const [payForm, setPayForm] = useState({
    purchaseId: '',
    method: 'CASH',
    cashSource: 'BUSINESS_CASH',
    amount: '',
    reference: '',
    notes: '',
  })
  const [saving, setSaving] = useState(false)

  const loadSuppliers = useCallback(async () => {
    setLoading(true)
    try {
      const q = (localSearch || searchQuery).trim()
      const params = new URLSearchParams({ includeArchived: String(showArchived) })
      if (q) params.set('search', q)
      const res = await apiFetch(`/api/suppliers?${params.toString()}`)
      setSuppliers(res.suppliers || [])
    } catch (err) {
      onNotify?.(err.message || 'Failed to load suppliers.')
    } finally {
      setLoading(false)
    }
  }, [localSearch, searchQuery, showArchived, onNotify])

  useEffect(() => {
    loadSuppliers()
  }, [loadSuppliers])

  const openCreate = () => {
    setForm({
      name: '',
      companyName: '',
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      openingBalance: '0',
      openingBalanceDirection: 'PAYABLE',
      notes: '',
    })
    setFormModal({ mode: 'create' })
  }

  const openEdit = (s) => {
    setForm({
      name: s.name,
      companyName: s.companyName || '',
      contactPerson: s.contactPerson || '',
      phone: s.phone,
      email: s.email || '',
      address: s.address || '',
      openingBalance: String(s.openingBalance || 0),
      openingBalanceDirection: s.openingBalanceDirection || 'PAYABLE',
      notes: s.notes || '',
    })
    setFormModal({ mode: 'edit', id: s.id })
  }

  const handleSaveSupplier = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        companyName: form.companyName.trim() || null,
        contactPerson: form.contactPerson.trim() || null,
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
        ...(formModal.mode === 'create'
          ? {
              openingBalance: Number(form.openingBalance) || 0,
              openingBalanceDirection: form.openingBalanceDirection,
            }
          : {}),
      }
      if (formModal.mode === 'create') {
        await apiFetch('/api/suppliers', { method: 'POST', body: payload })
        onNotify?.(`Added supplier "${payload.name}".`)
      } else {
        await apiFetch(`/api/suppliers/${formModal.id}`, { method: 'PATCH', body: payload })
        onNotify?.(`Updated supplier "${payload.name}".`)
      }
      setFormModal(null)
      await loadSuppliers()
    } catch (err) {
      onNotify?.(err.message || 'Failed to save supplier.')
    } finally {
      setSaving(false)
    }
  }

  const handleViewDetails = async (s) => {
    try {
      const res = await apiFetch(`/api/suppliers/${s.id}`)
      setDetailSupplier(res.supplier)
    } catch (err) {
      onNotify?.(err.message || 'Failed to load supplier statement.')
    }
  }

  const openPaymentModal = async (s) => {
    try {
      const res = await apiFetch(`/api/suppliers/${s.id}`)
      setPayTarget(res.supplier)
      setPayForm({
        purchaseId: '',
        method: 'CASH',
        cashSource: 'BUSINESS_CASH',
        amount: String(Math.max(0, res.supplier.outstandingBalance || 0)),
        reference: '',
        notes: '',
      })
    } catch (err) {
      onNotify?.(err.message || 'Failed to open payment form.')
    }
  }

  const handleRecordPayment = async (e) => {
    e.preventDefault()
    if (!payTarget) return
    setSaving(true)
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `sp-${Date.now()}`
      await apiFetch(`/api/suppliers/${payTarget.id}/payments`, {
        method: 'POST',
        body: {
          idempotencyKey,
          ...(payForm.purchaseId ? { purchaseId: payForm.purchaseId } : {}),
          method: payForm.method,
          cashSource: payForm.cashSource,
          amount: Number(payForm.amount),
          reference: payForm.reference.trim() || undefined,
          notes: payForm.notes.trim() || undefined,
        },
      })
      onNotify?.(`Recorded payment for ${payTarget.name}.`)
      setPayTarget(null)
      await loadSuppliers()
    } catch (err) {
      onNotify?.(err.message || 'Failed to record supplier payment.')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleArchive = async (s) => {
    try {
      await apiFetch(`/api/suppliers/${s.id}/archive`, {
        method: 'PATCH',
        body: { isArchived: !s.isArchived },
      })
      onNotify?.(s.isArchived ? `Restored "${s.name}".` : `Archived "${s.name}".`)
      await loadSuppliers()
    } catch (err) {
      onNotify?.(err.message || 'Failed to update archive status.')
    }
  }

  return (
    <div className="w-full flex-1 space-y-4 px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Truck className="h-8 w-8 text-[#0f5a23]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-[#111827]">
              Suppliers
            </h1>
            <p className="text-[12px] font-medium text-[#4b5563]">
              Manage supplier profiles, payable balances, and statements
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d4d1e] px-4 py-2 text-[13px] font-semibold text-white shadow-[0_8px_18px_-8px_rgba(13,77,30,0.65)] hover:bg-[#14652a]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          <span>Add Supplier</span>
        </button>
      </div>

      <div className="dashboard-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-[#374151]">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded accent-[#0f5a23]"
            />
            <span>Show Archived</span>
          </label>
          <div className="relative w-60">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6b7280]" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search suppliers..."
              className="w-full rounded-full border border-[#e3eae5] bg-white py-1.5 pr-3 pl-8 text-[12px]"
            />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full table-auto border-collapse text-left">
            <thead>
              <tr className="border-b border-[#edf2ee] text-[11.5px] font-bold text-[#1f2937]">
                <th className="py-2.5 pr-2">Supplier</th>
                <th className="py-2.5 pr-2">Phone</th>
                <th className="py-2.5 pr-2">Total Purchases</th>
                <th className="py-2.5 pr-2">Payments</th>
                <th className="py-2.5 pr-2">Balance (Payable)</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff3f0]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[13px] text-[#6b7280]">
                    Loading suppliers...
                  </td>
                </tr>
              ) : suppliers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[13px] text-[#6b7280]">
                    No suppliers found.
                  </td>
                </tr>
              ) : (
                suppliers.map((s) => (
                  <tr key={s.id} className="h-[50px] transition hover:bg-[#f7faf8]">
                    <td className="py-2 pr-2">
                      <p className="text-[12.5px] font-semibold text-[#111827]">{s.name}</p>
                      <p className="text-[10.5px] text-[#6b7280]">
                        {s.companyName || s.contactPerson || '—'}
                      </p>
                    </td>
                    <td className="py-2 pr-2 text-[12px] text-[#374151]">{s.phone}</td>
                    <td className="py-2 pr-2 text-[12px] font-semibold">
                      {formatPKR(s.totalPurchases)}
                    </td>
                    <td className="py-2 pr-2 text-[12px] text-[#156d29]">
                      {formatPKR(s.totalPayments)}
                    </td>
                    <td className="py-2 pr-2 text-[12.5px] font-bold">
                      <span
                        className={
                          s.outstandingBalance > 0 ? 'text-[#c62828]' : 'text-[#156d29]'
                        }
                      >
                        {formatPKR(s.outstandingBalance)}
                      </span>
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleViewDetails(s)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white"
                          title="Statement"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {canPay && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#cfe2d3] bg-[#eff8f1] px-2 py-1 text-[11px] font-semibold text-[#0f5a23]"
                          >
                            <Banknote className="h-3.5 w-3.5" />
                            <span>Pay</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white"
                          title="Edit"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {canPay && (
                          <button
                            type="button"
                            onClick={() => handleToggleArchive(s)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white text-[#4b5563]"
                            title={s.isArchived ? 'Restore' : 'Archive'}
                          >
                            {s.isArchived ? (
                              <RotateCcw className="h-3.5 w-3.5" />
                            ) : (
                              <Archive className="h-3.5 w-3.5" />
                            )}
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

      {/* Add/Edit Modal */}
      {formModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setFormModal(null)}
        >
          <form
            onSubmit={handleSaveSupplier}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h2 className="text-[16px] font-bold text-[#111827]">
                {formModal.mode === 'create' ? 'Add Supplier' : 'Edit Supplier'}
              </h2>
              <button type="button" onClick={() => setFormModal(null)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold">
                  Supplier Name *
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Phone *
                  <input
                    type="text"
                    required
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold">
                  Company Name
                  <input
                    type="text"
                    value={form.companyName}
                    onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Contact Person
                  <input
                    type="text"
                    value={form.contactPerson}
                    onChange={(e) => setForm((f) => ({ ...f, contactPerson: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                  />
                </label>
              </div>
              {formModal.mode === 'create' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block text-[11.5px] font-semibold">
                    Opening Balance (PKR)
                    <input
                      type="number"
                      min="0"
                      value={form.openingBalance}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, openingBalance: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                    />
                  </label>
                  <label className="block text-[11.5px] font-semibold">
                    Balance Direction
                    <select
                      value={form.openingBalanceDirection}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, openingBalanceDirection: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-1.5 text-[12px]"
                    >
                      <option value="PAYABLE">Payable (We Owe)</option>
                      <option value="RECEIVABLE">Receivable (Advance)</option>
                    </select>
                  </label>
                </div>
              )}
              <label className="block text-[11.5px] font-semibold">
                Address
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setFormModal(null)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Save Supplier'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Supplier Statement Modal */}
      {detailSupplier && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setDetailSupplier(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <div>
                <h3 className="text-[16px] font-bold">{detailSupplier.name} — Statement</h3>
                <p className="text-[12px] text-[#6b7280]">
                  Outstanding Payable:{' '}
                  <strong className="text-[#c62828]">
                    {formatPKR(detailSupplier.outstandingBalance)}
                  </strong>
                </p>
              </div>
              <button type="button" onClick={() => setDetailSupplier(null)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>

            <div className="mt-3 space-y-3 text-[12px]">
              <div>
                <p className="font-bold text-[#0d4d1e]">Purchases</p>
                {detailSupplier.purchases?.length === 0 ? (
                  <p className="text-[#6b7280]">No purchases.</p>
                ) : (
                  detailSupplier.purchases.map((p) => (
                    <div key={p.id} className="flex justify-between border-b border-[#eff3f0] py-1.5">
                      <span>
                        {p.purchaseNumber} ({p.status})
                      </span>
                      <span>
                        Total: {formatPKR(p.total)} • Paid: {formatPKR(p.paid)}
                      </span>
                    </div>
                  ))
                )}
              </div>
              <div>
                <p className="font-bold text-[#0d4d1e]">Payments</p>
                {detailSupplier.payments?.length === 0 ? (
                  <p className="text-[#6b7280]">No payments.</p>
                ) : (
                  detailSupplier.payments.map((p) => (
                    <div key={p.id} className="flex justify-between border-b border-[#eff3f0] py-1.5">
                      <span>
                        {new Date(p.paymentDate).toLocaleDateString()} • {p.method} ({p.cashSource})
                      </span>
                      <span className="font-semibold text-[#156d29]">{formatPKR(p.amount)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Record Supplier Payment Modal */}
      {payTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setPayTarget(null)}
        >
          <form
            onSubmit={handleRecordPayment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h3 className="text-[16px] font-bold">Pay Supplier — {payTarget.name}</h3>
              <button type="button" onClick={() => setPayTarget(null)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              <label className="block text-[11.5px] font-semibold">
                Allocate to Invoice (Optional)
                <select
                  value={payForm.purchaseId}
                  onChange={(e) => setPayForm((f) => ({ ...f, purchaseId: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                >
                  <option value="">General Account Payment</option>
                  {payTarget.purchases
                    ?.filter((p) => p.outstanding > 0 && p.status !== 'DRAFT')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.purchaseNumber} (Due: {formatPKR(p.outstanding)})
                      </option>
                    ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold">
                  Method
                  <select
                    value={payForm.method}
                    onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                  >
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="JAZZCASH">JazzCash</option>
                    <option value="EASYPAISA">EasyPaisa</option>
                    <option value="OTHER">Other</option>
                  </select>
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Cash Source
                  <select
                    value={payForm.cashSource}
                    onChange={(e) => setPayForm((f) => ({ ...f, cashSource: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                  >
                    <option value="BUSINESS_CASH">Business Cash</option>
                    <option value="DRAWER">Cashier Drawer</option>
                    <option value="BANK_DIGITAL">Bank / Digital</option>
                  </select>
                </label>
              </div>
              <label className="block text-[11.5px] font-semibold">
                Amount (PKR) *
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={payForm.amount}
                  onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px]"
                />
              </label>
              <input
                type="text"
                placeholder="Transaction reference (optional)"
                value={payForm.reference}
                onChange={(e) => setPayForm((f) => ({ ...f, reference: e.target.value }))}
                className="w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12px]"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {saving ? 'Recording...' : 'Record Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
