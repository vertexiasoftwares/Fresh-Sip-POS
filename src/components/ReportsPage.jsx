import React, { useCallback, useEffect, useState } from 'react'
import {
  BarChart3,
  Download,
  Printer,
  TrendingUp,
  Box,
  Briefcase,
  ShoppingCart,
} from 'lucide-react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'
import { exportToExcel, exportToPdf } from '../utils/exportUtils'
import DateRangeFilter from './common/DateRangeFilter'

export default function ReportsPage({ onNotify }) {
  const { user, business, branches } = useAuth()
  const canSeeBusiness = user?.role === 'OWNER' || user?.role === 'MANAGER'

  const [tab, setTab] = useState('sales')
  const [range, setRange] = useState('today')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [loading, setLoading] = useState(true)

  const [dashboardData, setDashboardData] = useState(null)
  const [salesData, setSalesData] = useState(null)
  const [invData, setInvData] = useState(null)
  const [bizData, setBizData] = useState(null)

  const activeBranch =
    branches.find((b) => b.id === user?.activeBranchId) || branches[0] || null

  const loadReports = useCallback(async () => {
    setLoading(true)
    try {
      const qs = new URLSearchParams({ range })
      if (range === 'custom' && dateFrom && dateTo) {
        qs.set('dateFrom', dateFrom)
        qs.set('dateTo', dateTo)
      }
      const qStr = qs.toString()
      const [dRes, sRes, iRes, bRes] = await Promise.all([
        apiFetch(`/api/reports/dashboard?${qStr}`),
        apiFetch(`/api/reports/sales?${qStr}`),
        apiFetch(`/api/reports/inventory-production?${qStr}`),
        canSeeBusiness ? apiFetch(`/api/reports/business?${qStr}`) : Promise.resolve(null),
      ])
      setDashboardData(dRes)
      setSalesData(sRes)
      setInvData(iRes)
      setBizData(bRes)
    } catch (err) {
      onNotify?.(err.message || 'Failed to load reports.')
    } finally {
      setLoading(false)
    }
  }, [range, dateFrom, dateTo, canSeeBusiness, onNotify])

  useEffect(() => {
    if (range !== 'custom' || (dateFrom && dateTo)) {
      loadReports()
    }
  }, [loadReports, range, dateFrom, dateTo, user?.activeBranchId])

  const getExportRows = () => {
    if (!dashboardData) return []
    const rows = [
      { Metric: 'Gross Sales (PKR)', Value: dashboardData.kpis.grossSales },
      { Metric: 'Discounts (PKR)', Value: dashboardData.kpis.discounts },
      { Metric: 'Refunds (PKR)', Value: dashboardData.kpis.refunds },
      { Metric: 'Net Sales ex-Tax (PKR)', Value: dashboardData.kpis.netSales },
      { Metric: 'Taxes Collected (PKR)', Value: dashboardData.kpis.taxesCollected },
      { Metric: 'Completed Orders', Value: dashboardData.kpis.orderCount },
    ]
    if (canSeeBusiness) {
      rows.push(
        { Metric: 'COGS (PKR)', Value: dashboardData.kpis.cogs },
        { Metric: 'Gross Profit (PKR)', Value: dashboardData.kpis.grossProfit },
        { Metric: 'Operating Expenses (PKR)', Value: dashboardData.kpis.operatingExpenses },
        { Metric: 'Net Operating Profit (PKR)', Value: dashboardData.kpis.netOperatingProfit }
      )
    }
    return rows
  }

  const handleExportExcel = () => {
    const rows = getExportRows()
    if (!rows.length) return
    exportToExcel(`vertexia-${tab}-report.xlsx`, rows, tab.toUpperCase())
    onNotify?.('Report exported as Excel (.xlsx).')
  }

  const handleExportPdf = () => {
    const rows = getExportRows()
    if (!rows.length) return
    exportToPdf({
      title: `${business?.name || 'Fresh Sip'} — ${tab.toUpperCase()} Report`,
      subtitle: `Range: ${dashboardData?.rangeLabel || range}`,
      columns: [
        { key: 'Metric', label: 'Metric' },
        { key: 'Value', label: 'Value' },
      ],
      rows,
    })
  }

  return (
    <div className="w-full flex-1 space-y-4 px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <BarChart3 className="h-8 w-8 text-[#0f5a23]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-[#111827]">
              Reports &amp; Analytics
            </h1>
            <p className="text-[12px] font-medium text-[#4b5563]">
              Operational management reports • Timezone: {dashboardData?.timeZone || 'Asia/Karachi'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DateRangeFilter
            range={range}
            onRangeChange={setRange}
            dateFrom={dateFrom}
            onDateFromChange={setDateFrom}
            dateTo={dateTo}
            onDateToChange={setDateTo}
          />
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe6e1] bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#0f5621] hover:bg-[#edf7ef]"
          >
            <Download className="h-4 w-4" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d4d1e] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#14652a]"
          >
            <Printer className="h-4 w-4" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Report Print Header */}
      <div className="hidden print:block border-b pb-2 mb-2">
        <h2 className="text-lg font-bold">{business?.name || 'Vertexia POS'}</h2>
        <p className="text-xs">
          Branch: {activeBranch?.name} • Range: {dashboardData?.rangeLabel} • Generated:{' '}
          {new Date().toLocaleString()}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 print:hidden">
        {[
          { id: 'sales', label: 'Sales Reports', icon: ShoppingCart },
          { id: 'inventory', label: 'Inventory & Production', icon: Box },
          ...(canSeeBusiness
            ? [{ id: 'business', label: 'Business & P&L', icon: Briefcase }]
            : []),
        ].map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-[12.5px] font-semibold ${
                tab === t.id
                  ? 'border-[#126825] bg-[#126825] text-white'
                  : 'border-[#e6ede8] bg-white text-[#1f2937]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{t.label}</span>
            </button>
          )
        })}
      </div>

      {loading ? (
        <div className="dashboard-card p-10 text-center text-[13px] text-[#6b7280]">
          Loading report data...
        </div>
      ) : tab === 'sales' && dashboardData && salesData ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="dashboard-card p-4">
              <p className="text-[11.5px] text-[#6b7280]">Gross Sales</p>
              <p className="text-[20px] font-extrabold">{formatPKR(dashboardData.kpis.grossSales)}</p>
            </div>
            <div className="dashboard-card p-4">
              <p className="text-[11.5px] text-[#6b7280]">Net Sales (ex-Tax)</p>
              <p className="text-[20px] font-extrabold text-[#0d4d1e]">
                {formatPKR(dashboardData.kpis.netSales)}
              </p>
            </div>
            <div className="dashboard-card p-4">
              <p className="text-[11.5px] text-[#6b7280]">Discounts &amp; Refunds</p>
              <p className="text-[20px] font-extrabold text-[#c62828]">
                {formatPKR(dashboardData.kpis.discounts + dashboardData.kpis.refunds)}
              </p>
            </div>
            <div className="dashboard-card p-4">
              <p className="text-[11.5px] text-[#6b7280]">Orders / AOV</p>
              <p className="text-[20px] font-extrabold">
                {dashboardData.kpis.orderCount} ({formatPKR(dashboardData.kpis.averageOrderValue)})
              </p>
            </div>
          </div>

          <div className="dashboard-card p-4">
            <h3 className="flex items-center gap-2 text-[14px] font-bold">
              <TrendingUp className="h-4 w-4 text-[#0f5a23]" />
              <span>Sales Trend ({dashboardData.rangeLabel})</span>
            </h3>
            <div className="mt-3 h-60 w-full">
              {dashboardData.salesTrend.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl bg-[#f8faf8] text-xs font-medium text-gray-400">
                  No sales recorded in this period.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={235}>
                  <BarChart data={dashboardData.salesTrend} margin={{ top: 10, right: 16, left: -8, bottom: 2 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#e5ece7" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#374151' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#374151' }} tickLine={false} axisLine={false} />
                    <Tooltip cursor={{ fill: 'rgba(27, 122, 47, 0.08)' }} />
                    <Bar dataKey="sales" fill="#1b7a2f" radius={[6, 6, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="dashboard-card p-4">
              <h3 className="text-[14px] font-bold">Product-Wise Sales</h3>
              <div className="mt-2 divide-y divide-[#eff3f0] text-[12px]">
                {salesData.byProduct.map((p) => (
                  <div key={p.name} className="flex justify-between py-1.5">
                    <span>
                      {p.name} ({p.qty})
                    </span>
                    <span className="font-bold">{formatPKR(p.revenue)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="dashboard-card p-4">
              <h3 className="text-[14px] font-bold">Payment &amp; Cashier Breakdown</h3>
              <div className="mt-2 divide-y divide-[#eff3f0] text-[12px]">
                {salesData.byPaymentMethod.map((pm) => (
                  <div key={pm.method} className="flex justify-between py-1.5">
                    <span>{pm.method}</span>
                    <span className="font-bold">{formatPKR(pm.amount)}</span>
                  </div>
                ))}
                {salesData.byCashier.map((c) => (
                  <div key={c.name} className="flex justify-between py-1.5 text-[#4b5563]">
                    <span>
                      Cashier: {c.name} ({c.orders} orders)
                    </span>
                    <span className="font-semibold">{formatPKR(c.total)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : tab === 'inventory' && invData ? (
        <div className="space-y-4">
          <div className="dashboard-card p-4">
            <h3 className="text-[14px] font-bold">
              Current Stock &amp; Valuation:{' '}
              {invData.totalValuation !== null
                ? formatPKR(invData.totalValuation)
                : 'Incomplete (missing unit costs)'}
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead>
                  <tr className="border-b border-[#edf2ee] font-bold">
                    <th className="py-2">Item</th>
                    <th className="py-2">Balance</th>
                    <th className="py-2">Unit Cost</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eff3f0]">
                  {invData.stock.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 font-semibold">{i.name}</td>
                      <td className="py-1.5">
                        {i.currentStock} {i.baseUnit}
                      </td>
                      <td className="py-1.5">
                        {i.unitCost !== null ? formatPKR(i.unitCost) : 'Unknown'}
                      </td>
                      <td className="py-1.5">{i.isLowStock ? 'Low Stock' : 'OK'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="dashboard-card p-4">
            <h3 className="text-[14px] font-bold">Production Batches</h3>
            <div className="mt-2 divide-y divide-[#eff3f0] text-[12px]">
              {invData.batches.map((b) => (
                <div key={b.id} className="flex justify-between py-1.5">
                  <span>
                    {b.batchNumber} ({b.status}) • Produced: {b.producedQty} {b.unit}
                  </span>
                  <span className="font-semibold">
                    Rem: {b.remainingQty} {b.unit} • Waste: {b.wastedQty} {b.unit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : tab === 'business' && bizData && dashboardData ? (
        <div className="space-y-4">
          <div className="dashboard-card p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-[#0d4d1e]">
                Operational Profit &amp; Loss ({dashboardData.rangeLabel})
              </h3>
              {!dashboardData.kpis.costDataComplete && (
                <span className="rounded-full bg-[#fff1d9] px-3 py-0.5 text-[11px] font-semibold text-[#b86e0c]">
                  Incomplete Cost Data ({dashboardData.kpis.incompleteCostItemsCount} items)
                </span>
              )}
            </div>
            <div className="mt-3 space-y-1.5 text-[13px]">
              <div className="flex justify-between">
                <span>Net Sales (excluding tax &amp; refunds)</span>
                <span className="font-bold">{formatPKR(dashboardData.kpis.netSales)}</span>
              </div>
              <div className="flex justify-between text-[#4b5563]">
                <span>Cost of Goods Sold (Historical Snapshots)</span>
                <span>-{formatPKR(dashboardData.kpis.cogs)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Gross Profit</span>
                <span>{formatPKR(dashboardData.kpis.grossProfit)}</span>
              </div>
              <div className="flex justify-between text-[#4b5563]">
                <span>Operating Expenses</span>
                <span>-{formatPKR(dashboardData.kpis.operatingExpenses)}</span>
              </div>
              <div className="flex justify-between border-t border-[#edf2ee] pt-2 text-[15px] font-extrabold text-[#0d4d1e]">
                <span>Net Operating Profit</span>
                <span>{formatPKR(dashboardData.kpis.netOperatingProfit)}</span>
              </div>
            </div>
            <p className="mt-2 text-[10.5px] text-[#6b7280]">
              Note: This is an operational management report, not a complete statutory accounting statement.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="dashboard-card p-4 text-[12px]">
              <h3 className="text-[14px] font-bold">Expenses by Category</h3>
              <div className="mt-2 divide-y divide-[#eff3f0]">
                {bizData.expensesByCategory.map((e) => (
                  <div key={e.category} className="flex justify-between py-1.5">
                    <span>{e.category}</span>
                    <span className="font-bold">{formatPKR(e.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="dashboard-card p-4 text-[12px]">
              <h3 className="text-[14px] font-bold">Cash Flow Summary (Non-Double-Counted)</h3>
              <div className="mt-2 space-y-1.5">
                <div className="flex justify-between">
                  <span>Completed Purchases</span>
                  <span className="font-bold">{formatPKR(bizData.totals.purchasesTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Supplier Payments</span>
                  <span className="font-bold">
                    {formatPKR(bizData.totals.supplierPaymentsTotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Customer Credit Repayments</span>
                  <span className="font-bold text-[#156d29]">
                    {formatPKR(bizData.totals.customerRepaymentsTotal)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
