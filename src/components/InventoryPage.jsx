import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Box,
  Download,
  Plus,
  Leaf,
  AlertTriangle,
  LayoutGrid,
  CupSoda,
  Pencil,
  Clock,
  ArrowRight,
  ArrowLeft,
  ArrowUpDown,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'
import { exportToExcel, exportToPdf } from '../utils/exportUtils'

const UNITS = ['PIECE', 'GRAM', 'KILOGRAM', 'MILLILITRE', 'LITRE']
const ITEM_TYPES = [
  { value: 'INGREDIENT', label: 'Ingredient' },
  { value: 'PACKAGED_PRODUCT', label: 'Packaged Product' },
  { value: 'PACKAGING', label: 'Packaging' },
  { value: 'OTHER', label: 'Other' },
]

function Sparkline({ id, points, stroke = '#268337' }) {
  const width = 120
  const height = 40
  const max = Math.max(...points, 1)
  const min = Math.min(...points, 0)
  const range = Math.max(max - min, 1)

  const coords = points.map((val, idx) => {
    const x = (idx / Math.max(points.length - 1, 1)) * width
    const y = height - 4 - ((val - min) / range) * (height - 10)
    return { x, y }
  })

  let linePath = `M ${coords[0].x},${coords[0].y}`
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1]
    const curr = coords[i]
    const cx = (prev.x + curr.x) / 2
    linePath += ` C ${cx},${prev.y} ${cx},${curr.y} ${curr.x},${curr.y}`
  }
  const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="pointer-events-none h-10 w-[46%] overflow-visible"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`inv-spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#inv-spark-${id})`} />
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.72"
      />
    </svg>
  )
}

