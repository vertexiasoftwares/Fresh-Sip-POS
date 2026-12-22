import React from 'react'
import { Trophy, ArrowRight } from 'lucide-react'
import { formatNumber } from '../utils/formatters'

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
      <div className="mt-4 flex flex-1 flex-col justify-between gap-3.5">
        {items.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-xl bg-[#f7faf8] py-10 text-[13px] text-[#6b7280]">
            No items match your search.
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="group flex items-center gap-3 rounded-xl p-1 transition hover:bg-[#f6faf7]"
            >
              {/* Rank */}
              <span className="w-4 shrink-0 text-center text-[15px] font-bold text-[#1f2937]">
                {item.rank}
              </span>

              {/* Product Image */}
              <div className="flex h-[54px] w-[54px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#eef2ef] bg-white p-0.5 shadow-[0_2px_8px_-4px_rgba(0,0,0,0.08)]">
                <img
                  src={item.image}
                  alt={item.name}
                  className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-105"
                />
              </div>

              {/* Name, Sold Count & Progress Bar */}
              <div className="min-w-0 flex-1">
                <div className="flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#111827]">
                      {item.name}
                    </p>
                    <p className="text-[11.5px] font-medium text-[#6b7280]">
                      {formatNumber(item.sold)} sold
                    </p>
                  </div>
                  <span className="shrink-0 text-[15px] font-bold text-[#111827]">
                    {item.percentage}%
                  </span>
                </div>

                <div className="mt-1.5 h-[5px] w-full overflow-hidden rounded-full bg-[#e6ece7]">
                  <div
                    className="h-full rounded-full bg-[#1a8231] transition-all duration-500"
                    style={{ width: `${Math.min(100, item.percentage * 2.2)}%` }}
                  />
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
