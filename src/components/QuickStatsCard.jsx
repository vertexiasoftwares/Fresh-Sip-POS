import React from 'react'
import { Zap, ArrowRight, CupSoda, ShoppingCart, Users, TrendingUp } from 'lucide-react'
import { formatNumber, formatPKR } from '../utils/formatters'

export default function QuickStatsCard({ stats, onViewAll }) {
  const tiles = [
    {
      id: 'today-sales',
      label: "Today's Sales",
      value: formatPKR(stats.todaySales),
      bg: 'bg-[#f8eff2]',
      iconColor: 'text-[#e11d64]',
      icon: CupSoda,
    },
    {
      id: 'today-orders',
      label: "Today's Orders",
      value: formatNumber(stats.todayOrders),
      bg: 'bg-[#eef3fa]',
      iconColor: 'text-[#1d6fe0]',
      icon: ShoppingCart,
    },
    {
      id: 'new-customers',
      label: 'New Customers',
      value: formatNumber(stats.newCustomers),
      bg: 'bg-[#edf6ef]',
      iconColor: 'text-[#0f5a23]',
      icon: Users,
    },
    {
      id: 'sales-growth',
      label: 'Sales Growth',
      value: stats.salesGrowth,
      bg: 'bg-[#f3eef9]',
      iconColor: 'text-[#7e22ce]',
      icon: TrendingUp,
    },
  ]

  return (
    <div className="dashboard-card flex h-full flex-col p-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Zap className="h-[18px] w-[18px] fill-[#1b7a2f] text-[#1b7a2f]" />
          <h2 className="text-[15.5px] font-bold tracking-tight text-[#111827]">Quick Stats</h2>
        </div>
        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold text-[#1f2937] transition hover:text-[#16742b]"
        >
          <span>View All</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 2x2 Grid */}
      <div className="mt-3.5 grid flex-1 grid-cols-2 gap-2.5">
        {tiles.map((tile) => {
          const Icon = tile.icon
          return (
            <div
              key={tile.id}
              className={`flex min-w-0 items-center gap-2 rounded-2xl px-2.5 py-3 transition hover:scale-[1.01] ${tile.bg}`}
            >
              <div className={`flex h-7 w-7 shrink-0 items-center justify-center ${tile.iconColor}`}>
                <Icon className="h-[22px] w-[22px]" strokeWidth={2.2} />
              </div>
              <div className="min-w-0">
                <p className="whitespace-nowrap text-[10.5px] leading-tight font-medium text-[#374151]">
                  {tile.label}
                </p>
                <p className="mt-0.5 whitespace-nowrap text-[13.5px] leading-tight font-extrabold tracking-tight text-[#111827]">
                  {tile.value}
                </p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
