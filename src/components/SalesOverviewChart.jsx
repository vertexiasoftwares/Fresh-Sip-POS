import React from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { formatPKR } from '../utils/formatters'

function SignalBarsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="2" y="11" width="3.5" height="7" rx="1.4" fill="#167c2c" />
      <rect x="7.8" y="7" width="3.5" height="11" rx="1.4" fill="#167c2c" />
      <rect x="13.6" y="3" width="3.5" height="15" rx="1.4" fill="#126323" />
    </svg>
  )
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null
  return (
    <div className="rounded-xl border border-[#e6ede8] bg-white px-4 py-2 text-center shadow-[0_10px_24px_-8px_rgba(10,66,26,0.2)]">
      <p className="text-[14px] font-bold text-[#111827] tabular-nums">
        {formatPKR(payload[0].value)}
      </p>
      <p className="text-[11px] font-medium text-[#6b7280]">{label}</p>
    </div>
  )
}

function formatYAxisTick(value) {
  if (value === 0) return '0'
  if (value >= 1000) return `${Math.round(value / 1000)}k`
  return String(value)
}

export default function SalesOverviewChart({ data = [] }) {
  return (
    <div className="dashboard-card flex h-full flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <SignalBarsIcon />
          <h2 className="text-[16px] font-bold tracking-tight text-[#111827]">Sales Overview</h2>
        </div>
        <span className="text-xs font-medium text-gray-400">Daily Revenue Trend</span>
      </div>

      <div className="relative mt-4 h-[235px] w-full">
        {data.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-xl bg-[#f8faf8] text-xs font-medium text-gray-400">
            No sales recorded in this period.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={235}>
            <BarChart data={data} margin={{ top: 12, right: 16, left: -8, bottom: 2 }}>
              <CartesianGrid vertical={false} stroke="#edf2ee" strokeDasharray="3 3" />
              <XAxis
                dataKey="label"
                axisLine={{ stroke: '#e6ede8' }}
                tickLine={false}
                tick={{ fill: '#374151', fontSize: 12, fontWeight: 500 }}
                dy={6}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tickFormatter={formatYAxisTick}
                tick={{ fill: '#374151', fontSize: 12, fontWeight: 500 }}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(27, 122, 47, 0.08)' }} />
              <Bar dataKey="value" fill="#1b7a2f" radius={[6, 6, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
