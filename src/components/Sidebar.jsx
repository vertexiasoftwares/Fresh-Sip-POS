import React, { useState } from 'react'
import {
  Home,
  ShoppingCart,
  ClipboardList,
  Box,
  Users,
  BarChart3,
  User,
  Settings,
  X,
  CupSoda,
  Truck,
  PackagePlus,
  Receipt,
  FlaskConical,
  Lock,
  Unlock,
  Bell,
} from 'lucide-react'

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'pos', label: 'POS', icon: ShoppingCart },
  { id: 'shifts', label: 'Cash Shifts', icon: Receipt },
  { id: 'orders', label: 'Orders', icon: ClipboardList },
  { id: 'products', label: 'Products', icon: CupSoda },
  { id: 'inventory', label: 'Inventory', icon: Box },
  { id: 'production', label: 'Production', icon: FlaskConical },
  { id: 'suppliers', label: 'Suppliers', icon: Truck },
  { id: 'purchases', label: 'Purchases', icon: PackagePlus },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'staff', label: 'Staff', icon: User },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
]

export default function Sidebar({
  activeNav = 'dashboard',
  onSelectNav,
  isOpen,
  onClose,
  shopName = 'Fresh Sip',
  tagline = 'Soda & Ice Cream Shop',
  logoUrl = null,
  userRole = 'OWNER',
  productionEnabled = true,
}) {
  const [isHovered, setIsHovered] = useState(false)
  const [isLocked, setIsLocked] = useState(() => localStorage.getItem('sidebarLocked') !== 'false')

  const expanded = isOpen || isLocked || isHovered
  const canManage = userRole === 'OWNER' || userRole === 'MANAGER'
  const canStock = canManage || userRole === 'STOCK_STAFF'

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.id === 'production' && !productionEnabled) return false
    if (item.id === 'staff' || item.id === 'settings' || item.id === 'expenses') return canManage
    if (item.id === 'suppliers' || item.id === 'purchases' || item.id === 'production') return canStock
    return true
  })

  const toggleLock = (e) => {
    e.stopPropagation()
    const next = !isLocked
    localStorage.setItem('sidebarLocked', String(next))
    setIsLocked(next)
  }

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        style={{ willChange: 'width' }}
        className={`sidebar-gradient fixed inset-y-0 left-0 z-50 flex h-full shrink-0 flex-col overflow-hidden text-white shadow-xl transition-all duration-300 ease-in-out lg:static ${
          expanded ? 'w-60' : 'w-20'
        } ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 rounded-lg p-1.5 text-white/80 hover:bg-white/10 lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Side-by-side Brand Header matching Pharmacy POS */}
        <div className="flex shrink-0 items-center gap-3 overflow-hidden border-b border-white/10 px-3.5 py-4">
          <div
            className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/25 bg-white shadow-sm transition-all duration-300 ${
              expanded ? 'h-10 w-10 p-1' : 'mx-auto h-10 w-10 p-1'
            }`}
          >
            <img
              src={logoUrl || '/pos-logo-new.png'}
              alt={`${shopName} logo`}
              className="h-full w-full object-contain"
            />
          </div>

          <div
            className={`min-w-0 flex-1 transition-all duration-300 origin-left ${
              expanded ? 'w-auto translate-x-0 opacity-100' : 'w-0 -translate-x-4 opacity-0'
            }`}
          >
            <h1 className="truncate text-[16px] leading-tight font-bold tracking-tight text-white">
              {shopName}
            </h1>
            <p className="truncate text-[10.5px] font-medium text-white/75">{tagline}</p>
          </div>

          {expanded && (
            <button
              type="button"
              onClick={toggleLock}
              title={isLocked ? 'Auto-collapse sidebar' : 'Lock sidebar open'}
              className="hidden shrink-0 rounded-lg p-1.5 text-white/75 transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
            >
              {isLocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </button>
          )}
        </div>

        {/* Navigation Links with Pharmacy POS hover/active motion */}
        <nav className="scrollbar-hidden flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-label="Main navigation">
          {visibleNavItems.map((item) => {
            const Icon = item.icon
            const isActive = item.id === activeNav
            return (
              <button
                key={item.id}
                type="button"
                title={!expanded ? item.label : undefined}
                onClick={() => {
                  onSelectNav(item.id)
                  onClose?.()
                }}
                className={`group flex items-center overflow-hidden rounded-xl text-left text-[13.5px] font-medium transition-all duration-200 ${
                  expanded ? 'w-full gap-3 px-3.5 py-2.5' : 'mx-auto h-11 w-11 justify-center px-0'
                } ${
                  isActive
                    ? 'bg-[#268337] text-white shadow-[0_6px_16px_-6px_rgba(0,0,0,0.4)]'
                    : 'text-white/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                    isActive ? 'text-white' : 'text-white/85'
                  }`}
                  strokeWidth={2}
                />
                {expanded && (
                  <span className="truncate whitespace-nowrap transition-opacity duration-200">
                    {item.label}
                  </span>
                )}
              </button>
            )
          })}
        </nav>
      </aside>
    </>
  )
}
