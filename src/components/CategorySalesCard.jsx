import React from 'react'
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts'
import { Box } from 'lucide-react'
import { formatNumber, formatPKR } from '../utils/formatters'

function CustomDonutTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null
  const item = payload[0].payload
  return (
    <div className="rounded-xl border border-[#e6ede8] bg-white px-3 py-1.5 text-[12px] shadow-md">
      <p className="font-semibold text-[#111827]">{item.name}</p>
      <p className="text-[#4b5563]">
        {formatPKR(item.amount)} ({item.value}%)
      </p>
    </div>
  )
}

export default function CategorySalesCard({ categories, totalSales }) {
  return (
    <div className="dashboard-card flex h-full flex-col p-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Box className="h-[18px] w-[18px] text-[#16742b]" strokeWidth={2.2} />
        <h2 className="text-[15.5px] font-bold tracking-tight text-[#111827]">Sales by Category</h2>
      </div>

      {/* Body: Donut + Legend */}
      <div className="mt-3 flex flex-1 flex-col items-center justify-between gap-3 sm:flex-row">
        {/* Donut Chart */}
        <div className="relative h-[138px] w-[138px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={categories}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={41}
                outerRadius={64}
                startAngle={90}
                endAngle={-270}
                paddingAngle={0.8}
                stroke="none"
              >
                {categories.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip content={<CustomDonutTooltip />} />
            </PieChart>
          </ResponsiveContainer>

          {/* Center Value */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[17px] leading-tight font-extrabold tracking-tight text-[#111827]">
              {formatNumber(totalSales)}
            </span>
            <span className="mt-0.5 text-[10px] font-medium text-[#4b5563]">Total Sales</span>
          </div>
        </div>

        {/* Legend */}
        <div className="flex w-full min-w-0 flex-1 flex-col gap-2.5">
          {categories.map((cat) => (
            <div
              key={cat.name}
              className="flex items-center justify-between gap-2 text-[12.5px] whitespace-nowrap"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: cat.color }}
                />
                <span className="font-medium text-[#1f2937]">{cat.name}</span>
              </div>
              <span className="shrink-0 font-bold text-[#111827]">{cat.value}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
