import React, { useEffect, useState } from 'react'
import { Bell, AlertTriangle, Clock, Tag, CheckCheck, Info } from 'lucide-react'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'

export default function NotificationsPage({ notifications = [], onMarkAllRead, onNotify }) {
  const [filter, setFilter] = useState('ALL')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const loadAlerts = async () => {
      setLoading(true)
      try {
        const dash = await apiFetch('/api/reports/dashboard?range=today')
        if (!active) return
        const generated = []
        for (const ls of dash?.lowStock || []) {
          generated.push({
            id: `ls-${ls.id || ls.name}`,
            type: 'LOW_STOCK',
            title: `Low Stock: ${ls.name}`,
            description: `Remaining ${ls.currentStock ?? 0} ${ls.baseUnit || ''} (threshold ${ls.lowStockThreshold ?? 0})`,
            time: 'Today',
            isRead: false,
          })
        }
        for (const eb of dash?.expiringBatches || []) {
          generated.push({
            id: `exp-${eb.id || eb.batchNumber}`,
            type: 'EXPIRY',
            title: `Expiring Batch: ${eb.itemName || eb.batchNumber}`,
            description: `Expires ${eb.expiryDate ? new Date(eb.expiryDate).toLocaleDateString() : 'soon'} • Remaining ${eb.remainingQty ?? 0}`,
            time: 'Today',
            isRead: false,
          })
        }
        for (const ord of (dash?.recentOrders || []).slice(0, 5)) {
          generated.push({
            id: `ord-${ord.orderNumber}`,
            type: 'SALE',
            title: `Order ${ord.orderNumber} (${ord.status})`,
            description: `${ord.customerName || 'Walk-in'} • ${formatPKR(ord.total || 0)}`,
            time: 'Today',
            isRead: true,
          })
        }
        const merged = [
          ...generated,
          ...notifications.map((n) => ({
            id: n.id,
            type: 'INFO',
            title: n.title,
            description: n.description,
            time: n.time,
            isRead: !n.unread,
          })),
        ]
        setItems(merged)
      } catch {
        setItems(
          notifications.map((n) => ({
            id: n.id,
            type: 'INFO',
            title: n.title,
            description: n.description,
            time: n.time,
            isRead: !n.unread,
          }))
        )
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadAlerts()
    return () => {
      active = false
    }
  }, [notifications])

  const filteredList = items.filter((n) => (filter === 'UNREAD' ? !n.isRead : true))

  const getIcon = (type) => {
    switch (type) {
      case 'EXPIRY':
        return <Clock size={18} className="text-red-500" />
      case 'LOW_STOCK':
        return <AlertTriangle size={18} className="text-amber-500" />
      case 'SALE':
        return <Tag size={18} className="text-[#1b7a2f]" />
      default:
        return <Info size={18} className="text-blue-500" />
    }
  }

  const getBgColor = (type) => {
    switch (type) {
      case 'EXPIRY':
        return 'bg-red-50 border-red-100'
      case 'LOW_STOCK':
        return 'bg-amber-50 border-amber-100'
      case 'SALE':
        return 'bg-[#edf7ef] border-[#d9f0de]'
      default:
        return 'bg-blue-50 border-blue-100'
    }
  }

  return (
    <div className="w-full flex-1 space-y-5 px-4 pt-3 pb-6 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Bell className="h-8 w-8 text-[#1b7a2f]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-gray-900">
              Notifications
            </h1>
            <p className="text-[12px] font-medium text-gray-500">
              Stay updated with low-stock alerts, expiring batches &amp; recent activity
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setItems((curr) => curr.map((i) => ({ ...i, isRead: true })))
            onMarkAllRead?.()
            onNotify?.('All notifications marked as read.')
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-700 shadow-xs hover:bg-gray-50"
        >
          <CheckCheck size={16} />
          <span>Mark All Read</span>
        </button>
      </div>

      {/* Filter Tabs matching Pharmacy POS */}
      <div className="flex gap-2 border-b border-gray-200 pb-1">
        <button
          type="button"
          onClick={() => setFilter('ALL')}
          className={`rounded-t-lg border-b-2 px-4 py-2 text-xs font-bold transition-colors ${
            filter === 'ALL'
              ? 'border-[#1b7a2f] bg-[#edf7ef] text-[#0f5621]'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          All Notifications ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('UNREAD')}
          className={`rounded-t-lg border-b-2 px-4 py-2 text-xs font-bold transition-colors ${
            filter === 'UNREAD'
              ? 'border-[#1b7a2f] bg-[#edf7ef] text-[#0f5621]'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          Unread Only ({items.filter((i) => !i.isRead).length})
        </button>
      </div>

      <div className="dashboard-card overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-gray-400">Loading notifications...</div>
        ) : filteredList.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-400">
            No notifications in this view.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {filteredList.map((n) => (
              <div
                key={n.id}
                onClick={() =>
                  setItems((curr) =>
                    curr.map((item) => (item.id === n.id ? { ...item, isRead: true } : item))
                  )
                }
                className={`flex cursor-pointer items-start gap-3.5 p-4 transition hover:bg-gray-50 ${
                  !n.isRead ? 'bg-[#edf7ef]/35' : ''
                }`}
              >
                <div className={`rounded-xl border p-2.5 ${getBgColor(n.type)}`}>
                  {getIcon(n.type)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-gray-900">{n.title}</p>
                    <span className="text-[11px] font-medium text-gray-400">{n.time}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-gray-600">{n.description}</p>
                </div>
                {!n.isRead && (
                  <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#1b7a2f]" />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
