import React from 'react'
import { X, Calendar, Receipt, CheckCircle2, Clock } from 'lucide-react'
import { formatNumber, formatPKR } from '../utils/formatters'

export default function DashboardModal({ modal, onClose, onApplyCustomRange }) {
  if (!modal) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#e6ede8] bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
          <h3 className="text-[16.5px] font-bold text-[#111827]">{modal.title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#6b7280] transition hover:bg-[#f3f6f4] hover:text-[#111827]"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Order Detail View */}
        {modal.type === 'order-detail' && modal.data && (
          <div className="mt-4 space-y-3 text-[13.5px]">
            <div className="flex items-center justify-between rounded-xl bg-[#f4f8f5] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <Receipt className="h-5 w-5 text-[#16742b]" />
                <div>
                  <p className="font-bold text-[#111827]">{modal.data.id}</p>
                  <p className="text-[11.5px] text-[#6b7280]">{modal.data.time}</p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold ${
                  modal.data.status === 'Completed'
                    ? 'bg-[#ddf3e1] text-[#156d29]'
                    : 'bg-[#fdf1cf] text-[#9b6a08]'
                }`}
              >
                {modal.data.status === 'Completed' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <Clock className="h-3.5 w-3.5" />
                )}
                {modal.data.status}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#edf2ee] p-3.5">
              <div>
                <p className="text-[11.5px] text-[#6b7280]">Customer</p>
                <p className="font-semibold text-[#111827]">{modal.data.customer}</p>
              </div>
              <div>
                <p className="text-[11.5px] text-[#6b7280]">Branch</p>
                <p className="font-semibold text-[#111827]">{modal.data.branch}</p>
              </div>
              <div>
                <p className="text-[11.5px] text-[#6b7280]">Items</p>
                <p className="font-semibold text-[#111827]">{modal.data.items}</p>
              </div>
              <div>
                <p className="text-[11.5px] text-[#6b7280]">Payment Method</p>
                <p className="font-semibold text-[#111827]">{modal.data.payment}</p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[13px] font-medium text-[#4b5563]">Total Amount</span>
              <span className="text-[19px] font-extrabold text-[#0f5a23]">
                {formatPKR(modal.data.amount)}
              </span>
            </div>
          </div>
        )}

        {/* All Orders View */}
        {modal.type === 'all-orders' && Array.isArray(modal.data) && (
          <div className="mt-4 max-h-80 overflow-y-auto">
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-[#edf2ee] text-[11px] font-semibold text-[#6b7280] uppercase">
                  <th className="py-2 pr-2">Order</th>
                  <th className="py-2 pr-2">Items</th>
                  <th className="py-2 pr-2">Customer</th>
                  <th className="py-2 pr-2 text-right">Amount</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f5f2]">
                {modal.data.map((order) => (
                  <tr key={order.id}>
                    <td className="py-2.5 pr-2 font-semibold text-[#111827]">{order.id}</td>
                    <td className="py-2.5 pr-2 text-[#374151]">{order.items}</td>
                    <td className="py-2.5 pr-2 text-[#4b5563]">{order.customer}</td>
                    <td className="py-2.5 pr-2 text-right font-semibold text-[#111827]">
                      {formatPKR(order.amount)}
                    </td>
                    <td className="py-2.5 text-right">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          order.status === 'Completed'
                            ? 'bg-[#ddf3e1] text-[#156d29]'
                            : 'bg-[#fdf1cf] text-[#9b6a08]'
                        }`}
                      >
                        {order.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* All Top Items View */}
        {modal.type === 'all-items' && Array.isArray(modal.data) && (
          <div className="mt-4 space-y-2.5">
            {modal.data.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-xl border border-[#edf2ee] p-2.5"
              >
                <span className="w-5 text-center text-[14px] font-bold text-[#1f2937]">
                  #{item.rank}
                </span>
                <img
                  src={item.image}
                  alt={item.name}
                  className="h-12 w-12 rounded-lg border border-[#eef2ef] object-contain p-0.5"
                />
                <div className="flex-1">
                  <p className="text-[13.5px] font-semibold text-[#111827]">{item.name}</p>
                  <p className="text-[11.5px] text-[#6b7280]">
                    {item.category} • {formatNumber(item.sold)} sold
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[13px] font-bold text-[#111827]">{formatPKR(item.price)}</p>
                  <p className="text-[11.5px] font-semibold text-[#16742b]">{item.percentage}% share</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Custom Date Range Picker */}
        {modal.type === 'custom-range' && (
          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              onApplyCustomRange?.()
              onClose()
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-[12.5px] font-medium text-[#374151]">
                Start Date
                <div className="relative mt-1">
                  <Calendar className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#6b7280]" />
                  <input
                    type="date"
                    defaultValue="2026-12-13"
                    className="w-full rounded-xl border border-[#dde5df] py-2 pr-3 pl-9 text-[13px] outline-none focus:border-[#1b7a2f]"
                  />
                </div>
              </label>
              <label className="block text-[12.5px] font-medium text-[#374151]">
                End Date
                <div className="relative mt-1">
                  <Calendar className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#6b7280]" />
                  <input
                    type="date"
                    defaultValue="2026-12-20"
                    className="w-full rounded-xl border border-[#dde5df] py-2 pr-3 pl-9 text-[13px] outline-none focus:border-[#1b7a2f]"
                  />
                </div>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-[#f3f6f4] px-4 py-2 text-[13px] font-semibold text-[#374151] hover:bg-[#e6ece7]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#14652a]"
              >
                Apply Range
              </button>
            </div>
          </form>
        )}

        {/* Quick Stats Summary */}
        {modal.type === 'quick-stats' && modal.data && (
          <div className="mt-4 grid grid-cols-2 gap-3 text-[13px]">
            <div className="rounded-xl bg-[#f8eff2] p-3.5">
              <p className="text-[#4b5563]">Today's Sales</p>
              <p className="mt-1 text-[18px] font-extrabold text-[#111827]">
                {formatPKR(modal.data.todaySales)}
              </p>
            </div>
            <div className="rounded-xl bg-[#eef3fa] p-3.5">
              <p className="text-[#4b5563]">Today's Orders</p>
              <p className="mt-1 text-[18px] font-extrabold text-[#111827]">
                {formatNumber(modal.data.todayOrders)}
              </p>
            </div>
            <div className="rounded-xl bg-[#edf6ef] p-3.5">
              <p className="text-[#4b5563]">New Customers</p>
              <p className="mt-1 text-[18px] font-extrabold text-[#111827]">
                {formatNumber(modal.data.newCustomers)}
              </p>
            </div>
            <div className="rounded-xl bg-[#f3eef9] p-3.5">
              <p className="text-[#4b5563]">Sales Growth</p>
              <p className="mt-1 text-[18px] font-extrabold text-[#111827]">
                {modal.data.salesGrowth}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
