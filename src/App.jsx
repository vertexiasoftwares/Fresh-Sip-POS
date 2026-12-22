import React, { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import Sidebar from './components/Sidebar'
import Header from './components/Header'
import KpiCards from './components/KpiCards'
import SalesOverviewChart from './components/SalesOverviewChart'
import TopSellingItems from './components/TopSellingItems'
import QuickStatsCard from './components/QuickStatsCard'
import CategorySalesCard from './components/CategorySalesCard'
import RecentOrdersCard from './components/RecentOrdersCard'
import DashboardModal from './components/DashboardModal'
import PosPage from './components/PosPage'
import OrdersPage from './components/OrdersPage'
import ProductsPage from './components/ProductsPage'
import InventoryPage from './components/InventoryPage'
import ProductionPage from './components/ProductionPage'
import SuppliersPage from './components/SuppliersPage'
import PurchasesPage from './components/PurchasesPage'
import ExpensesPage from './components/ExpensesPage'
import CustomersPage from './components/CustomersPage'
import ReportsPage from './components/ReportsPage'
import StaffPage from './components/StaffPage'
import SettingsPage from './components/SettingsPage'
import LoginPage from './components/LoginPage'
import SetupPage from './components/SetupPage'
import LicenseActivationPage from './components/LicenseActivationPage'
import DesktopShell from './components/layout/DesktopShell'
import CashDrawerPage from './components/CashDrawerPage'
import NotificationsPage from './components/NotificationsPage'
import DateRangeFilter, { getDateBounds } from './components/common/DateRangeFilter'
import { resolveProductImage } from './utils/productImage'
import { useAuth } from './context/AuthContext'
import { apiFetch } from './lib/api'
import { BRANCHES, INITIAL_NOTIFICATIONS } from './data/mockDashboardData'
import { exportDashboardCSV } from './utils/formatters'

function DashboardBarsIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="2" y="15" width="6" height="11" rx="2" fill="#1b7f30" />
      <rect x="11" y="9" width="6" height="17" rx="2" fill="#146b28" />
      <rect x="20" y="3" width="6" height="23" rx="2" fill="#0d4d1e" />
    </svg>
  )
}

