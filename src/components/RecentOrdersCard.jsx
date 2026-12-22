import React from 'react'
import { FileText, ArrowRight } from 'lucide-react'
import { formatPKR } from '../utils/formatters'

export default function RecentOrdersCard({ orders, onSelectOrder, onViewAll }) {
  const visibleOrders = orders.slice(0, 4)

  return (
    <div className="dashboard-card flex h-full flex-col p-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="h-[18px] w-[18px] text-[#16742b]" strokeWidth={2.2} />
          <h2 className="text-[15.5px] font-bold tracking-tight text-[#111827]">Recent Orders</h2>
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

      {/* Table */}
      <div className="mt-3 flex-1 overflow-x-auto">
        {visibleOrders.length === 0 ? (
          <div className="flex h-36 items-center justify-center rounded-xl bg-[#f7faf8] text-[13px] text-[#6b7280]">
            No orders match your search.
          </div>
        ) : (
          <table className="w-full table-auto border-collapse text-left">
            <tbody className="divide-y divide-[#eff3f0]">
              {visibleOrders.map((order) => {
                const isCompleted = order.status === 'Completed'
                return (
                  <tr
                    key={order.id}
                    onClick={() => onSelectOrder?.(order)}
                    className="cursor-pointer transition hover:bg-[#f6faf7]"
                  >
                    <td className="py-2.5 pr-1.5 text-[11.5px] font-semibold whitespace-nowrap text-[#111827]">
                      {order.id}
                    </td>
                    <td className="py-2.5 pr-1.5 text-[11.5px] font-medium whitespace-nowrap text-[#1f2937]">
                      {order.items}
                    </td>
                    <td className="py-2.5 pr-1.5 text-right text-[11.5px] font-semibold whitespace-nowrap text-[#111827]">
                      {formatPKR(order.amount)}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                          isCompleted
                            ? 'bg-[#ddf3e1] text-[#156d29]'
                            : 'bg-[#fdf1cf] text-[#9b6a08]'
                        }`}
                      >
                        {order.status}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
