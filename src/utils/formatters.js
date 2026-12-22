/**
 * Currency and number formatting helpers for Fresh Sips POS (PKR).
 */

export function formatPKR(amount) {
  const num = Number(amount) || 0
  return `PKR ${num.toLocaleString('en-PK')}`
}

export function formatNumber(value) {
  const num = Number(value) || 0
  return num.toLocaleString('en-PK')
}

export function exportDashboardCSV({ branchName, rangeLabel, kpis, orders }) {
  const lines = [
    ['Fresh Sips POS & Management System — Dashboard Report'],
    [`Branch: ${branchName}`, `Period: ${rangeLabel}`, `Exported: ${new Date().toLocaleString()}`],
    [],
    ['KPI Metric', 'Value', 'Change'],
    ['Total Sales', formatPKR(kpis.totalSales.value), `${kpis.totalSales.change}`],
    ['Total Orders', kpis.totalOrders.value, `${kpis.totalOrders.change}`],
    ['Total Customers', kpis.totalCustomers.value, `${kpis.totalCustomers.change}`],
    ['Total Profit', formatPKR(kpis.totalProfit.value), `${kpis.totalProfit.change}`],
    [],
    ['Order ID', 'Items', 'Customer', 'Time', 'Amount', 'Status'],
    ...orders.map((order) => [
      order.id,
      order.items,
      order.customer,
      order.time,
      formatPKR(order.amount),
      order.status,
    ]),
  ]

  const csvContent = lines
    .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n')

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `fresh-sips-${branchName.toLowerCase().replace(/\s+/g, '-')}-${rangeLabel.toLowerCase().replace(/\s+/g, '-')}.csv`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
