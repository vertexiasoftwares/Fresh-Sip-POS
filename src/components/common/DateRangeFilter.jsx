import React from 'react'
import { Calendar } from 'lucide-react'

const OPTIONS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'custom', label: 'Custom' },
]

export function getDateBounds(range, customFrom = '', customTo = '') {
  const fmt = (d) => {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  const now = new Date()
  if (range === 'yesterday') {
    const y = new Date(now)
    y.setDate(now.getDate() - 1)
    const str = fmt(y)
    return { dateFrom: str, dateTo: str }
  }
  if (range === 'week') {
    const w = new Date(now)
    w.setDate(now.getDate() - 6)
    return { dateFrom: fmt(w), dateTo: fmt(now) }
  }
  if (range === 'month') {
    const m = new Date(now.getFullYear(), now.getMonth(), 1)
    return { dateFrom: fmt(m), dateTo: fmt(now) }
  }
  if (range === 'custom') {
    return { dateFrom: customFrom || fmt(now), dateTo: customTo || fmt(now) }
  }
  const today = fmt(now)
  return { dateFrom: today, dateTo: today }
}

export default function DateRangeFilter({
  range = 'today',
  onRangeChange,
  dateFrom = '',
  dateTo = '',
  onDateFromChange,
  onDateToChange,
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="flex items-center gap-1 rounded-xl border border-gray-200 bg-white p-1 shadow-xs">
        <Calendar className="ml-1.5 h-3.5 w-3.5 text-[#1b7a2f]" />
        {OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onRangeChange(opt.id)}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              range === opt.id
                ? 'bg-[#1b7a2f] text-white shadow-xs'
                : 'text-gray-600 hover:bg-[#edf7ef] hover:text-[#0f5621]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {range === 'custom' && (
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => onDateFromChange?.(e.target.value)}
            className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700"
          />
          <span className="text-xs text-gray-400">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => onDateToChange?.(e.target.value)}
            className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700"
          />
        </div>
      )}
    </div>
  )
}
