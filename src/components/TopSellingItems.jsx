import React from 'react'
import {
  Trophy,
  ArrowRight,
  CupSoda,
  IceCream,
  GlassWater,
  Cake,
  Coffee,
  Package,
} from 'lucide-react'
import { formatNumber } from '../utils/formatters'

function getItemIcon(item) {
  const hint = `${item.moduleKey || ''} ${item.category || ''} ${item.name || ''}`.toLowerCase()
  if (hint.includes('ice') || hint.includes('vanilla') || hint.includes('chocolate') || hint.includes('scoop')) {
    return IceCream
  }
  if (hint.includes('shake') || hint.includes('milk')) {
    return Coffee
  }
  if (hint.includes('juice') || hint.includes('mango') || hint.includes('orange') || hint.includes('apple')) {
    return GlassWater
  }
  if (hint.includes('dessert') || hint.includes('cake') || hint.includes('brownie') || hint.includes('waffle')) {
    return Cake
  }
  if (hint.includes('soda') || hint.includes('lime') || hint.includes('cola') || hint.includes('mint')) {
    return CupSoda
  }
  return Package
}

export default function TopSellingItems({ items, onViewAll }) {
  return (
    <div className="dashboard-card flex h-full flex-col p-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Trophy className="h-[19px] w-[19px] text-[#16742b]" strokeWidth={2.2} />
          <h2 className="text-[16.5px] font-bold tracking-tight text-[#111827]">
            Top Selling Items
          </h2>
        </div>
        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1f2937] transition hover:text-[#16742b]"
        >
          <span>View All</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Item List */}
      <div className="mt-4 flex flex-1 flex-col justify-start gap-2.5">
        {items.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-xl bg-[#f7faf8] py-10 text-[13px] text-[#6b7280]">
            No items match your search.
          </div>
        ) : (
          items.map((item, idx) => {
            const Icon = getItemIcon(item)
            const pct = Number.isFinite(Number(item.percentage)) ? Number(item.percentage) : 0
            return (
              <div
                key={item.id}
                className="group flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-[#f6faf7]"
              >
                {/* Rank */}
                <span className="w-5 shrink-0 text-center text-[13.5px] font-bold text-[#1f2937] tabular-nums">
                  {item.rank ?? idx + 1}
                </span>

                {/* Compact Category Icon */}
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#dfece2] bg-[#eef7f0] text-[#16742b]">
                  <Icon className="h-4.5 w-4.5" strokeWidth={2.1} />
                </div>

                {/* Name, Sold Count & Progress Bar */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-[#111827]">
                        {item.name}
                      </p>
                      <p className="text-[11.5px] font-medium text-[#6b7280] tabular-nums">
                        {formatNumber(item.sold || 0)} sold
                      </p>
                    </div>
                    <span className="shrink-0 text-[13.5px] font-bold text-[#111827] tabular-nums">
                      {pct}%
                    </span>
                  </div>

                  <div className="mt-1.5 h-[5px] w-full overflow-hidden rounded-full bg-[#e6ece7]">
                    <div
                      className="h-full rounded-full bg-[#1a8231] transition-all duration-500"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
