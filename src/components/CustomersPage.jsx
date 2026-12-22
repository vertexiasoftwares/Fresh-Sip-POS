import React, { useCallback, useEffect, useState } from 'react'
import {
  Users,
  Plus,
  Eye,
  Pencil,
  Archive,
  RotateCcw,
  Wallet,
  Search,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'

export default function CustomersPage({ searchQuery = '', onNotify }) {
  const { user, business } = useAuth()
  const canEdit = user?.role === 'OWNER' || user?.role === 'MANAGER'

  const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true)
  const [localSearch, setLocalSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)

  const [formModal, setFormModal] = useState(null)
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    creditLimit: '',
    notes: '',
  })

  const [detailCustomer, setDetailCustomer] = useState(null)
  const [repayTarget, setRepayTarget] = useState(null)
  const [repayForm, setRepayForm] = useState({
    orderId: '',
    method: 'CASH',
    cashSource: 'DRAWER',
    amount: '',
    reference: '',
    notes: '',
  })
  const [saving, setSaving] = useState(false)

  const loadCustomers = useCallback(async () => {
    setLoading(true)
    try {
      const q = (localSearch || searchQuery).trim()
      const params = new URLSearchParams({ includeArchived: String(showArchived) })
      if (q) params.set('search', q)
      const res = await apiFetch(`/api/customers?${params.toString()}`)
      setCustomers(res.customers || [])
    } catch (err) {
      onNotify?.(err.message || 'Failed to load customers.')
    } finally {
      setLoading(false)
    }
  }, [localSearch, searchQuery, showArchived, onNotify])

  useEffect(() => {
    loadCustomers()
  }, [loadCustomers])

  const openCreate = () => {
    setForm({ name: '', phone: '', email: '', address: '', creditLimit: '', notes: '' })
    setFormModal({ mode: 'create' })
  }

  const openEdit = (c) => {
    setForm({
      name: c.name,
      phone: c.phone,
      email: c.email || '',
      address: c.address || '',
      creditLimit: c.creditLimit !== null && c.creditLimit !== undefined ? String(c.creditLimit) : '',
      notes: c.notes || '',
    })
    setFormModal({ mode: 'edit', id: c.id })
  }

  const handleSaveCustomer = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        creditLimit: form.creditLimit !== '' ? Number(form.creditLimit) : null,
        notes: form.notes.trim() || null,
      }
      if (formModal.mode === 'create') {
        await apiFetch('/api/customers', { method: 'POST', body: payload })
        onNotify?.(`Added customer "${payload.name}".`)
      } else {
        await apiFetch(`/api/customers/${formModal.id}`, { method: 'PATCH', body: payload })
        onNotify?.(`Updated customer "${payload.name}".`)
      }
      setFormModal(null)
      await loadCustomers()
    } catch (err) {
      onNotify?.(err.message || 'Failed to save customer.')
    } finally {
      setSaving(false)
    }
  }

  const handleViewDetails = async (c) => {
    try {
      const res = await apiFetch(`/api/customers/${c.id}`)
      setDetailCustomer(res.customer)
    } catch (err) {
      onNotify?.(err.message || 'Failed to load customer statement.')
    }
  }

  const openRepayModal = async (c) => {
    try {
      const res = await apiFetch(`/api/customers/${c.id}`)
      setRepayTarget(res.customer)
      setRepayForm({
        orderId: '',
        method: 'CASH',
        cashSource: 'DRAWER',
        amount: String(Math.max(0, res.customer.outstandingCredit || 0)),
        reference: '',
        notes: '',
      })
    } catch (err) {
      onNotify?.(err.message || 'Failed to load customer credit details.')
    }
  }

  const handleRecordRepayment = async (e) => {
    e.preventDefault()
    if (!repayTarget) return
    setSaving(true)
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `rep-${Date.now()}`
      await apiFetch(`/api/customers/${repayTarget.id}/repayments`, {
        method: 'POST',
        body: {
          idempotencyKey,
          ...(repayForm.orderId ? { orderId: repayForm.orderId } : {}),
          method: repayForm.method,
          cashSource: repayForm.cashSource,
          amount: Number(repayForm.amount),
          reference: repayForm.reference.trim() || undefined,
          notes: repayForm.notes.trim() || undefined,
        },
      })
      onNotify?.(`Repayment recorded for ${repayTarget.name}.`)
      setRepayTarget(null)
      await loadCustomers()
    } catch (err) {
      onNotify?.(err.message || 'Failed to record repayment.')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleArchive = async (c) => {
    try {
      await apiFetch(`/api/customers/${c.id}/archive`, {
        method: 'PATCH',
        body: { isArchived: !c.isArchived },
      })
      onNotify?.(c.isArchived ? `Restored "${c.name}".` : `Archived "${c.name}".`)
      await loadCustomers()
    } catch (err) {
      onNotify?.(err.message || 'Failed to update archive status.')
    }
  }

  const totalCredit = customers.reduce((s, c) => s + (c.outstandingCredit || 0), 0)

  return (
    <div className="w-full flex-1 space-y-4 px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Users className="h-8 w-8 text-[#0f5a23]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-[#111827]">
              Customers &amp; Udhaar Credit
            </h1>
            <p className="text-[12px] font-medium text-[#4b5563]">
              {business?.creditSalesEnabled
                ? `Credit Sales Enabled • Total Receivable: ${formatPKR(totalCredit)}`
                : 'Credit Sales (Udhaar) disabled in Settings'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d4d1e] px-4 py-2 text-[13px] font-semibold text-white shadow-[0_8px_18px_-8px_rgba(13,77,30,0.65)] hover:bg-[#14652a]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          <span>Add Customer</span>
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
              placeholder="Search name or phone..."
              className="w-full rounded-full border border-[#e3eae5] bg-white py-1.5 pr-3 pl-8 text-[12px]"
            />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full table-auto border-collapse text-left">
            <thead>
              <tr className="border-b border-[#edf2ee] text-[11.5px] font-bold text-[#1f2937]">
                <th className="py-2.5 pr-2">Customer</th>
                <th className="py-2.5 pr-2">Phone</th>
                <th className="py-2.5 pr-2">Total Purchases</th>
                <th className="py-2.5 pr-2">Credit Limit</th>
                <th className="py-2.5 pr-2">Outstanding Udhaar</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff3f0]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[13px] text-[#6b7280]">
                    Loading customers...
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[13px] text-[#6b7280]">
                    No customers found.
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="h-[50px] transition hover:bg-[#f7faf8]">
                    <td className="py-2 pr-2">
                      <p className="text-[12.5px] font-semibold text-[#111827]">{c.name}</p>
                      <p className="text-[10.5px] text-[#6b7280]">
                        {c.orderCount || 0} orders
                      </p>
                    </td>
                    <td className="py-2 pr-2 text-[12px] text-[#374151]">{c.phone}</td>
                    <td className="py-2 pr-2 text-[12px] font-semibold">
                      {formatPKR(c.totalPurchases)}
                    </td>
                    <td className="py-2 pr-2 text-[12px] text-[#374151]">
                      {c.creditLimit !== null ? formatPKR(c.creditLimit) : 'Unlimited'}
                    </td>
                    <td className="py-2 pr-2 text-[12.5px] font-bold">
                      <span
                        className={
                          c.outstandingCredit > 0 ? 'text-[#c62828]' : 'text-[#156d29]'
                        }
                      >
                        {formatPKR(c.outstandingCredit)}
                      </span>
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleViewDetails(c)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white"
                          title="Statement"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {c.outstandingCredit > 0 && (
                          <button
                            type="button"
                            onClick={() => openRepayModal(c)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#cfe2d3] bg-[#eff8f1] px-2 py-1 text-[11px] font-semibold text-[#0f5a23]"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            <span>Receive</span>
                          </button>
                        )}
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(c)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleArchive(c)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white text-[#4b5563]"
                            >
                              {c.isArchived ? (
                                <RotateCcw className="h-3.5 w-3.5" />
                              ) : (
                                <Archive className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </>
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

      {/* Add/Edit Customer Modal */}
      {formModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setFormModal(null)}
        >
          <form
            onSubmit={handleSaveCustomer}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h2 className="text-[16px] font-bold">
                {formModal.mode === 'create' ? 'Add Customer' : 'Edit Customer'}
              </h2>
              <button type="button" onClick={() => setFormModal(null)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              <label className="block text-[11.5px] font-semibold">
                Name *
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
              <label className="block text-[11.5px] font-semibold">
                Credit Limit (PKR, optional)
                <input
                  type="number"
                  min="0"
                  value={form.creditLimit}
                  onChange={(e) => setForm((f) => ({ ...f, creditLimit: e.target.value }))}
                  placeholder="Leave blank for unlimited"
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                />
              </label>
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
                {saving ? 'Saving...' : 'Save Customer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customer Statement Modal */}
      {detailCustomer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setDetailCustomer(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <div>
                <h3 className="text-[16px] font-bold">{detailCustomer.name} — Statement</h3>
                <p className="text-[12px] text-[#6b7280]">
                  Outstanding Udhaar:{' '}
                  <strong className="text-[#c62828]">
                    {formatPKR(detailCustomer.outstandingCredit)}
                  </strong>
                </p>
              </div>
              <button type="button" onClick={() => setDetailCustomer(null)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>
            <div className="mt-3 space-y-3 text-[12px]">
              <div>
                <p className="font-bold text-[#0d4d1e]">Orders</p>
                {detailCustomer.orders?.map((o) => (
                  <div key={o.id} className="flex justify-between border-b border-[#eff3f0] py-1.5">
                    <span>
                      {o.orderNumber} ({o.paymentStatus})
                    </span>
                    <span>
                      Total: {formatPKR(o.total)} • Credit Due: {formatPKR(o.creditRemaining)}
                    </span>
                  </div>
                ))}
              </div>
              <div>
                <p className="font-bold text-[#0d4d1e]">Repayments</p>
                {detailCustomer.repayments?.map((r) => (
                  <div key={r.id} className="flex justify-between border-b border-[#eff3f0] py-1.5">
                    <span>
                      {new Date(r.paidAt).toLocaleDateString()} • {r.method} ({r.cashSource})
                    </span>
                    <span className="font-semibold text-[#156d29]">{formatPKR(r.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Receive Repayment Modal */}
      {repayTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setRepayTarget(null)}
        >
          <form
            onSubmit={handleRecordRepayment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h3 className="text-[16px] font-bold">Receive Udhaar — {repayTarget.name}</h3>
              <button type="button" onClick={() => setRepayTarget(null)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold">
                  Method
                  <select
                    value={repayForm.method}
                    onChange={(e) => setRepayForm((f) => ({ ...f, method: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                  >
                    <option value="CASH">Cash</option>
                    <option value="JAZZCASH">JazzCash</option>
                    <option value="EASYPAISA">EasyPaisa</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                  </select>
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Cash Destination
                  <select
                    value={repayForm.cashSource}
                    onChange={(e) => setRepayForm((f) => ({ ...f, cashSource: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                  >
                    <option value="DRAWER">Cashier Drawer</option>
                    <option value="BUSINESS_CASH">Business Cash</option>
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
                  value={repayForm.amount}
                  onChange={(e) => setRepayForm((f) => ({ ...f, amount: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px]"
                />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setRepayTarget(null)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Receive Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
