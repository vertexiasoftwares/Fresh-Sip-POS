import React from 'react'
import { ShoppingCart, ClipboardList, Users, TrendingUp } from 'lucide-react'
import { formatNumber, formatPKR } from '../utils/formatters'

export default function KpiCards({ kpis }) {
  const cards = [
    {
      id: 'sales',
      title: kpis.totalSales.label || 'Net Sales',
      displayValue: formatPKR(kpis.totalSales.value),
      change: kpis.totalSales.change,
      icon: ShoppingCart,
      iconColor: 'text-[#1b7a2f]',
      iconBg: 'bg-[#edf7ef]',
    },
    {
      id: 'orders',
      title: kpis.totalOrders.label || 'Total Orders',
      displayValue: formatNumber(kpis.totalOrders.value),
      change: kpis.totalOrders.change,
      icon: ClipboardList,
      iconColor: 'text-[#156d29]',
      iconBg: 'bg-[#d9f0de]',
    },
    {
      id: 'customers',
      title: kpis.totalCustomers.label || 'Customer Credit',
      displayValue: formatPKR(kpis.totalCustomers.value),
      change: kpis.totalCustomers.change,
      icon: Users,
      iconColor: 'text-[#0f5621]',
      iconBg: 'bg-[#edf7ef]',
    },
    {
      id: 'profit',
      title: kpis.totalProfit.label || 'Gross Profit',
      displayValue: formatPKR(kpis.totalProfit.value),
      change: kpis.totalProfit.change,
      icon: TrendingUp,
      iconColor: 'text-[#0a421a]',
      iconBg: 'bg-[#d9f0de]',
    },
  ]

  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon
        return (
          <div
            key={card.id}
            className="relative flex h-32 flex-col justify-between overflow-hidden rounded-xl border border-gray-100 bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
          >
            <div className="z-10 flex items-start justify-between">
              <div className="min-w-0">
                <p className="mb-1 text-xs font-semibold tracking-wide text-gray-500 uppercase">
                  {card.title}
                </p>
                <h3 className="truncate text-2xl font-bold tracking-tight text-gray-900">
                  {card.displayValue}
                </h3>
              </div>
              <div className={`rounded-lg p-2.5 ${card.iconBg}`}>
                <Icon className={`h-5 w-5 ${card.iconColor}`} strokeWidth={2.2} />
              </div>
            </div>

            <p className="z-10 mt-2 text-xs font-medium text-gray-500">{card.change}</p>

            {/* Pharmacy POS style subtle corner circle decoration */}
            <div
              className={`pointer-events-none absolute -right-4 -bottom-4 h-20 w-20 rounded-full opacity-25 ${card.iconBg}`}
            />
          </div>
        )
      })}
    </section>
  )
}