export default function App() {
  const {
    loading,
    backendOffline,
    needsSetup,
    license,
    licenseEnforced,
    user,
    business,
    branches,
    logout,
    selectBranch,
    refreshAuth,
  } = useAuth()
  const [activeNav, setActiveNav] = useState('dashboard')
  const [authView, setAuthView] = useState('auto') // 'auto' | 'activate'
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [selectedRange, setSelectedRange] = useState('today')
  const [dashDateFrom, setDashDateFrom] = useState('')
  const [dashDateTo, setDashDateTo] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS)
  const [modal, setModal] = useState(null)
  const [toast, setToast] = useState(null)

  const effectiveBranches = branches.length > 0 ? branches : BRANCHES
  const selectedBranchId =
    user?.activeBranchId || business?.activeBranchId || effectiveBranches[0]?.id || 'main'

  const [liveDash, setLiveDash] = useState(null)

  useEffect(() => {
    if (!user || activeNav !== 'dashboard') return
    if (selectedRange === 'custom' && (!dashDateFrom || !dashDateTo)) return
    let active = true
    const qs = new URLSearchParams({ range: selectedRange })
    if (selectedRange === 'custom') {
      const bounds = getDateBounds('custom', dashDateFrom, dashDateTo)
      qs.set('dateFrom', bounds.dateFrom)
      qs.set('dateTo', bounds.dateTo)
    }
    apiFetch(`/api/reports/dashboard?${qs.toString()}`)
      .then((res) => {
        if (active) setLiveDash(res)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [user, activeNav, selectedBranchId, selectedRange, dashDateFrom, dashDateTo])

  const dashboard = useMemo(() => {
    const k = liveDash?.kpis || {}
    return {
      rangeLabel: liveDash?.rangeLabel || 'Today',
      kpis: {
        totalSales: { label: 'Net Sales', value: k.netSales ?? 0, change: `${k.orderCount ?? 0} orders`, sparkline: [0, 0, 0, 0] },
        totalOrders: { label: 'Total Orders', value: k.orderCount ?? 0, change: `Avg ${k.averageOrderValue ?? 0}`, sparkline: [0, 0, 0, 0] },
        totalCustomers: { label: 'Customer Credit', value: k.customerOutstanding ?? 0, change: 'Udhaar Receivable', sparkline: [0, 0, 0, 0] },
        totalProfit: { label: 'Gross Profit', value: k.grossProfit ?? 0, change: `${liveDash?.lowStock?.length ?? 0} low stock`, sparkline: [0, 0, 0, 0] },
      },
      salesOverview: (liveDash?.salesTrend || []).map((t) => ({
        label: t.date,
        value: t.sales,
      })),
      yDomain: [0, 'auto'],
      yTicks: undefined,
      defaultHighlight: null,
      topSellingItems: (liveDash?.topProducts || []).map((p, idx) => ({
        id: `tp-${idx}`,
        name: p.name,
        category: `${p.qty} sold`,
        revenue: p.revenue,
        sales: p.qty,
        image: resolveProductImage({ name: p.name }),
      })),
      quickStats: [
        { label: 'Gross Sales', value: `PKR ${k.grossSales ?? 0}` },
        { label: 'Discounts + Refunds', value: `PKR ${(k.discounts ?? 0) + (k.refunds ?? 0)}` },
        { label: 'Supplier Payable', value: `PKR ${k.supplierOutstanding ?? 0}` },
        ...(k.netOperatingProfit !== undefined
          ? [{ label: 'Net Operating Profit', value: `PKR ${k.netOperatingProfit}` }]
          : []),
      ],
      categorySales: (liveDash?.paymentBreakdown || []).map((pm, idx) => ({
        name: pm.method,
        value: pm.amount,
        amount: pm.amount,
        color: ['#1b7a2f', '#268337', '#0f5621', '#4ca660'][idx % 4],
      })),
      recentOrders: (liveDash?.recentOrders || []).map((o) => ({
        id: o.orderNumber,
        items: o.customerName,
        customer: o.customerName,
        total: o.total,
        status: o.status,
      })),
    }
  }, [liveDash])

  const selectedBranch = useMemo(
    () => effectiveBranches.find((b) => b.id === selectedBranchId) ?? effectiveBranches[0],
    [effectiveBranches, selectedBranchId]
  )

  React.useEffect(() => {
    if (business?.name) {
      document.title = `${business.name} — Vertexia POS`
    }
  }, [business?.name])

  const showToast = (message) => {
    setToast(message)
    window.clearTimeout(window.__freshSipsToastTimer)
    window.__freshSipsToastTimer = window.setTimeout(() => setToast(null), 2600)
  }

  const handleSelectNav = (navId) => {
    const canManage = user?.role === 'OWNER' || user?.role === 'MANAGER'
    if ((navId === 'staff' || navId === 'settings') && !canManage) {
      showToast('Access restricted to Owner or Manager.')
      return
    }
    setActiveNav(navId)
    setSearchQuery('')
  }

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })))
    showToast('All notifications marked as read.')
  }

  const handleExportReport = () => {
    exportDashboardCSV({
      branchName: selectedBranch.name,
      rangeLabel: dashboard.rangeLabel,
      kpis: dashboard.kpis,
      orders: dashboard.recentOrders,
    })
    showToast(`Exported report for ${selectedBranch.name} (${dashboard.rangeLabel}).`)
  }

  const filteredTopItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return dashboard.topSellingItems
    return dashboard.topSellingItems.filter(
      (item) =>
        item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q)
    )
  }, [dashboard.topSellingItems, searchQuery])

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return dashboard.recentOrders
    return dashboard.recentOrders.filter(
      (order) =>
        order.id.toLowerCase().includes(q) ||
        order.items.toLowerCase().includes(q) ||
        order.customer.toLowerCase().includes(q) ||
        order.status.toLowerCase().includes(q)
    )
  }, [dashboard.recentOrders, searchQuery])

  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key !== 'Escape') return
      window.dispatchEvent(new Event('vertexia-escape'))
      const backdrops = Array.from(document.querySelectorAll('div.fixed.inset-0')).filter((el) => {
        const style = window.getComputedStyle(el)
        return style.display !== 'none' && style.visibility !== 'hidden' && !el.classList.contains('lg:hidden')
      })
      const topModal = backdrops.at(-1)
      if (topModal) {
        topModal.click()
      }
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [])

  if (loading) {
    return (
      <DesktopShell shopName={business?.name || 'Fresh Sip'} logoUrl={business?.logoUrl || null}>
        <div className="h-full w-full bg-[#f4f7f5]" />
      </DesktopShell>
    )
  }

  if (backendOffline) {
    return (
      <DesktopShell shopName={business?.name || 'Fresh Sip'} logoUrl={business?.logoUrl || null}>
        <div className="flex h-full w-full items-center justify-center bg-[#f4f7f5] p-4">
          <div className="max-w-md rounded-2xl border border-[#f5c2c2] bg-white p-6 text-center shadow-sm">
            <h2 className="text-[18px] font-bold text-[#991b1b]">Local Server Unavailable</h2>
            <p className="mt-1.5 text-[13px] text-[#4b5563]">
              Vertexia POS cannot reach the local backend service. Please wait a moment or restart the application.
            </p>
            <button
              type="button"
              onClick={refreshAuth}
              className="mt-4 rounded-xl bg-[#0d4d1e] px-4 py-2 text-[13px] font-semibold text-white"
            >
              Retry Connection
            </button>
          </div>
        </div>
      </DesktopShell>
    )
  }

  if (needsSetup || authView === 'register') {
    return (
      <DesktopShell shopName="Fresh Sip" logoUrl={null}>
        <SetupPage onBackToLogin={!needsSetup ? () => setAuthView('auto') : undefined} />
      </DesktopShell>
    )
  }

  if ((licenseEnforced && !license?.accessAllowed) || authView === 'activate') {
    return (
      <DesktopShell shopName={business?.name || 'Fresh Sip'} logoUrl={business?.logoUrl || null}>
        <LicenseActivationPage onBackToLogin={() => setAuthView('auto')} />
      </DesktopShell>
    )
  }

  if (!user) {
    return (
      <DesktopShell shopName={business?.name || 'Fresh Sip'} logoUrl={business?.logoUrl || null}>
        <LoginPage
          onOpenActivation={() => setAuthView('activate')}
          onOpenRegister={() => setAuthView('register')}
        />
      </DesktopShell>
    )
  }

  return (
    <DesktopShell shopName={business?.name || 'Fresh Sip'} logoUrl={business?.logoUrl || null}>
    <div className="flex h-full w-full overflow-hidden bg-[#f4f7f5]">
      {/* Left Navigation Sidebar */}
      <Sidebar
        activeNav={activeNav}
        onSelectNav={handleSelectNav}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        shopName={business?.name || 'Fresh Sip'}
        tagline={business?.tagline || 'Soda & Ice Cream Shop'}
        logoUrl={business?.logoUrl || null}
        userRole={user.role}
        productionEnabled={business?.productionEnabled !== false}
      />

      {/* Main Content Area */}
      <div className="ambient-bg flex h-full min-w-0 flex-1 flex-col overflow-y-auto">
        <Header
          shopName={business?.name || 'Fresh Sip'}
          pageTitle={activeNav}
          user={user}
          onLogout={logout}
          onOpenSettings={() => handleSelectNav('settings')}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          hideSearch={activeNav === 'dashboard'}
          searchPlaceholder={
            activeNav === 'pos'
              ? 'Search products...'
              : activeNav === 'orders'
                ? 'Search orders...'
                : activeNav === 'products'
                  ? 'Search products...'
                  : activeNav === 'inventory'
                    ? 'Search inventory...'
                  : activeNav === 'customers'
                    ? 'Search customers...'
                    : activeNav === 'reports'
                      ? 'Search reports...'
                      : activeNav === 'staff'
                        ? 'Search staff...'
                        : activeNav === 'settings'
                          ? 'Search settings...'
                          : 'Search anything...'
          }
          notifications={notifications}
          onMarkAllRead={handleMarkAllRead}
          onOpenNotifications={() => handleSelectNav('notifications')}
          onMenuClick={() => setSidebarOpen(true)}
        />

        {activeNav === 'pos' ? (
          <PosPage
            searchQuery={searchQuery}
            branchName={selectedBranch.name}
            onNotify={showToast}
          />
        ) : activeNav === 'shifts' ? (
          <CashDrawerPage onNotify={showToast} />
        ) : activeNav === 'orders' ? (
          <OrdersPage searchQuery={searchQuery} onNotify={showToast} />
        ) : activeNav === 'products' ? (
          <ProductsPage searchQuery={searchQuery} onNotify={showToast} />
        ) : activeNav === 'inventory' ? (
          <InventoryPage searchQuery={searchQuery} onNotify={showToast} />
        ) : activeNav === 'production' ? (
          <ProductionPage searchQuery={searchQuery} onNotify={showToast} />
        ) : activeNav === 'suppliers' ? (
          <SuppliersPage searchQuery={searchQuery} onNotify={showToast} />
        ) : activeNav === 'purchases' ? (
          <PurchasesPage searchQuery={searchQuery} onNotify={showToast} />
        ) : activeNav === 'expenses' ? (
          <ExpensesPage searchQuery={searchQuery} onNotify={showToast} />
        ) : activeNav === 'customers' ? (
          <CustomersPage searchQuery={searchQuery} onNotify={showToast} />
        ) : activeNav === 'reports' ? (
          <ReportsPage searchQuery={searchQuery} onNotify={showToast} />
        ) : activeNav === 'staff' ? (
          <StaffPage searchQuery={searchQuery} onNotify={showToast} />
        ) : activeNav === 'notifications' ? (
          <NotificationsPage
            notifications={notifications}
            onMarkAllRead={handleMarkAllRead}
            onNotify={showToast}
          />
        ) : activeNav === 'settings' ? (
          <SettingsPage searchQuery={searchQuery} onNotify={showToast} />
        ) : (
        <main className="w-full flex-1 space-y-4 px-4 pt-3 pb-6 sm:px-6 lg:px-7">
          {/* Page Title Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <DashboardBarsIcon />
              <div>
                <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-[#111827]">
                  Dashboard
                </h1>
                <p className="text-[12.5px] font-medium text-[#4b5563]">
                  Here&apos;s what&apos;s happening at your shop today
                </p>
              </div>
            </div>
            <DateRangeFilter
              range={selectedRange}
              onRangeChange={setSelectedRange}
              dateFrom={dashDateFrom}
              onDateFromChange={setDashDateFrom}
              dateTo={dashDateTo}
              onDateToChange={setDashDateTo}
            />
          </div>

          {/* KPI Summary Cards */}
          <KpiCards kpis={dashboard.kpis} />

          {/* Middle Section: Sales Overview + Top Selling Items */}
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <SalesOverviewChart
                data={dashboard.salesOverview}
                selectedRange={selectedRange}
                onSelectRange={setSelectedRange}
                onOpenCustomRange={() =>
                  setModal({
                    type: 'custom-range',
                    title: 'Select Custom Date Range',
                  })
                }
                yDomain={dashboard.yDomain}
                yTicks={dashboard.yTicks}
                defaultHighlight={dashboard.defaultHighlight}
              />
            </div>

            <div className="xl:col-span-4">
              <TopSellingItems
                items={filteredTopItems}
                onViewAll={() =>
                  setModal({
                    type: 'all-items',
                    title: `Top Selling Items — ${selectedBranch.name}`,
                    data: dashboard.topSellingItems,
                  })
                }
              />
            </div>
          </section>

          {/* Bottom Section: Quick Stats + Sales by Category + Recent Orders */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <QuickStatsCard
                stats={dashboard.quickStats}
                onViewAll={() =>
                  setModal({
                    type: 'quick-stats',
                    title: `Quick Stats — ${selectedBranch.name}`,
                    data: dashboard.quickStats,
                  })
                }
              />
            </div>

            <div className="lg:col-span-4">
              <CategorySalesCard
                categories={dashboard.categorySales}
                totalSales={dashboard.kpis.totalSales.value}
              />
            </div>

            <div className="lg:col-span-4">
              <RecentOrdersCard
                orders={filteredOrders}
                onSelectOrder={(order) =>
                  setModal({
                    type: 'order-detail',
                    title: 'Order Details',
                    data: order,
                  })
                }
                onViewAll={() =>
                  setModal({
                    type: 'all-orders',
                    title: `Recent Orders — ${selectedBranch.name}`,
                    data: dashboard.recentOrders,
                  })
                }
              />
            </div>
          </section>
        </main>
        )}
      </div>

      {/* Interactive Modal */}
      <DashboardModal
        modal={modal}
        onClose={() => setModal(null)}
        onApplyCustomRange={() => {
          setSelectedRange('custom')
          showToast('Applied custom date range filter.')
        }}
      />

      {/* Lightweight Toast Notification */}
      {toast && (
        <div className="fixed right-5 bottom-12 z-[200] rounded-xl bg-[#0d4d1e] px-4 py-2.5 text-[13px] font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
    </DesktopShell>
  )
}
