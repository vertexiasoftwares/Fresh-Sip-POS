import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Receipt, Plus, Pencil, Search, Upload, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'
import DateRangeFilter, { getDateBounds } from './common/DateRangeFilter'

export default function ExpensesPage({ searchQuery = '', onNotify }) {
  const { user } = useAuth()
  const [categories, setCategories] = useState([])
  const [expenses, setExpenses] = useState([])
  const [loading, setLoading] = useState(true)
  const [range, setRange] = useState('today')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [localSearch, setLocalSearch] = useState('')

  const [newCatName, setNewCatName] = useState('')
  const [modal, setModal] = useState(null) // null | { mode: 'create' | 'correct', expense? }
  const [form, setForm] = useState({
    categoryId: '',
    description: '',
    amount: '',
    method: 'CASH',
    cashSource: 'BUSINESS_CASH',
    attachmentUrl: '',
    notes: '',
  })
  const [saving, setSaving] = useState(false)
  const fileRef = useRef(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      const bounds = getDateBounds(range, dateFrom, dateTo)
      if (bounds.dateFrom) params.set('dateFrom', bounds.dateFrom)
      if (bounds.dateTo) params.set('dateTo', bounds.dateTo)
      if (categoryFilter !== 'ALL') params.set('categoryId', categoryFilter)
      const q = (localSearch || searchQuery).trim()
      if (q) params.set('search', q)

      const [catRes, expRes] = await Promise.all([
        apiFetch('/api/expenses/categories'),
        apiFetch(`/api/expenses?${params.toString()}`),
      ])
      setCategories(catRes.categories || [])
      setExpenses(expRes.expenses || [])
    } catch (err) {
      onNotify?.(err.message || 'Failed to load expenses.')
    } finally {
      setLoading(false)
    }
  }, [range, dateFrom, dateTo, categoryFilter, localSearch, searchQuery, onNotify])

  useEffect(() => {
    loadData()
  }, [loadData, user?.activeBranchId])

  const handleAddCategory = async (e) => {
    e.preventDefault()
    if (!newCatName.trim()) return
    try {
      await apiFetch('/api/expenses/categories', {
        method: 'POST',
        body: { name: newCatName.trim() },
      })
      setNewCatName('')
      onNotify?.('Expense category added.')
      await loadData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to add category.')
    }
  }

  const openCreate = () => {
    setForm({
      categoryId: categories[0]?.id || '',
      description: '',
      amount: '',
      method: 'CASH',
      cashSource: 'BUSINESS_CASH',
      attachmentUrl: '',
      notes: '',
    })
    setModal({ mode: 'create' })
  }

  const openCorrect = (exp) => {
    setForm({
      categoryId: exp.categoryId,
      description: exp.description,
      amount: String(exp.amount),
      method: exp.method,
      cashSource: exp.cashSource,
      attachmentUrl: exp.attachmentUrl || '',
      notes: exp.notes || '',
    })
    setModal({ mode: 'correct', expense: exp })
  }

  const handleAttachmentUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(r.result)
        r.onerror = reject
        r.readAsDataURL(file)
      })
      const res = await apiFetch('/api/uploads/receipt-attachment', {
        method: 'POST',
        body: { dataUrl },
      })
      setForm((f) => ({ ...f, attachmentUrl: res.attachmentUrl }))
      onNotify?.('Attachment uploaded.')
    } catch (err) {
      onNotify?.(err.message || 'Attachment upload failed.')
    }
  }

  const handleSaveExpense = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = {
        categoryId: form.categoryId,
        description: form.description.trim(),
        amount: Number(form.amount),
        method: form.method,
        cashSource: form.cashSource,
        attachmentUrl: form.attachmentUrl || null,
        notes: form.notes.trim() || null,
      }
      if (modal.mode === 'create') {
        await apiFetch('/api/expenses', { method: 'POST', body: payload })
        onNotify?.('Expense recorded.')
      } else {
        await apiFetch(`/api/expenses/${modal.expense.id}/correct`, {
          method: 'POST',
          body: payload,
        })
        onNotify?.('Expense correction recorded with audit history.')
      }
      setModal(null)
      await loadData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to save expense.')
    } finally {
      setSaving(false)
    }
  }

  const totalExpenses = expenses.reduce((s, e) => s + (e.amount || 0), 0)

  return (
    <div className="w-full flex-1 space-y-4 px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Receipt className="h-8 w-8 text-[#0f5a23]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-[#111827]">
              Operating Expenses
            </h1>
            <p className="text-[12px] font-medium text-[#4b5563]">
              Total recorded (current filter): <strong>{formatPKR(totalExpenses)}</strong>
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
            onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d4d1e] px-4 py-2 text-[13px] font-semibold text-white shadow-[0_8px_18px_-8px_rgba(13,77,30,0.65)] hover:bg-[#14652a]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          <span>Record Expense</span>
        </button>
        </div>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="dashboard-card min-w-0 flex-1 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-full border border-[#e3eae5] bg-white px-3 py-1.5 text-[12px] font-semibold"
            >
              <option value="ALL">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6b7280]" />
              <input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search expenses..."
                className="w-full rounded-full border border-[#e3eae5] bg-white py-1.5 pr-3 pl-8 text-[12px]"
              />
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full table-auto border-collapse text-left">
              <thead>
                <tr className="border-b border-[#edf2ee] text-[11.5px] font-bold text-[#1f2937]">
                  <th className="py-2.5 pr-2">Date</th>
                  <th className="py-2.5 pr-2">Category</th>
                  <th className="py-2.5 pr-2">Description</th>
                  <th className="py-2.5 pr-2">Source</th>
                  <th className="py-2.5 pr-2">Amount</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff3f0]">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[13px] text-[#6b7280]">
                      Loading expenses...
                    </td>
                  </tr>
                ) : expenses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[13px] text-[#6b7280]">
                      No expenses recorded yet.
                    </td>
                  </tr>
                ) : (
                  expenses.map((exp) => (
                    <tr key={exp.id} className="h-[48px] transition hover:bg-[#f7faf8]">
                      <td className="py-1.5 pr-2 text-[11.5px] text-[#374151]">
                        {new Date(exp.expenseDate).toLocaleDateString()}
                      </td>
                      <td className="py-1.5 pr-2">
                        <span className="rounded-full bg-[#e3f4e6] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#156d29]">
                          {exp.category?.name}
                        </span>
                      </td>
                      <td className="py-1.5 pr-2 text-[12.5px] font-semibold text-[#111827]">
                        {exp.description}
                        {exp.correctedFromId && (
                          <span className="ml-1.5 text-[10px] text-[#b4690e]">(Corrected)</span>
                        )}
                      </td>
                      <td className="py-1.5 pr-2 text-[11.5px] text-[#374151]">
                        {exp.method} • {exp.cashSource}
                      </td>
                      <td className="py-1.5 pr-2 text-[12.5px] font-bold text-[#c62828]">
                        {formatPKR(exp.amount)}
                      </td>
                      <td className="py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => openCorrect(exp)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#e5ebe7] bg-white px-2 py-1 text-[11px] font-semibold"
                          title="Audited Correction"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Correct</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Expense Categories Card */}
        <aside className="dashboard-card w-full shrink-0 p-4 lg:w-[270px]">
          <h2 className="text-[14px] font-bold text-[#111827]">Expense Categories</h2>
          <form onSubmit={handleAddCategory} className="mt-2.5 flex gap-1.5">
            <input
              type="text"
              placeholder="New category..."
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-[#dfe6e1] px-2.5 py-1.5 text-[12px]"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#0d4d1e] px-3 py-1.5 text-[12px] font-semibold text-white"
            >
              Add
            </button>
          </form>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {categories.map((c) => (
              <span
                key={c.id}
                className="rounded-full border border-[#e6ede8] bg-[#f8faf8] px-2.5 py-1 text-[11px] font-medium text-[#374151]"
              >
                {c.name}
              </span>
            ))}
          </div>
        </aside>
      </div>

      {/* Expense Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setModal(null)}
        >
          <form
            onSubmit={handleSaveExpense}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h3 className="text-[16px] font-bold">
                {modal.mode === 'create' ? 'Record Expense' : 'Correct Expense (Audited)'}
              </h3>
              <button type="button" onClick={() => setModal(null)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              <label className="block text-[11.5px] font-semibold">
                Category *
                <select
                  required
                  value={form.categoryId}
                  onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-[11.5px] font-semibold">
                Description *
                <input
                  type="text"
                  required
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold">
                  Amount (PKR) *
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    value={form.amount}
                    onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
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
              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={handleAttachmentUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[11.5px] font-semibold"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{form.attachmentUrl ? 'Receipt Attached' : 'Attach Receipt'}</span>
                </button>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Save Expense'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