export default function InventoryPage({ searchQuery = '', onNotify }) {
  const { user } = useAuth()
  const canEdit =
    user?.role === 'OWNER' || user?.role === 'MANAGER' || user?.role === 'STOCK_STAFF'

  const [items, setItems] = useState([])
  const [movements, setMovements] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('all')
  const [currentPage, setCurrentPage] = useState(1)

  const [itemModal, setItemModal] = useState(null)
  const [itemForm, setItemForm] = useState({
    name: '',
    category: 'Syrup',
    itemType: 'INGREDIENT',
    baseUnit: 'MILLILITRE',
    openingStock: '0',
    unitCost: '',
    lowStockThreshold: '0',
    expiryDate: '',
  })

  const [moveModal, setMoveModal] = useState(null)
  const [moveForm, setMoveForm] = useState({
    type: 'RECEIVING',
    quantity: '',
    unit: 'MILLILITRE',
    unitCost: '',
    note: '',
  })
  const [saving, setSaving] = useState(false)

  const pageSize = 8

  const loadInventory = useCallback(async () => {
    setLoading(true)
    try {
      const [itemsRes, movRes] = await Promise.all([
        apiFetch('/api/inventory/items'),
        apiFetch('/api/inventory/movements?limit=25'),
      ])
      setItems(itemsRes.items || [])
      setMovements(movRes.movements || [])
    } catch (err) {
      onNotify?.(err.message || 'Failed to load inventory.')
    } finally {
      setLoading(false)
    }
  }, [onNotify])

  useEffect(() => {
    loadInventory()
  }, [loadInventory, user?.activeBranchId])

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return items.filter((item) => {
      const matchesTab =
        activeTab === 'all' ||
        (activeTab === 'ingredients' && item.itemType === 'INGREDIENT') ||
        (activeTab === 'packaged' &&
          (item.itemType === 'PACKAGED_PRODUCT' || item.itemType === 'PACKAGING')) ||
        (activeTab === 'low' && item.isLowStock)
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      return matchesTab && matchesQuery
    })
  }, [items, activeTab, searchQuery])

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const paginatedItems = filteredItems.slice((safePage - 1) * pageSize, safePage * pageSize)

  const lowStockItems = useMemo(() => items.filter((i) => i.isLowStock), [items])

  const openCreateModal = () => {
    setItemForm({
      name: '',
      category: 'Syrup',
      itemType: 'INGREDIENT',
      baseUnit: 'MILLILITRE',
      openingStock: '0',
      unitCost: '',
      lowStockThreshold: '100',
      expiryDate: '',
    })
    setItemModal({ mode: 'create' })
  }

  const openEditModal = (item) => {
    setItemForm({
      name: item.name,
      category: item.category,
      itemType: item.itemType,
      baseUnit: item.baseUnit,
      openingStock: String(item.currentStock),
      unitCost: item.unitCost !== null && item.unitCost !== undefined ? String(item.unitCost) : '',
      lowStockThreshold: String(item.lowStockThreshold),
      expiryDate: item.expiryDate ? item.expiryDate.slice(0, 10) : '',
    })
    setItemModal({ mode: 'edit', item })
  }

  const openMoveModal = (item) => {
    setMoveForm({
      type: 'RECEIVING',
      quantity: '',
      unit: item.baseUnit,
      unitCost: item.unitCost !== null && item.unitCost !== undefined ? String(item.unitCost) : '',
      note: '',
    })
    setMoveModal(item)
  }

  const handleSaveItem = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (itemModal.mode === 'create') {
        await apiFetch('/api/inventory/items', {
          method: 'POST',
          body: {
            name: itemForm.name.trim(),
            category: itemForm.category.trim(),
            itemType: itemForm.itemType,
            baseUnit: itemForm.baseUnit,
            openingStock: Number(itemForm.openingStock) || 0,
            unitCost: itemForm.unitCost !== '' ? Number(itemForm.unitCost) : null,
            lowStockThreshold: Number(itemForm.lowStockThreshold) || 0,
            expiryDate: itemForm.expiryDate
              ? new Date(itemForm.expiryDate).toISOString()
              : null,
          },
        })
        onNotify?.(`Added "${itemForm.name.trim()}" to inventory.`)
      } else {
        await apiFetch(`/api/inventory/items/${itemModal.item.id}`, {
          method: 'PATCH',
          body: {
            name: itemForm.name.trim(),
            category: itemForm.category.trim(),
            itemType: itemForm.itemType,
            unitCost: itemForm.unitCost !== '' ? Number(itemForm.unitCost) : null,
            lowStockThreshold: Number(itemForm.lowStockThreshold) || 0,
            expiryDate: itemForm.expiryDate
              ? new Date(itemForm.expiryDate).toISOString()
              : null,
          },
        })
        onNotify?.(`Updated "${itemForm.name.trim()}".`)
      }
      setItemModal(null)
      await loadInventory()
    } catch (err) {
      onNotify?.(err.message || 'Failed to save inventory item.')
    } finally {
      setSaving(false)
    }
  }

  const handleRecordMovement = async (e) => {
    e.preventDefault()
    if (!moveModal) return
    setSaving(true)
    try {
      await apiFetch(`/api/inventory/items/${moveModal.id}/movements`, {
        method: 'POST',
        body: {
          type: moveForm.type,
          quantity: Number(moveForm.quantity),
          unit: moveForm.unit,
          unitCost: moveForm.unitCost !== '' ? Number(moveForm.unitCost) : undefined,
          note: moveForm.note.trim() || undefined,
        },
      })
      onNotify?.(`Stock movement recorded for ${moveModal.name}.`)
      setMoveModal(null)
      await loadInventory()
    } catch (err) {
      onNotify?.(err.message || 'Failed to record stock movement.')
    } finally {
      setSaving(false)
    }
  }

  const getInventoryRows = () =>
    items.map((i) => ({
      Item: i.name,
      Category: i.category,
      Type: i.itemType,
      Stock: i.currentStock,
      Unit: i.baseUnit,
      MinThreshold: i.lowStockThreshold,
      UnitCost: i.unitCost ?? 'Unknown',
      Status: i.isLowStock ? 'Low Stock' : 'In Stock',
    }))

  const handleExportExcel = () => {
    exportToExcel('fresh-sip-inventory.xlsx', getInventoryRows(), 'Inventory')
    onNotify?.('Inventory exported as Excel (.xlsx).')
  }

  const handleExportPdf = () => {
    exportToPdf({
      title: 'Fresh Sip — Inventory Report',
      subtitle: 'Current stock balances & thresholds',
      columns: [
        { key: 'Item', label: 'Item' },
        { key: 'Category', label: 'Category' },
        { key: 'Type', label: 'Type' },
        { key: 'Stock', label: 'Stock' },
        { key: 'Unit', label: 'Unit' },
        { key: 'UnitCost', label: 'Unit Cost' },
        { key: 'Status', label: 'Status' },
      ],
      rows: getInventoryRows(),
    })
  }

  const kpiCards = [
    {
      id: 'total',
      title: 'Total Inventory Items',
      value: items.length,
      sub: 'Branch tracked',
      icon: Box,
      points: [10, 14, 16, 18, 22, 26],
    },
    {
      id: 'ingredients',
      title: 'Ingredients',
      value: items.filter((i) => i.itemType === 'INGREDIENT').length,
      sub: 'Raw materials',
      icon: Leaf,
      points: [8, 10, 12, 14, 15, 18],
    },
    {
      id: 'low',
      title: 'Low Stock Alerts',
      value: lowStockItems.length,
      sub: 'Needs restock',
      icon: AlertTriangle,
      warn: lowStockItems.length > 0,
      points: [4, 5, 3, 6, 4, lowStockItems.length],
    },
    {
      id: 'movements',
      title: 'Recent Movements',
      value: movements.length,
      sub: 'Audit trail',
      icon: ArrowUpDown,
      points: [6, 10, 12, 18, 22, movements.length],
    },
  ]

  return (
    <div className="w-full flex-1 space-y-4 px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Box className="h-8 w-8 text-[#0f5a23]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-[#111827]">
              Inventory Management
            </h1>
            <p className="text-[12px] font-medium text-[#4b5563]">
              Track raw ingredients, packaged stock, and movement history
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#0f5621] shadow-xs hover:bg-[#edf7ef]"
          >
            <Download className="h-4 w-4" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#0f5621] shadow-xs hover:bg-[#edf7ef]"
          >
            <Download className="h-4 w-4" />
            <span>PDF</span>
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d4d1e] px-4 py-2 text-[13px] font-semibold text-white shadow-[0_8px_18px_-8px_rgba(13,77,30,0.65)] hover:bg-[#14652a]"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} />
              <span>Add Item</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon
          return (
            <div
              key={card.id}
              className="kpi-card relative flex min-h-[100px] items-start overflow-hidden px-4 pt-3.5 pb-3"
            >
              <div
                className={`mr-3.5 mt-1 flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full text-white ${
                  card.warn ? 'bg-[#d97706]' : 'bg-[#126825]'
                }`}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={2.3} />
              </div>
              <div className="relative z-10 min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium text-[#1f2937]">{card.title}</p>
                <p className="mt-0.5 text-[24px] leading-tight font-extrabold text-[#111827]">
                  {card.value}
                </p>
                <p className="mt-1 text-[11.5px] font-semibold text-[#4b5563]">{card.sub}</p>
              </div>
              <div className="pointer-events-none absolute right-0 bottom-0 left-20 flex justify-end">
                <Sparkline id={card.id} points={card.points} stroke="#268337" />
              </div>
            </div>
          )
        })}
      </section>

      {/* Main Content */}
      <section className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <div className="dashboard-card flex min-w-0 flex-1 flex-col p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: `All Items (${items.length})`, icon: LayoutGrid },
              { id: 'ingredients', label: 'Ingredients', icon: Leaf },
              { id: 'packaged', label: 'Packaged & Packaging', icon: CupSoda },
              { id: 'low', label: `Low Stock (${lowStockItems.length})`, icon: AlertTriangle },
            ].map((tab) => {
              const Icon = tab.icon
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id)
                    setCurrentPage(1)
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition ${
                    active
                      ? 'border-[#126825] bg-[#126825] text-white'
                      : 'border-[#e6ede8] bg-[#f8faf8] text-[#1f2937] hover:bg-[#edf3ee]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full table-auto border-collapse text-left">
              <thead>
                <tr className="border-b border-[#edf2ee] text-[11px] font-bold text-[#1f2937]">
                  <th className="py-2.5 pr-2">Item</th>
                  <th className="py-2.5 pr-2">Category</th>
                  <th className="py-2.5 pr-2">Stock</th>
                  <th className="py-2.5 pr-2">Unit Cost</th>
                  <th className="py-2.5 pr-2">Status</th>
                  {canEdit && <th className="py-2.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff3f0]">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[13px] text-[#6b7280]">
                      Loading inventory...
                    </td>
                  </tr>
                ) : paginatedItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[13px] text-[#6b7280]">
                      No inventory items found for this branch.
                    </td>
                  </tr>
                ) : (
                  paginatedItems.map((item) => (
                    <tr key={item.id} className="h-[48px] transition hover:bg-[#f7faf8]">
                      <td className="py-1.5 pr-2">
                        <p className="text-[12.5px] font-semibold text-[#111827]">{item.name}</p>
                        <p className="text-[10px] text-[#6b7280]">{item.itemType}</p>
                      </td>
                      <td className="py-1.5 pr-2 text-[12px] text-[#374151]">{item.category}</td>
                      <td className="py-1.5 pr-2 text-[12px] font-semibold text-[#111827]">
                        {item.currentStock} {item.baseUnit}
                      </td>
                      <td className="py-1.5 pr-2 text-[12px] text-[#374151]">
                        {item.unitCost !== null ? formatPKR(item.unitCost) : '—'}
                      </td>
                      <td className="py-1.5 pr-2">
                        {item.isLowStock ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#fff1d9] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#b86e0c]">
                            Low Stock
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#ddf3e1] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#156d29]">
                            In Stock
                          </span>
                        )}
                      </td>
                      {canEdit && (
                        <td className="py-1.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openMoveModal(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#cfe2d3] bg-[#eff8f1] px-2 py-1 text-[11px] font-semibold text-[#0f5a23] hover:bg-[#dff1e3]"
                            >
                              <ArrowUpDown className="h-3 w-3" />
                              <span>Stock</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white text-[#1f2937] hover:bg-[#f2f7f3]"
                              aria-label="Edit item"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#edf2ee] pt-3">
            <p className="text-[12px] text-[#4b5563]">
              Page {safePage} of {totalPages} ({filteredItems.length} items)
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e3eae5] bg-white disabled:opacity-40"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e3eae5] bg-white disabled:opacity-40"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Right: Stock Movement History */}
        <aside className="flex w-full shrink-0 flex-col gap-4 xl:w-[330px]">
          <div className="dashboard-card p-4">
            <div className="flex items-center gap-2 border-b border-[#edf2ee] pb-2.5">
              <Clock className="h-[18px] w-[18px] text-[#0f5a23]" />
              <h2 className="text-[15px] font-bold text-[#111827]">Stock Movement History</h2>
            </div>
            <div className="mt-3 max-h-[420px] divide-y divide-[#eff3f0] overflow-y-auto">
              {movements.length === 0 ? (
                <p className="py-6 text-center text-[12px] text-[#6b7280]">
                  No stock movements recorded yet.
                </p>
              ) : (
                movements.map((m) => (
                  <div key={m.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[12px] font-semibold text-[#111827]">
                        {m.itemName}
                      </p>
                      <span
                        className={`text-[11.5px] font-bold ${
                          m.normalizedDelta >= 0 ? 'text-[#156d29]' : 'text-[#c62828]'
                        }`}
                      >
                        {m.normalizedDelta >= 0 ? `+${m.normalizedDelta}` : m.normalizedDelta}{' '}
                        {m.baseUnit}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-[#6b7280]">
                      {m.type} • Bal: {m.balanceAfter} {m.baseUnit}
                      {m.note ? ` • ${m.note}` : ''}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </section>

      {/* Add/Edit Item Modal */}
      {itemModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setItemModal(null)}
        >
          <form
            onSubmit={handleSaveItem}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#e6ede8] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h2 className="text-[16px] font-bold text-[#111827]">
                {itemModal.mode === 'create' ? 'Add Inventory Item' : 'Edit Inventory Item'}
              </h2>
              <button
                type="button"
                onClick={() => setItemModal(null)}
                className="rounded-lg p-1 text-[#6b7280]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 space-y-3">
              <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                Item Name *
                <input
                  type="text"
                  required
                  value={itemForm.name}
                  onChange={(e) => setItemForm((f) => ({ ...f, name: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px]"
                />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Category *
                  <input
                    type="text"
                    required
                    value={itemForm.category}
                    onChange={(e) => setItemForm((f) => ({ ...f, category: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Type
                  <select
                    value={itemForm.itemType}
                    onChange={(e) => setItemForm((f) => ({ ...f, itemType: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px]"
                  >
                    {ITEM_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Base Unit
                  <select
                    disabled={itemModal.mode === 'edit'}
                    value={itemForm.baseUnit}
                    onChange={(e) => setItemForm((f) => ({ ...f, baseUnit: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px] disabled:bg-[#f3f6f4]"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </label>
                {itemModal.mode === 'create' && (
                  <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                    Opening Stock
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={itemForm.openingStock}
                      onChange={(e) =>
                        setItemForm((f) => ({ ...f, openingStock: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px]"
                    />
                  </label>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Unit Cost (PKR / {itemForm.baseUnit})
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={itemForm.unitCost}
                    onChange={(e) => setItemForm((f) => ({ ...f, unitCost: e.target.value }))}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Low Stock Threshold
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={itemForm.lowStockThreshold}
                    onChange={(e) =>
                      setItemForm((f) => ({ ...f, lowStockThreshold: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px]"
                  />
                </label>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setItemModal(null)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Save Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Movement Modal */}
      {moveModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setMoveModal(null)}
        >
          <form
            onSubmit={handleRecordMovement}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#e6ede8] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h2 className="text-[16px] font-bold text-[#111827]">
                Stock Movement — {moveModal.name}
              </h2>
              <button
                type="button"
                onClick={() => setMoveModal(null)}
                className="rounded-lg p-1 text-[#6b7280]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 space-y-3">
              <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                Movement Type
                <select
                  value={moveForm.type}
                  onChange={(e) => setMoveForm((f) => ({ ...f, type: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-3 py-2 text-[12.5px]"
                >
                  <option value="RECEIVING">Stock Receiving (+)</option>
                  <option value="ADJUSTMENT">Manual Adjustment (+/-)</option>
                  <option value="WASTE">Damaged / Waste (-)</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Quantity *
                  <input
                    type="number"
                    step="any"
                    required
                    value={moveForm.quantity}
                    onChange={(e) => setMoveForm((f) => ({ ...f, quantity: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Unit
                  <select
                    value={moveForm.unit}
                    onChange={(e) => setMoveForm((f) => ({ ...f, unit: e.target.value }))}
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
              <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                Note
                <input
                  type="text"
                  value={moveForm.note}
                  onChange={(e) => setMoveForm((f) => ({ ...f, note: e.target.value }))}
                  placeholder="Optional reason or batch note"
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px]"
                />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setMoveModal(null)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {saving ? 'Recording...' : 'Record Movement'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
