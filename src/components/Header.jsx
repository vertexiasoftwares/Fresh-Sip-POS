import React, { useEffect, useRef, useState } from 'react'
import {
  MapPin,
  ChevronDown,
  Search,
  Bell,
  Menu,
  Check,
  X,
  LogOut,
  UserCircle,
  Settings,
} from 'lucide-react'

export default function Header({
  shopName = 'Fresh Sip',
  pageTitle = 'Dashboard',
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Search anything...',
  hideSearch = false,
  notifications,
  onMarkAllRead,
  onOpenNotifications,
  onMenuClick,
  user,
  onLogout,
  onOpenSettings,
}) {
  const [notifOpen, setNotifOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)

  const notifRef = useRef(null)
  const profileRef = useRef(null)
  const searchInputRef = useRef(null)

  const unreadCount = notifications.filter((n) => n.unread).length

  useEffect(() => {
    function handleOutsideClick(e) {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false)
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false)
      }
    }
    function handleEscape() {
      setNotifOpen(false)
      setProfileOpen(false)
    }
    function handleShortcut(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (!hideSearch && searchInputRef.current) {
          e.preventDefault()
          searchInputRef.current.focus()
          searchInputRef.current.select()
        }
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    window.addEventListener('vertexia-escape', handleEscape)
    window.addEventListener('keydown', handleShortcut)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      window.removeEventListener('vertexia-escape', handleEscape)
      window.removeEventListener('keydown', handleShortcut)
    }
  }, [hideSearch])

  const PAGE_LABELS = {
    dashboard: 'Dashboard',
    pos: 'POS Terminal',
    shifts: 'Cash Drawer & Shifts',
    orders: 'Sales & Order History',
    products: 'Products & Menu',
    inventory: 'Inventory Management',
    production: 'Daily Production',
    suppliers: 'Suppliers',
    purchases: 'Purchases & Receiving',
    expenses: 'Operating Expenses',
    customers: 'Customers & Udhaar',
    reports: 'Reports & Analytics',
    staff: 'Staff Management',
    notifications: 'Notifications',
    settings: 'Business Settings',
  }

  return (
    <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-gray-200/80 bg-white/90 px-4 py-2.5 backdrop-blur-md sm:px-6 lg:px-7">
      {/* Left: Mobile Menu + Pharmacy POS Style Title */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-700 shadow-xs transition hover:bg-gray-50 lg:hidden"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex flex-col">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[18px] leading-tight font-bold tracking-tight text-gray-900">
              {PAGE_LABELS[pageTitle] || 'Fresh Sip POS'}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#b5e1bf] bg-[#edf7ef] px-2.5 py-0.5 text-[10.5px] font-bold text-[#1b7a2f]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1b7a2f]" />
              Online
            </span>
          </div>
          <p className="text-[11px] font-medium text-gray-400">{shopName}</p>
        </div>
      </div>

      {/* Center: Search Bar (hidden on Dashboard) */}
      {!hideSearch ? (
        <div className="order-3 w-full sm:order-2 sm:mx-4 sm:max-w-[440px] sm:flex-1">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-gray-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/70 py-2 pr-16 pl-10 text-[13px] text-gray-900 placeholder-gray-400 transition outline-none focus:border-[#1b7a2f] focus:bg-white focus:ring-2 focus:ring-[#d9f0de]"
            />
            {!searchQuery && (
              <span className="pointer-events-none absolute right-2.5 hidden rounded border border-gray-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-gray-400 sm:inline-block">
                Ctrl+K
              </span>
            )}
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="order-3 flex-1 sm:order-2" />
      )}

      {/* Right: Notifications & Profile */}
      <div className="order-2 flex items-center gap-3.5 sm:order-3">
        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#e7ede8] bg-white text-[#111827] shadow-[0_2px_10px_-4px_rgba(10,66,26,0.12)] transition hover:bg-[#f4f8f5]"
            aria-label="Notifications"
          >
            <Bell className="h-[19px] w-[19px] fill-[#111827] text-[#111827]" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-[#e53935] px-1 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 z-30 mt-2 w-80 rounded-2xl border border-[#e7ede8] bg-white p-2 shadow-[0_14px_34px_-12px_rgba(10,66,26,0.22)]">
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-[13.5px] font-bold text-[#111827]">Notifications</span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-[11.5px] font-semibold text-[#1b7a2f] hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="scrollbar-hidden max-h-72 space-y-1 overflow-y-auto px-1">
                {notifications.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl px-3 py-2.5 transition ${
                      item.unread ? 'bg-[#edf7ef]/70' : 'hover:bg-[#f7faf8]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[12.5px] font-semibold text-[#111827]">{item.title}</p>
                      {item.unread && (
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#1b7a2f]" />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-[#4b5563]">{item.description}</p>
                    <p className="mt-1 text-[10.5px] text-[#9ca3af]">{item.time}</p>
                  </div>
                ))}
              </div>
              {onOpenNotifications && (
                <div className="mt-1 border-t border-gray-100 pt-1.5 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false)
                      onOpenNotifications()
                    }}
                    className="w-full rounded-lg py-1.5 text-xs font-bold text-[#1b7a2f] hover:bg-[#edf7ef]"
                  >
                    View All Notifications →
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Profile */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((prev) => !prev)}
            className="flex items-center gap-2.5 rounded-full py-1 pr-1 transition hover:opacity-90"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0d4d1e] text-[15px] font-semibold text-white shadow-sm">
              {(user?.fullName?.[0] || 'U').toUpperCase()}
            </div>
            <div className="hidden text-left leading-tight sm:block">
              <p className="text-[13.5px] font-semibold text-[#111827]">
                {user?.fullName || 'User'}
              </p>
              <div className="flex items-center gap-1 text-[11.5px] text-[#4b5563]">
                <span>{user?.role ? user.role.replace('_', ' ') : 'Staff'}</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#4b5563]" />
              </div>
            </div>
          </button>

          {profileOpen && (
            <div className="absolute right-0 z-30 mt-2 w-56 rounded-2xl border border-[#e7ede8] bg-white p-1.5 shadow-[0_14px_34px_-12px_rgba(10,66,26,0.2)]">
              <div className="border-b border-[#edf2ee] px-3 py-2">
                <p className="text-[13px] font-semibold text-[#111827]">
                  {user?.fullName || 'User'}
                </p>
                <p className="text-[11px] text-[#6b7280]">
                  {user?.email || `@${user?.username || 'staff'}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] font-medium text-[#374151] hover:bg-[#f4f8f5]"
              >
                <UserCircle className="h-4 w-4 text-[#1b7a2f]" />
                {user?.role ? user.role.replace('_', ' ') : 'Staff'}
              </button>
              {(user?.role === 'OWNER' || user?.role === 'MANAGER') && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false)
                    onOpenSettings?.()
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] font-medium text-[#374151] hover:bg-[#f4f8f5]"
                >
                  <Settings className="h-4 w-4 text-[#1b7a2f]" />
                  Shop Preferences
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false)
                  onLogout?.()
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] font-medium text-[#c62828] hover:bg-[#fef2f2]"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
