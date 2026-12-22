import React, { useCallback, useEffect, useState } from 'react'
import { FlaskConical, Plus, Trash2, AlertTriangle, BookOpen, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'

const UNITS = ['PIECE', 'GRAM', 'KILOGRAM', 'MILLILITRE', 'LITRE']

export default function ProductionPage({ onNotify }) {
  const { user } = useAuth()
  const canEdit =
    user?.role === 'OWNER' || user?.role === 'MANAGER' || user?.role === 'STOCK_STAFF'
  const canConfigRecipe = user?.role === 'OWNER' || user?.role === 'MANAGER'

  const [batches, setBatches] = useState([])
  const [recipes, setRecipes] = useState([])
  const [inventoryItems, setInventoryItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('ALL')

  const [batchModalOpen, setBatchModalOpen] = useState(false)
  const [batchForm, setBatchForm] = useState({
    outputInventoryItemId: '',
    mode: 'SIMPLE',
    status: 'COMPLETED',
    producedQty: '100',
    unit: 'MILLILITRE',
    manualTotalCost: '',
    expiryDate: '',
    notes: '',
    ingredients: [],
  })

  const [recipeModalOpen, setRecipeModalOpen] = useState(false)
  const [recipeForm, setRecipeForm] = useState({
    outputInventoryItemId: '',
    name: '',
    expectedYield: '1000',
    outputUnit: 'MILLILITRE',
    items: [{ inventoryItemId: '', quantity: '100', unit: 'GRAM' }],
  })

  const [wasteTarget, setWasteTarget] = useState(null)
  const [wasteForm, setWasteForm] = useState({ quantity: '', unit: 'MILLILITRE', reason: '' })
  const [saving, setSaving] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const qs = statusFilter !== 'ALL' ? `?status=${statusFilter}` : ''
      const [bRes, rRes, iRes] = await Promise.all([
        apiFetch(`/api/production/batches${qs}`),
        apiFetch('/api/production/recipes'),
        apiFetch('/api/inventory/items'),
      ])
      setBatches(bRes.batches || [])
      setRecipes(rRes.recipes || [])
      setInventoryItems(iRes.items || [])
    } catch (err) {
      onNotify?.(err.message || 'Failed to load production data.')
    } finally {
      setLoading(false)
    }
  }, [statusFilter, onNotify])

  useEffect(() => {
    loadData()
  }, [loadData, user?.activeBranchId])

  const invMap = new Map(inventoryItems.map((i) => [i.id, i]))

  const handleRecordProduction = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `prod-${Date.now()}`
      await apiFetch('/api/production/batches', {
        method: 'POST',
        body: {
          idempotencyKey,
          outputInventoryItemId: batchForm.outputInventoryItemId,
          mode: batchForm.mode,
          status: batchForm.status,
          producedQty: Number(batchForm.producedQty),
          unit: batchForm.unit,
          manualTotalCost:
            batchForm.manualTotalCost !== '' ? Number(batchForm.manualTotalCost) : null,
          expiryDate: batchForm.expiryDate
            ? new Date(batchForm.expiryDate).toISOString()
            : null,
          notes: batchForm.notes.trim() || undefined,
          ...(batchForm.mode === 'RECIPE' && batchForm.ingredients.length > 0
            ? {
                ingredients: batchForm.ingredients.map((i) => ({
                  inventoryItemId: i.inventoryItemId,
                  quantity: Number(i.quantity),
                  unit: i.unit,
                })),
              }
            : {}),
        },
      })
      onNotify?.('Production batch recorded.')
      setBatchModalOpen(false)
      await loadData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to record production.')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveRecipe = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await apiFetch('/api/production/recipes', {
        method: 'PUT',
        body: {
          outputInventoryItemId: recipeForm.outputInventoryItemId,
          name: recipeForm.name.trim(),
          expectedYield: Number(recipeForm.expectedYield),
          outputUnit: recipeForm.outputUnit,
          items: recipeForm.items.map((i) => ({
            inventoryItemId: i.inventoryItemId,
            quantity: Number(i.quantity),
            unit: i.unit,
          })),
        },
      })
      onNotify?.('Production recipe saved.')
      setRecipeModalOpen(false)
      await loadData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to save production recipe.')
    } finally {
      setSaving(false)
    }
  }

  const handleRecordWaste = async (e) => {
    e.preventDefault()
    if (!wasteTarget) return
    setSaving(true)
    try {
      await apiFetch(`/api/production/batches/${wasteTarget.id}/waste`, {
        method: 'POST',
        body: {
          quantity: Number(wasteForm.quantity),
          unit: wasteForm.unit,
          reason: wasteForm.reason.trim(),
        },
      })
      onNotify?.(`Wastage recorded for ${wasteTarget.batchNumber}.`)
      setWasteTarget(null)
      await loadData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to record wastage.')
    } finally {
      setSaving(false)
    }
  }

  const now = new Date()

  return (
    <div className="w-full flex-1 space-y-4 px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <FlaskConical className="h-8 w-8 text-[#0f5a23]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-[#111827]">
              Daily Production &amp; Batches
            </h1>
            <p className="text-[12px] font-medium text-[#4b5563]">
              Prepare syrups, concentrates, bases, and track FIFO batch balances
            </p>
          </div>
        </div>

        {canEdit && (
          <div className="flex items-center gap-2">
            {canConfigRecipe && (
              <button
                type="button"
                onClick={() => setRecipeModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe6e1] bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#111827]"
              >
                <BookOpen className="h-4 w-4 text-[#0f5a23]" />
                <span>Production Recipes ({recipes.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setBatchModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d4d1e] px-4 py-2 text-[13px] font-semibold text-white shadow-[0_8px_18px_-8px_rgba(13,77,30,0.65)]"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} />
              <span>Record Production</span>
            </button>
          </div>
        )}
      </div>

      <div className="dashboard-card p-4 sm:p-5">
        <div className="flex flex-wrap gap-1.5">
          {['ALL', 'COMPLETED', 'DRAFT', 'DEPLETED', 'EXPIRED'].map((st) => (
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
              {st === 'ALL' ? 'All Batches' : st}
            </button>
          ))}
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full table-auto border-collapse text-left">
            <thead>
              <tr className="border-b border-[#edf2ee] text-[11.5px] font-bold text-[#1f2937]">
                <th className="py-2.5 pr-2">Batch #</th>
                <th className="py-2.5 pr-2">Prepared Item</th>
                <th className="py-2.5 pr-2">Mode</th>
                <th className="py-2.5 pr-2">Produced</th>
                <th className="py-2.5 pr-2">Consumed</th>
                <th className="py-2.5 pr-2">Remaining</th>
                <th className="py-2.5 pr-2">Cost</th>
                <th className="py-2.5 pr-2">Expiry</th>
                <th className="py-2.5 pr-2">Status</th>
                {canEdit && <th className="py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff3f0]">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-[13px] text-[#6b7280]">
                    Loading batches...
                  </td>
                </tr>
              ) : batches.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-[13px] text-[#6b7280]">
                    No production batches recorded yet.
                  </td>
                </tr>
              ) : (
                batches.map((b) => {
                  const item = invMap.get(b.outputInventoryItemId)
                  const isExpired = b.expiryDate && new Date(b.expiryDate) <= now
                  return (
                    <tr key={b.id} className="h-[48px] transition hover:bg-[#f7faf8]">
                      <td className="py-1.5 pr-2 text-[12.5px] font-bold text-[#0d4d1e]">
                        {b.batchNumber}
                      </td>
                      <td className="py-1.5 pr-2 text-[12.5px] font-semibold text-[#111827]">
                        {item?.name || b.outputInventoryItemId}
                      </td>
                      <td className="py-1.5 pr-2 text-[11px] font-semibold text-[#374151]">
                        {b.mode}
                      </td>
                      <td className="py-1.5 pr-2 text-[12px]">
                        {b.producedQty} {b.unit}
                      </td>
                      <td className="py-1.5 pr-2 text-[12px] text-[#4b5563]">
                        {b.consumedQty} {b.unit}
                      </td>
                      <td className="py-1.5 pr-2 text-[12px] font-bold text-[#156d29]">
                        {b.remainingQty} {b.unit}
                      </td>
                      <td className="py-1.5 pr-2 text-[12px]">
                        {b.totalCost !== null ? formatPKR(b.totalCost) : 'Unknown'}
                      </td>
                      <td className="py-1.5 pr-2 text-[11.5px]">
                        {b.expiryDate ? (
                          <span className={isExpired ? 'font-bold text-[#c62828]' : ''}>
                            {new Date(b.expiryDate).toLocaleDateString()}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-1.5 pr-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                            isExpired
                              ? 'bg-[#fde5e5] text-[#c62828]'
                              : b.status === 'COMPLETED'
                                ? 'bg-[#ddf3e1] text-[#156d29]'
                                : 'bg-[#eef1ef] text-[#4b5563]'
                          }`}
                        >
                          {isExpired ? 'EXPIRED' : b.status}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="py-1.5 text-right">
                          {b.status === 'COMPLETED' && b.remainingQty > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setWasteTarget(b)
                                setWasteForm({ quantity: '', unit: b.unit, reason: '' })
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#f8dcdc] bg-[#fff6f6] px-2 py-1 text-[11px] font-semibold text-[#c62828]"
                            >
                              <AlertTriangle className="h-3 w-3" />
                              <span>Waste</span>
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Production Modal */}
      {batchModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setBatchModalOpen(false)}
        >
          <form
            onSubmit={handleRecordProduction}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h2 className="text-[16px] font-bold">Record Daily Production</h2>
              <button type="button" onClick={() => setBatchModalOpen(false)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              <label className="block text-[11.5px] font-semibold">
                Prepared Inventory Item *
                <select
                  required
                  value={batchForm.outputInventoryItemId}
                  onChange={(e) => {
                    const inv = invMap.get(e.target.value)
                    const rec = recipes.find((r) => r.outputInventoryItemId === e.target.value)
                    setBatchForm((f) => ({
                      ...f,
                      outputInventoryItemId: e.target.value,
                      unit: inv?.baseUnit || f.unit,
                      mode: rec ? 'RECIPE' : f.mode,
                      producedQty: rec ? String(rec.expectedYield) : f.producedQty,
                      ingredients: rec
                        ? rec.items.map((i) => ({
                            inventoryItemId: i.inventoryItemId,
                            quantity: String(i.quantity),
                            unit: i.unit,
                          }))
                        : f.ingredients,
                    }))
                  }}
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                >
                  <option value="">Select prepared item...</option>
                  {inventoryItems.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.baseUnit})
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold">
                  Mode
                  <select
                    value={batchForm.mode}
                    onChange={(e) => setBatchForm((f) => ({ ...f, mode: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                  >
                    <option value="SIMPLE">Simple Production</option>
                    <option value="RECIPE">Recipe-Based</option>
                  </select>
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Status
                  <select
                    value={batchForm.status}
                    onChange={(e) => setBatchForm((f) => ({ ...f, status: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                  >
                    <option value="COMPLETED">Complete &amp; Add Stock</option>
                    <option value="DRAFT">Save Draft</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold">
                  Produced Yield *
                  <input
                    type="number"
                    min="0.001"
                    step="any"
                    required
                    value={batchForm.producedQty}
                    onChange={(e) => setBatchForm((f) => ({ ...f, producedQty: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Unit
                  <select
                    value={batchForm.unit}
                    onChange={(e) => setBatchForm((f) => ({ ...f, unit: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold">
                  Total Cost (PKR, optional)
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={batchForm.manualTotalCost}
                    onChange={(e) =>
                      setBatchForm((f) => ({ ...f, manualTotalCost: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold">
                  Expiry Date (optional)
                  <input
                    type="date"
                    value={batchForm.expiryDate}
                    onChange={(e) => setBatchForm((f) => ({ ...f, expiryDate: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12px]"
                  />
                </label>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Save Batch'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Production Recipe Modal */}
      {recipeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setRecipeModalOpen(false)}
        >
          <form
            onSubmit={handleSaveRecipe}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h2 className="text-[16px] font-bold">Configure Production Recipe</h2>
              <button type="button" onClick={() => setRecipeModalOpen(false)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              <label className="block text-[11.5px] font-semibold">
                Output Prepared Item *
                <select
                  required
                  value={recipeForm.outputInventoryItemId}
                  onChange={(e) => {
                    const inv = invMap.get(e.target.value)
                    setRecipeForm((f) => ({
                      ...f,
                      outputInventoryItemId: e.target.value,
                      name: inv ? `${inv.name} Batch` : f.name,
                      outputUnit: inv?.baseUnit || f.outputUnit,
                    }))
                  }}
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                >
                  <option value="">Select output item...</option>
                  {inventoryItems.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.baseUnit})
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  required
                  placeholder="Expected Yield"
                  value={recipeForm.expectedYield}
                  onChange={(e) =>
                    setRecipeForm((f) => ({ ...f, expectedYield: e.target.value }))
                  }
                  className="rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12px]"
                />
                <select
                  value={recipeForm.outputUnit}
                  onChange={(e) => setRecipeForm((f) => ({ ...f, outputUnit: e.target.value }))}
                  className="rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-1.5 text-[12px]"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2 rounded-xl bg-[#f8faf8] p-3">
                <p className="text-[11.5px] font-bold text-[#0d4d1e]">Raw Ingredients</p>
                {recipeForm.items.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <select
                      required
                      value={row.inventoryItemId}
                      onChange={(e) => {
                        const inv = invMap.get(e.target.value)
                        setRecipeForm((f) => ({
                          ...f,
                          items: f.items.map((r, i) =>
                            i === idx
                              ? { ...r, inventoryItemId: e.target.value, unit: inv?.baseUnit || r.unit }
                              : r
                          ),
                        }))
                      }}
                      className="col-span-6 rounded-lg border border-[#dfe6e1] bg-white px-2 py-1.5 text-[12px]"
                    >
                      <option value="">Select ingredient...</option>
                      {inventoryItems.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.baseUnit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      required
                      value={row.quantity}
                      onChange={(e) =>
                        setRecipeForm((f) => ({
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
                        setRecipeForm((f) => ({
                          ...f,
                          items: f.items.map((r, i) =>
                            i === idx ? { ...r, unit: e.target.value } : r
                          ),
                        }))
                      }
                      className="col-span-3 rounded-lg border border-[#dfe6e1] bg-white px-1.5 py-1.5 text-[11px]"
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setRecipeForm((f) => ({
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
                    setRecipeForm((f) => ({
                      ...f,
                      items: [...f.items, { inventoryItemId: '', quantity: '100', unit: 'GRAM' }],
                    }))
                  }
                  className="text-[11.5px] font-semibold text-[#0d4d1e] hover:underline"
                >
                  + Add Ingredient
                </button>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setRecipeModalOpen(false)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Save Recipe'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Waste Modal */}
      {wasteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setWasteTarget(null)}
        >
          <form
            onSubmit={handleRecordWaste}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-[16px] font-bold">
              Record Wastage — {wasteTarget.batchNumber}
            </h3>
            <div className="mt-3 space-y-2.5">
              <input
                type="number"
                min="0.001"
                step="any"
                required
                placeholder={`Quantity (${wasteTarget.unit})`}
                value={wasteForm.quantity}
                onChange={(e) => setWasteForm((f) => ({ ...f, quantity: e.target.value }))}
                className="w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px]"
              />
              <input
                type="text"
                required
                placeholder="Reason (e.g. Spoiled, Spilled)"
                value={wasteForm.reason}
                onChange={(e) => setWasteForm((f) => ({ ...f, reason: e.target.value }))}
                className="w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px]"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWasteTarget(null)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#c62828] px-4 py-2 text-[12px] font-semibold text-white"
              >
                Record Waste
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
