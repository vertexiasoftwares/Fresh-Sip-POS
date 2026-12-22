import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CupSoda,
  LayoutGrid,
  Plus,
  Minus,
  ShoppingCart,
  Trash2,
  X,
  Banknote,
  CreditCard,
  ReceiptText,
  Percent,
  PauseCircle,
  PlayCircle,
  Wallet,
  Split,
} from 'lucide-react'
import { POS_CATEGORIES } from '../data/posData'
import { formatPKR } from '../utils/formatters'
import { resolveProductImage } from '../utils/productImage'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import ReceiptModal from './ReceiptModal'
import ShiftModal from './ShiftModal'

const MODULE_TO_CATEGORY = {
  SODA: 'soda',
  JUICES: 'juices',
  ICE_CREAM: 'ice-cream',
  MILKSHAKES: 'milkshakes',
  DESSERTS: 'desserts',
  OTHER_PRODUCTS: 'other',
}

const PAYMENT_OPTIONS = [
  { id: 'CASH', label: 'Cash' },
  { id: 'CARD', label: 'Card' },
  { id: 'JAZZCASH', label: 'JazzCash' },
  { id: 'EASYPAISA', label: 'EasyPaisa' },
  { id: 'BANK_TRANSFER', label: 'Bank' },
  { id: 'OTHER', label: 'Other' },
]

function PaymentBadge({ methodId, active }) {
  if (methodId === 'CASH') {
    return (
      <Banknote
        className={`h-4 w-4 ${active ? 'text-white' : 'text-[#1b7a2f]'}`}
        strokeWidth={2}
      />
    )
  }
  if (methodId === 'CARD' || methodId === 'BANK_TRANSFER') {
    return (
      <CreditCard
        className={`h-4 w-4 ${active ? 'text-white' : 'text-[#0f5621]'}`}
        strokeWidth={2}
      />
    )
  }
  if (methodId === 'JAZZCASH') {
    return (
      <span
        className={`flex h-5 w-5 items-center justify-center rounded-full text-[8px] font-black tracking-tighter ${
          active ? 'bg-white text-[#c62828]' : 'bg-[#d32f2f] text-[#ffd600]'
        }`}
      >
        JC
      </span>
    )
  }
  if (methodId === 'EASYPAISA') {
    return (
      <span
        className={`flex h-5 w-5 items-center justify-center rounded-full text-[12px] font-black leading-none ${
          active ? 'bg-white text-[#00a859]' : 'bg-[#00a859]/12 text-[#00a859]'
        }`}
      >
        e
      </span>
    )
  }
  return <Wallet className={`h-4 w-4 ${active ? 'text-white' : 'text-[#374151]'}`} />
}

export default function PosPage({ searchQuery = '', onNotify }) {
  const { modules, business, branches, user } = useAuth()
  const [products, setProducts] = useState([])
  const [loadingProducts, setLoadingProducts] = useState(true)
  const [selectedCategory, setSelectedCategory] = useState('all')

  const [cart, setCart] = useState([])
  const [heldOrderId, setHeldOrderId] = useState(null)
  const [orderType, setOrderType] = useState('TAKEAWAY')
  const [customers, setCustomers] = useState([])
  const [customerId, setCustomerId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [allowCredit, setAllowCredit] = useState(false)
  const [creditUpfront, setCreditUpfront] = useState('0')
  const [orderNotes, setOrderNotes] = useState('')
  const [discountType, setDiscountType] = useState('PERCENT')
  const [discountValue, setDiscountValue] = useState(0)

  const [paymentMethod, setPaymentMethod] = useState('CASH')
  const [cashTendered, setCashTendered] = useState('')
  const [paymentRef, setPaymentRef] = useState('')
  const [splitMode, setSplitMode] = useState(false)
  const [splitPayments, setSplitPayments] = useState([
    { method: 'CASH', amount: '', reference: '' },
    { method: 'JAZZCASH', amount: '', reference: '' },
  ])

  const [activeShift, setActiveShift] = useState(null)
  const [shiftModalOpen, setShiftModalOpen] = useState(false)
  const [heldModalOpen, setHeldModalOpen] = useState(false)
  const [heldOrders, setHeldOrders] = useState([])
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [receiptOrder, setReceiptOrder] = useState(null)
  const [submittingCheckout, setSubmittingCheckout] = useState(false)
  const [kbZone, setKbZone] = useState('grid') // 'grid' | 'cart'
  const [selectedProductIdx, setSelectedProductIdx] = useState(0)
  const [selectedCartIdx, setSelectedCartIdx] = useState(0)

  const [customizing, setCustomizing] = useState(null)
  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [selectedOptionIds, setSelectedOptionIds] = useState([])
  const [customNote, setCustomNote] = useState('')
  const [validating, setValidating] = useState(false)

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === user?.activeBranchId) || branches[0] || null,
    [branches, user?.activeBranchId]
  )

  const loadPosData = useCallback(async () => {
    setLoadingProducts(true)
    try {
      const [prodRes, shiftRes, heldRes, custRes] = await Promise.all([
        apiFetch('/api/catalog/products?posOnly=true'),
        apiFetch('/api/shifts/current'),
        apiFetch('/api/orders?status=HELD'),
        apiFetch('/api/customers').catch(() => ({ customers: [] })),
      ])
      setProducts(prodRes.products || [])
      setActiveShift(shiftRes.shift || null)
      setHeldOrders(heldRes.orders || [])
      setCustomers(custRes.customers || [])
    } catch (err) {
      onNotify?.(err.message || 'Unable to connect to local POS backend.')
    } finally {
      setLoadingProducts(false)
    }
  }, [onNotify])

  useEffect(() => {
    loadPosData()
  }, [loadPosData, user?.activeBranchId, modules])

  const enabledCategoryIds = useMemo(() => {
    if (!modules || modules.length === 0) {
      return new Set(['soda', 'juices', 'ice-cream', 'milkshakes', 'desserts', 'other'])
    }
    return new Set(
      modules
        .filter((m) => m.enabled)
        .map((m) => MODULE_TO_CATEGORY[m.moduleKey])
        .filter(Boolean)
    )
  }, [modules])

  const visibleCategories = useMemo(
    () => POS_CATEGORIES.filter((cat) => cat.id === 'all' || enabledCategoryIds.has(cat.id)),
    [enabledCategoryIds]
  )

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return products
      .map((p) => ({
        ...p,
        category: MODULE_TO_CATEGORY[p.moduleKey] || 'other',
        price:
          p.variants?.length > 0
            ? Math.min(...p.variants.map((v) => v.sellingPrice))
            : p.sellingPrice,
        image: resolveProductImage({
          name: p.name,
          flavour: p.flavour,
          moduleKey: p.moduleKey,
          categoryName: p.category?.name,
          imageUrl: p.imageUrl,
        }),
      }))
      .filter((product) => {
        if (!enabledCategoryIds.has(product.category)) return false
        const matchesCategory =
          selectedCategory === 'all' ? true : product.category === selectedCategory
        const matchesSearch =
          !q ||
          product.name.toLowerCase().includes(q) ||
          (product.flavour || '').toLowerCase().includes(q)
        return matchesCategory && matchesSearch
      })
  }, [products, selectedCategory, searchQuery, enabledCategoryIds])

  const subtotal = useMemo(
    () =>
      cart.reduce((sum, item) => {
        const gross = item.unitTotal * item.qty
        const disc =
          item.discountPct > 0 ? Math.round((gross * item.discountPct) / 100) : 0
        return sum + Math.max(0, gross - disc)
      }, 0),
    [cart]
  )

  const orderDiscountAmount = useMemo(() => {
    const val = Math.max(0, Number(discountValue) || 0)
    if (val <= 0 || subtotal <= 0) return 0
    if (discountType === 'PERCENT') {
      return Math.min(subtotal, Math.round((subtotal * Math.min(100, val)) / 100))
    }
    return Math.min(subtotal, Math.round(val))
  }, [subtotal, discountType, discountValue])

  const taxableAmount = Math.max(0, subtotal - orderDiscountAmount)
  const taxRateDecimal = business?.taxEnabled ? Number(business.taxRate || 0) / 100 : 0
  const taxAmount = Math.round(taxableAmount * taxRateDecimal)
  const totalAmount = taxableAmount + taxAmount

  const cashChangePreview = useMemo(() => {
    if (splitMode || paymentMethod !== 'CASH') return 0
    const tendered = Number(cashTendered)
    if (!Number.isFinite(tendered) || tendered <= totalAmount) return 0
    return Math.round(tendered - totalAmount)
  }, [splitMode, paymentMethod, cashTendered, totalAmount])

  const addToCart = (product) => {
    if (
      (product.variants && product.variants.length > 0) ||
      (product.modifierGroups && product.modifierGroups.length > 0)
    ) {
      setCustomizing(product)
      setSelectedVariantId(product.variants?.[0]?.id || '')
      setSelectedOptionIds([])
      setCustomNote('')
      return
    }
    const lineKey = `${product.id}::`
    setCart((prev) => {
      const existing = prev.find((item) => item.key === lineKey)
      if (existing) {
        return prev.map((item) =>
          item.key === lineKey ? { ...item, qty: item.qty + 1 } : item
        )
      }
      return [
        ...prev,
        {
          key: lineKey,
          productId: product.id,
          variantId: null,
          selectedOptionIds: [],
          name: product.name,
          unitTotal: product.price,
          qty: 1,
          discountPct: 0,
          notes: '',
          image: product.image,
        },
      ]
    })
  }

  const handleConfirmCustomized = async () => {
    if (!customizing) return
    setValidating(true)
    try {
      const res = await apiFetch(`/api/catalog/products/${customizing.id}/validate-selection`, {
        method: 'POST',
        body: {
          variantId: selectedVariantId || null,
          selectedOptionIds,
          quantity: 1,
        },
      })
      const variantName = customizing.variants?.find((v) => v.id === selectedVariantId)?.name
      const modNames = customizing.modifierGroups
        ?.flatMap((g) => g.options)
        .filter((o) => selectedOptionIds.includes(o.id))
        .map((o) => o.name)
      const label = [
        customizing.name,
        variantName ? `(${variantName})` : '',
        modNames?.length ? `+ ${modNames.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join(' ')
      const sortedOpts = [...selectedOptionIds].sort()
      const lineKey = `${customizing.id}:${selectedVariantId}:${sortedOpts.join(',')}:${customNote.trim()}`
      setCart((prev) => {
        const existing = prev.find((item) => item.key === lineKey)
        if (existing) {
          return prev.map((item) =>
            item.key === lineKey ? { ...item, qty: item.qty + 1 } : item
          )
        }
        return [
          ...prev,
          {
            key: lineKey,
            productId: customizing.id,
            variantId: selectedVariantId || null,
            selectedOptionIds: sortedOpts,
            name: label,
            unitTotal: res.unitPrice,
            qty: 1,
            discountPct: 0,
            notes: customNote.trim(),
            image: customizing.image,
          },
        ]
      })
      setCustomizing(null)
    } catch (err) {
      onNotify?.(err.message || 'Invalid selection.')
    } finally {
      setValidating(false)
    }
  }

  const updateQty = (key, delta) => {
    setCart((prev) =>
      prev
        .map((item) => (item.key === key ? { ...item, qty: item.qty + delta } : item))
        .filter((item) => item.qty > 0)
    )
  }

  const resetCartState = () => {
    setCart([])
    setHeldOrderId(null)
    setCustomerId('')
    setCustomerName('')
    setCustomerPhone('')
    setAllowCredit(false)
    setCreditUpfront('0')
    setOrderNotes('')
    setDiscountValue(0)
    setCashTendered('')
    setPaymentRef('')
    setClearConfirmOpen(false)
  }

  const buildOrderItemsPayload = () =>
    cart.map((item) => ({
      productId: item.productId,
      variantId: item.variantId,
      selectedOptionIds: item.selectedOptionIds,
      quantity: item.qty,
      ...(item.discountPct > 0
        ? { discount: { type: 'PERCENT', value: Number(item.discountPct) } }
        : {}),
      ...(item.notes ? { notes: item.notes } : {}),
    }))

  const handleHoldOrder = async () => {
    if (cart.length === 0) {
      onNotify?.('Add at least one item before holding an order.')
      return
    }
    try {
      const res = await apiFetch('/api/orders/hold', {
        method: 'POST',
        body: {
          ...(heldOrderId ? { heldOrderId } : {}),
          orderType,
          customerName: customerName.trim() || undefined,
          notes: orderNotes.trim() || undefined,
          ...(Number(discountValue) > 0
            ? { discount: { type: discountType, value: Number(discountValue) } }
            : {}),
          items: buildOrderItemsPayload(),
        },
      })
      onNotify?.(`Order ${res.order.orderNumber} held.`)
      resetCartState()
      await loadPosData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to hold order.')
    }
  }

  const handleResumeHeldOrder = (order) => {
    setHeldOrderId(order.id)
    setOrderType(order.orderType)
    setCustomerName(order.customerName || '')
    setOrderNotes(order.notes || '')
    setCart(
      (order.items || []).map((i, idx) => {
        const mods = Array.isArray(i.modifiersSnapshot) ? i.modifiersSnapshot : []
        const modIds = mods.map((m) => m.id)
        const label = [
          i.productName,
          i.variantName ? `(${i.variantName})` : '',
          mods.length ? `+ ${mods.map((m) => m.name).join(', ')}` : '',
        ]
          .filter(Boolean)
          .join(' ')
        return {
          key: `${i.productId}:${i.variantId || ''}:${modIds.join(',')}:${idx}`,
          productId: i.productId,
          variantId: i.variantId || null,
          selectedOptionIds: modIds,
          name: label,
          unitTotal: i.unitPrice + i.modifiersTotal,
          qty: i.quantity,
          discountPct: 0,
          notes: i.notes || '',
          image: '/images/blue-soda.jpg',
        }
      })
    )
    setHeldModalOpen(false)
    onNotify?.(`Resumed ${order.orderNumber} into cart.`)
  }

  const handleCancelHeldOrder = async (orderId) => {
    try {
      await apiFetch(`/api/orders/${orderId}/cancel`, { method: 'POST' })
      onNotify?.('Held order cancelled.')
      if (heldOrderId === orderId) resetCartState()
      await loadPosData()
    } catch (err) {
      onNotify?.(err.message || 'Failed to cancel held order.')
    }
  }

  const executeCheckout = async (idempotencyKey, confirmUpdatedTotal = false) => {
    const upfrontNum = allowCredit ? Math.max(0, Number(creditUpfront) || 0) : totalAmount
    const paymentsPayload = allowCredit
      ? upfrontNum > 0
        ? [
            {
              method: paymentMethod,
              amount: upfrontNum,
              tendered: upfrontNum,
              reference: paymentRef.trim() || undefined,
            },
          ]
        : []
      : splitMode
        ? splitPayments
            .filter((p) => Number(p.amount) > 0)
            .map((p) => ({
              method: p.method,
              amount: Number(p.amount),
              tendered: Number(p.amount),
              reference: p.reference.trim() || undefined,
            }))
        : [
            {
              method: paymentMethod,
              amount: totalAmount,
              tendered:
                paymentMethod === 'CASH' && cashTendered !== ''
                  ? Number(cashTendered)
                  : totalAmount,
              reference: paymentRef.trim() || undefined,
            },
          ]

    let resolvedCustomerId = customerId || undefined
    if (!resolvedCustomerId && customerName.trim() && customerPhone.trim()) {
      try {
        const custRes = await apiFetch('/api/customers', {
          method: 'POST',
          body: {
            name: customerName.trim(),
            phone: customerPhone.trim(),
          },
        })
        if (custRes?.customer?.id) {
          resolvedCustomerId = custRes.customer.id
        }
      } catch {
        // Proceed with walk-in customerName if customer creation fails
      }
    }

    const res = await apiFetch('/api/orders/checkout', {
      method: 'POST',
      body: {
        idempotencyKey,
        ...(heldOrderId ? { heldOrderId } : {}),
        orderType,
        ...(resolvedCustomerId ? { customerId: resolvedCustomerId } : {}),
        customerName: customerName.trim() || undefined,
        notes: orderNotes.trim() || undefined,
        ...(allowCredit ? { allowCredit: true } : {}),
        ...(Number(discountValue) > 0
          ? { discount: { type: discountType, value: Number(discountValue) } }
          : {}),
        items: buildOrderItemsPayload(),
        payments: paymentsPayload,
        expectedTotalPaisa: Math.round(totalAmount * 100),
        confirmUpdatedTotal,
      },
    })

    setReceiptOrder(res.order)
    resetCartState()
    onNotify?.(`Order ${res.order.orderNumber} completed!`)
    await loadPosData()
  }

  const handleProcessPayment = async () => {
    if (cart.length === 0) {
      onNotify?.('Add at least one product to checkout.')
      return
    }
    if (!activeShift) {
      onNotify?.('Please open a cashier shift before completing checkout.')
      setShiftModalOpen(true)
      return
    }

    const idempotencyKey =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `pos-${Date.now()}-${Math.random().toString(36).slice(2)}`

    setSubmittingCheckout(true)
    try {
      await executeCheckout(idempotencyKey, false)
    } catch (err) {
      if (err.code === 'PRICE_CHANGED' && err.details?.recalculatedTotal !== undefined) {
        const confirmed = window.confirm(
          `Product price changed while preparing the order. Updated total is ${formatPKR(
            err.details.recalculatedTotal
          )}. Confirm updated total and complete payment?`
        )
        if (confirmed) {
          try {
            await executeCheckout(idempotencyKey, true)
          } catch (retryErr) {
            onNotify?.(retryErr.message || 'Checkout failed.')
          }
        }
      } else {
        onNotify?.(err.message || 'Checkout failed. Cart preserved.')
      }
    } finally {
      setSubmittingCheckout(false)
    }
  }

  useEffect(() => {
    setSelectedProductIdx((idx) =>
      filteredProducts.length === 0 ? 0 : Math.min(idx, filteredProducts.length - 1)
    )
  }, [filteredProducts.length])

  useEffect(() => {
    setSelectedCartIdx((idx) => (cart.length === 0 ? 0 : Math.min(idx, cart.length - 1)))
    if (cart.length === 0) setKbZone('grid')
  }, [cart.length])

  useEffect(() => {
    const onPosKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase()
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select'
      const hasOpenModal = Boolean(
        receiptOrder || shiftModalOpen || heldModalOpen || clearConfirmOpen || customizing
      )

      if (e.key === 'F2' || (e.key === '/' && !isTyping && !hasOpenModal)) {
        e.preventDefault()
        const headerSearch = document.querySelector('header input[type="text"]')
        headerSearch?.focus()
        headerSearch?.select()
        return
      }
      if (e.key === 'F4') {
        e.preventDefault()
        if (cart.length > 0) void handleHoldOrder()
        return
      }
      if (e.key === 'F8') {
        e.preventDefault()
        if (cart.length > 0) setClearConfirmOpen(true)
        return
      }
      if (e.key === 'F9' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
        e.preventDefault()
        if (cart.length > 0 && !submittingCheckout) void handleProcessPayment()
        return
      }

      if (hasOpenModal || isTyping) return

      if (e.key === 'Tab' && cart.length > 0) {
        e.preventDefault()
        setKbZone((z) => (z === 'grid' ? 'cart' : 'grid'))
        return
      }

      if (kbZone === 'grid' && filteredProducts.length > 0) {
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          setSelectedProductIdx((i) => (i + 1) % filteredProducts.length)
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault()
          setSelectedProductIdx((i) => (i - 1 + filteredProducts.length) % filteredProducts.length)
        } else if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSelectedProductIdx((i) => Math.min(filteredProducts.length - 1, i + 4))
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSelectedProductIdx((i) => Math.max(0, i - 4))
        } else if (e.key === 'Enter') {
          e.preventDefault()
          const target = filteredProducts[selectedProductIdx]
          if (target) addToCart(target)
        }
      } else if (kbZone === 'cart' && cart.length > 0) {
        const activeItem = cart[selectedCartIdx]
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSelectedCartIdx((i) => (i + 1) % cart.length)
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSelectedCartIdx((i) => (i - 1 + cart.length) % cart.length)
        } else if (e.key === 'ArrowRight' || e.key === '+' || e.key === '=') {
          e.preventDefault()
          if (activeItem) updateQty(activeItem.key, 1)
        } else if (e.key === 'ArrowLeft' || e.key === '-') {
          e.preventDefault()
          if (activeItem) updateQty(activeItem.key, -1)
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault()
          if (activeItem) setCart((p) => p.filter((x) => x.key !== activeItem.key))
        } else if (e.key === 'Enter') {
          e.preventDefault()
          if (!submittingCheckout) void handleProcessPayment()
        }
      }
    }
    window.addEventListener('keydown', onPosKeyDown)
    return () => window.removeEventListener('keydown', onPosKeyDown)
  })

  return (
    <div className="flex w-full flex-1 flex-col gap-4 px-4 pt-3 pb-6 sm:px-6 lg:flex-row lg:items-start lg:px-7">
      {/* LEFT: Category Pills + Product Grid */}
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {visibleCategories.map((cat) => {
              const isActive = selectedCategory === cat.id
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3.5 py-2 text-[13px] font-semibold transition ${
                    isActive
                      ? 'border-[#125a24] bg-[#125a24] text-white shadow-[0_6px_14px_-6px_rgba(13,77,30,0.55)]'
                      : 'border-[#e6ede8] bg-white text-[#1f2937] shadow-[0_2px_8px_-4px_rgba(10,66,26,0.08)] hover:border-[#c8dfd0] hover:bg-[#f6faf7]'
                  }`}
                >
                  {cat.id === 'soda' ? (
                    <CupSoda className={`h-5 w-5 ${isActive ? 'text-white' : 'text-[#1b7a2f]'}`} />
                  ) : cat.id === 'all' ? (
                    <LayoutGrid className={`h-4 w-4 ${isActive ? 'text-white' : 'text-[#111827]'}`} />
                  ) : (
                    <img src={cat.image} alt="" className="h-6 w-6 rounded-md object-contain" />
                  )}
                  <span>{cat.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Product Grid */}
        {loadingProducts ? (
          <div className="dashboard-card flex h-64 items-center justify-center text-[14px] text-[#6b7280]">
            Loading catalog...
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="dashboard-card flex h-64 items-center justify-center text-[14px] text-[#6b7280]">
            No products available for this category.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
            {filteredProducts.map((product, idx) => {
              const isKbSelected = kbZone === 'grid' && idx === selectedProductIdx
              return (
              <div
                key={product.id}
                onClick={() => {
                  setKbZone('grid')
                  setSelectedProductIdx(idx)
                  addToCart(product)
                }}
                className={`group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-[#1b7a2f]/50 hover:shadow-md ${
                  isKbSelected
                    ? 'border-[#1ba83a] ring-2 ring-[#1ba83a]/40'
                    : 'border-gray-200/90'
                }`}
              >
                <div className="h-[136px] w-full overflow-hidden bg-[#f4f7f5]">
                  <img
                    src={product.image}
                    alt={product.name}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                </div>
                <div className="flex items-end justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <span className="inline-block rounded-md bg-[#edf7ef] px-1.5 py-0.5 text-[10px] font-semibold text-[#1b7a2f]">
                      {product.category || product.moduleKey}
                    </span>
                    <p className="mt-1 truncate text-[13.5px] font-bold text-gray-900">
                      {product.name}
                    </p>
                    <p className="mt-0.5 text-[13px] font-bold text-[#1b7a2f] tabular-nums">
                      {formatPKR(product.price)}
                      {product.variants?.length > 0 ? '+' : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      addToCart(product)
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1b7a2f] text-white shadow-sm transition hover:bg-[#166a27]"
                    aria-label={`Add ${product.name}`}
                  >
                    <Plus className="h-4 w-4" strokeWidth={2.5} />
                  </button>
                </div>
              </div>
              )
            })}
          </div>
        )}

        {/* Fast Keyboard Billing Shortcuts Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e3ece5] bg-white/90 px-3.5 py-2 text-[11px] text-[#4b5563] shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              <kbd className="rounded border border-gray-300 bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gray-700">
                F2
              </kbd>{' '}
              Search
            </span>
            <span>
              <kbd className="rounded border border-gray-300 bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gray-700">
                ↑↓←→
              </kbd>{' '}
              Select
            </span>
            <span>
              <kbd className="rounded border border-gray-300 bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gray-700">
                Enter
              </kbd>{' '}
              {kbZone === 'cart' ? 'Complete Bill' : 'Add Item'}
            </span>
            <span>
              <kbd className="rounded border border-gray-300 bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gray-700">
                Tab
              </kbd>{' '}
              Grid ↔ Cart
            </span>
            <span>
              <kbd className="rounded border border-gray-300 bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gray-700">
                ← / →
              </kbd>{' '}
              Cart Qty
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => cart.length > 0 && handleHoldOrder()}
              disabled={cart.length === 0}
              className="rounded-lg border border-gray-200 bg-gray-50 px-2 py-0.5 font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-40"
            >
              F4 Hold
            </button>
            <button
              type="button"
              onClick={() => cart.length > 0 && setClearConfirmOpen(true)}
              disabled={cart.length === 0}
              className="rounded-lg border border-gray-200 bg-gray-50 px-2 py-0.5 font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-40"
            >
              F8 Clear
            </button>
            <button
              type="button"
              onClick={() => cart.length > 0 && !submittingCheckout && handleProcessPayment()}
              disabled={cart.length === 0 || submittingCheckout}
              className="rounded-lg bg-[#1ba83a] px-2.5 py-0.5 font-bold text-white hover:bg-[#158f30] disabled:opacity-40"
            >
              F9 Pay
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT: Order Panel */}
      <aside className="dashboard-card flex w-full shrink-0 flex-col overflow-hidden lg:sticky lg:top-20 lg:h-[calc(100vh-165px)] lg:min-h-[540px] lg:w-[375px] xl:w-[400px]">
        {/* Shift & Held Orders Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-[#edf2ee] bg-[#f8faf8] px-4 py-2 text-[11.5px]">
          <button
            type="button"
            onClick={() => setShiftModalOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${
              activeShift
                ? 'bg-[#ddf3e1] text-[#156d29]'
                : 'bg-[#fff1d9] text-[#b86e0c]'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>{activeShift ? 'Shift Open' : 'Open Shift'}</span>
          </button>

          <button
            type="button"
            onClick={() => setHeldModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#dfe6e1] bg-white px-2.5 py-1 font-semibold text-[#1f2937] hover:bg-[#f2f7f3]"
          >
            <PlayCircle className="h-3.5 w-3.5 text-[#0f5a23]" />
            <span>Held ({heldOrders.length})</span>
          </button>
        </div>

        {/* Cart Header */}
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-[#0d4d1e]" strokeWidth={2.2} />
            <h2 className="text-[15.5px] font-bold text-[#111827]">
              Current Order {heldOrderId ? '(Resumed)' : ''}
            </h2>
          </div>

          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setClearConfirmOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#f8d8d8] bg-[#fff5f5] px-2.5 py-1 text-[11.5px] font-semibold text-[#d32f2f] hover:bg-[#fee8e8]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {!activeShift && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-[11.5px] font-semibold text-amber-800">
            <span>Shift is closed. Open a shift to sell.</span>
            <button
              type="button"
              onClick={() => setShiftModalOpen(true)}
              className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
            >
              Open Shift
            </button>
          </div>
        )}

        {/* Order Type + Customer */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-[#edf2ee] px-4 py-2 text-[11.5px] font-semibold">
          {[
            { id: 'TAKEAWAY', label: 'Takeaway' },
            { id: 'DINE_IN', label: 'Dine-In' },
            { id: 'DELIVERY', label: 'Delivery' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setOrderType(t.id)}
              className={`rounded-lg py-1 transition ${
                orderType === t.id
                  ? 'bg-[#0d4d1e] text-white'
                  : 'bg-[#f4f7f5] text-[#374151] hover:bg-[#e8efe9]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Cart Items */}
        <div className="min-h-[130px] flex-1 divide-y divide-[#eff3f0] overflow-y-auto px-4">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <ShoppingCart className="h-8 w-8 text-[#9ca3af]" strokeWidth={1.6} />
              <p className="mt-2 text-[13px] font-medium text-[#6b7280]">Your cart is empty</p>
            </div>
          ) : (
            cart.map((item, idx) => {
              const isKbCartItem = kbZone === 'cart' && idx === selectedCartIdx
              const lineNet =
                item.unitTotal * item.qty -
                (item.discountPct > 0
                  ? Math.round((item.unitTotal * item.qty * item.discountPct) / 100)
                  : 0)
              return (
                <div
                  key={item.key}
                  onClick={() => {
                    setKbZone('cart')
                    setSelectedCartIdx(idx)
                  }}
                  className={`flex items-center gap-2 py-2.5 transition ${
                    isKbCartItem ? 'rounded-lg bg-[#eaf7ed] px-2 ring-1 ring-[#1ba83a]/40' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold text-[#111827]">
                      {item.name}
                    </p>
                    {item.notes && (
                      <p className="truncate text-[10px] text-[#6b7280]">Note: {item.notes}</p>
                    )}
                    <p className="text-[11px] font-medium text-[#4b5563]">
                      {formatPKR(item.unitTotal)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1 rounded-full border border-[#dfe6e1] bg-[#f7faf8] px-1 py-0.5">
                    <button
                      type="button"
                      onClick={() => updateQty(item.key, -1)}
                      className="flex h-5 w-5 items-center justify-center rounded-full text-[#374151] hover:bg-white"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[16px] text-center text-[11.5px] font-bold">
                      {item.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.key, 1)}
                      className="flex h-5 w-5 items-center justify-center rounded-full text-[#374151] hover:bg-white"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>

                  <span className="min-w-[58px] text-right text-[12px] font-bold text-[#111827]">
                    {formatPKR(lineNet)}
                  </span>

                  <button
                    type="button"
                    onClick={() => setCart((p) => p.filter((x) => x.key !== item.key))}
                    className="rounded-md p-0.5 text-[#6b7280] hover:text-[#c62828]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )
            })
          )}
        </div>

        {/* Summary & Payment */}
        <div className="border-t border-[#e9efeb] bg-white px-4 pt-3 pb-4 space-y-2.5">
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-2">
              <select
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value)
                  const found = customers.find((c) => c.id === e.target.value)
                  if (found) {
                    setCustomerName(found.name)
                    setCustomerPhone(found.phone || '')
                  } else {
                    setCustomerName('')
                    setCustomerPhone('')
                  }
                }}
                className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11.5px]"
              >
                <option value="">Walk-in / New Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Order notes"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11.5px]"
              />
            </div>
            {!customerId && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Customer name (optional)"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11.5px]"
                />
                <input
                  type="text"
                  placeholder="Phone (to save customer)"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11.5px]"
                />
              </div>
            )}
          </div>

          {business?.creditSalesEnabled && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#e7ede8] bg-[#f8faf8] px-2.5 py-1.5 text-[11.5px]">
              <label className="inline-flex items-center gap-1.5 font-semibold text-[#0d4d1e]">
                <input
                  type="checkbox"
                  checked={allowCredit}
                  onChange={(e) => setAllowCredit(e.target.checked)}
                  className="rounded accent-[#0f5a23]"
                />
                <span>Credit Sale (Udhaar)</span>
              </label>
              {allowCredit && (
                <input
                  type="number"
                  min="0"
                  placeholder="Upfront PKR"
                  value={creditUpfront}
                  onChange={(e) => setCreditUpfront(e.target.value)}
                  className="w-24 rounded border border-[#dce4de] bg-white px-2 py-0.5 text-[11.5px]"
                />
              )}
            </div>
          )}

          <div className="space-y-1 text-[12.5px]">
            <div className="flex justify-between text-[#1f2937]">
              <span>Subtotal</span>
              <span className="font-bold">{formatPKR(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[#1f2937]">
              <div className="flex items-center gap-1.5">
                <Percent className="h-3.5 w-3.5 text-[#1b7a2f]" />
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value)}
                  className="rounded border border-[#dce4de] bg-white px-1 py-0.5 text-[11px]"
                >
                  <option value="PERCENT">%</option>
                  <option value="FIXED">PKR</option>
                </select>
                <input
                  type="number"
                  min="0"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-14 rounded border border-[#dce4de] px-1.5 py-0.5 text-center text-[11.5px]"
                />
              </div>
              <span className="font-bold text-[#156d29]">
                -{formatPKR(orderDiscountAmount)}
              </span>
            </div>
            {business?.taxEnabled && (
              <div className="flex justify-between text-[#1f2937]">
                <span>Tax ({business.taxRate}%)</span>
                <span className="font-bold">{formatPKR(taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-[#e9efeb] pt-1.5 text-[15px] font-extrabold text-[#0c3f19]">
              <span>Total</span>
              <span>{formatPKR(totalAmount)}</span>
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="flex items-center justify-between">
            <span className="text-[11.5px] font-bold text-[#374151]">Payment Method</span>
            <button
              type="button"
              onClick={() => setSplitMode((s) => !s)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0d4d1e] hover:underline"
            >
              <Split className="h-3 w-3" />
              <span>{splitMode ? 'Single Payment' : 'Split Payment'}</span>
            </button>
          </div>

          {!splitMode ? (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                {PAYMENT_OPTIONS.map((m) => {
                  const active = paymentMethod === m.id
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border py-1.5 text-[11.5px] font-semibold transition ${
                        active
                          ? 'border-[#0e5621] bg-[#0e5621] text-white'
                          : 'border-[#dfe6e1] bg-[#f8faf8] text-[#1f2937]'
                      }`}
                    >
                      <PaymentBadge methodId={m.id} active={active} />
                      <span>{m.label}</span>
                    </button>
                  )
                })}
              </div>

              {paymentMethod === 'CASH' ? (
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <input
                    type="number"
                    min="0"
                    placeholder={`Cash received (${totalAmount})`}
                    value={cashTendered}
                    onChange={(e) => setCashTendered(e.target.value)}
                    className="w-full rounded-lg border border-[#dce4de] px-2.5 py-1.5 text-[12px]"
                  />
                  {cashChangePreview > 0 && (
                    <span className="shrink-0 font-bold text-[#156d29]">
                      Change: {formatPKR(cashChangePreview)}
                    </span>
                  )}
                </div>
              ) : (
                <input
                  type="text"
                  placeholder="Manual confirmation ref (optional)"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  className="w-full rounded-lg border border-[#dce4de] px-2.5 py-1.5 text-[12px]"
                />
              )}
            </>
          ) : (
            <div className="space-y-1.5">
              {splitPayments.map((sp, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5">
                  <select
                    value={sp.method}
                    onChange={(e) =>
                      setSplitPayments((arr) =>
                        arr.map((row, i) =>
                          i === idx ? { ...row, method: e.target.value } : row
                        )
                      )
                    }
                    className="col-span-5 rounded-lg border border-[#dce4de] bg-white px-2 py-1 text-[11.5px]"
                  >
                    {PAYMENT_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    placeholder="Amount"
                    value={sp.amount}
                    onChange={(e) =>
                      setSplitPayments((arr) =>
                        arr.map((row, i) =>
                          i === idx ? { ...row, amount: e.target.value } : row
                        )
                      )
                    }
                    className="col-span-7 rounded-lg border border-[#dce4de] px-2 py-1 text-[11.5px]"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleHoldOrder}
              disabled={cart.length === 0}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#cfe2d3] bg-[#eff8f1] px-3 py-2.5 text-[12.5px] font-bold text-[#0f5a23] disabled:opacity-50"
            >
              <PauseCircle className="h-4 w-4" />
              <span>Hold</span>
            </button>
            <button
              type="button"
              disabled={submittingCheckout || cart.length === 0}
              onClick={handleProcessPayment}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0e5621] py-2.5 text-[13.5px] font-bold text-white shadow-[0_10px_20px_-10px_rgba(13,77,30,0.75)] transition hover:bg-[#166d29] disabled:opacity-50"
            >
              <ReceiptText className="h-4 w-4" />
              <span>{submittingCheckout ? 'Processing...' : 'Complete Payment'}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Clear Cart Confirmation Modal */}
      {clearConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setClearConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-[16px] font-bold text-[#111827]">Clear Current Cart?</h3>
            <p className="mt-1 text-[12.5px] text-[#6b7280]">
              This will remove all items from the current unsaved order.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClearConfirmOpen(false)}
                className="rounded-xl border border-[#dfe6e1] px-3.5 py-2 text-[12.5px] font-semibold"
              >
                Keep Cart
              </button>
              <button
                type="button"
                onClick={resetCartState}
                className="rounded-xl bg-[#c62828] px-3.5 py-2 text-[12.5px] font-semibold text-white"
              >
                Clear Cart
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Held Orders Modal */}
      {heldModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setHeldModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h3 className="text-[16px] font-bold text-[#111827]">Held Orders</h3>
              <button type="button" onClick={() => setHeldModalOpen(false)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {heldOrders.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-[#6b7280]">No held orders.</p>
              ) : (
                heldOrders.map((ho) => (
                  <div
                    key={ho.id}
                    className="flex items-center justify-between rounded-xl border border-[#e7ede8] bg-[#f8faf8] p-3"
                  >
                    <div>
                      <p className="text-[13px] font-bold text-[#111827]">
                        {ho.orderNumber} • {formatPKR(ho.total)}
                      </p>
                      <p className="text-[11px] text-[#6b7280]">
                        {ho.items?.length || 0} items {ho.customerName ? `• ${ho.customerName}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleResumeHeldOrder(ho)}
                        className="rounded-lg bg-[#0d4d1e] px-2.5 py-1 text-[11.5px] font-semibold text-white"
                      >
                        Resume
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelHeldOrder(ho.id)}
                        className="rounded-lg border border-[#f5c2c2] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#c62828]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Product Customization Modal */}
      {customizing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setCustomizing(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#e6ede8] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#111827]">{customizing.name}</h3>
                {customizing.flavour && (
                  <p className="text-[11.5px] text-[#6b7280]">{customizing.flavour}</p>
                )}
              </div>
              <button type="button" onClick={() => setCustomizing(null)}>
                <X className="h-5 w-5 text-[#6b7280]" />
              </button>
            </div>

            {customizing.variants?.length > 0 && (
              <div className="mt-3">
                <p className="text-[12px] font-bold text-[#0d4d1e]">Select Size / Serving</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {customizing.variants
                    .filter((v) => v.isAvailable)
                    .map((v) => {
                      const active = selectedVariantId === v.id
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVariantId(v.id)}
                          className={`rounded-xl border px-3 py-2 text-left text-[12px] font-semibold ${
                            active
                              ? 'border-[#127227] bg-[#e3f4e6] text-[#0d4d1e]'
                              : 'border-[#dfe6e1] bg-white text-[#374151]'
                          }`}
                        >
                          <p>{v.name}</p>
                          <p className="text-[11px] font-bold">{formatPKR(v.sellingPrice)}</p>
                        </button>
                      )
                    })}
                </div>
              </div>
            )}

            {customizing.modifierGroups?.map((g) => (
              <div key={g.id} className="mt-3">
                <p className="text-[12px] font-bold text-[#0d4d1e]">
                  {g.name}{' '}
                  <span className="text-[10.5px] font-medium text-[#6b7280]">
                    ({g.required ? 'Required' : 'Optional'})
                  </span>
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {g.options
                    .filter((o) => o.isAvailable)
                    .map((o) => {
                      const active = selectedOptionIds.includes(o.id)
                      return (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => {
                            if (g.multiSelect) {
                              setSelectedOptionIds((prev) =>
                                active ? prev.filter((id) => id !== o.id) : [...prev, o.id]
                              )
                            } else {
                              const groupOptionIds = new Set(g.options.map((opt) => opt.id))
                              setSelectedOptionIds((prev) => [
                                ...prev.filter((id) => !groupOptionIds.has(id)),
                                ...(active ? [] : [o.id]),
                              ])
                            }
                          }}
                          className={`rounded-full border px-3 py-1 text-[11.5px] font-semibold ${
                            active
                              ? 'border-[#127227] bg-[#e3f4e6] text-[#0d4d1e]'
                              : 'border-[#dfe6e1] bg-white text-[#374151]'
                          }`}
                        >
                          {o.name}
                          {o.additionalPrice > 0 ? ` (+${formatPKR(o.additionalPrice)})` : ''}
                        </button>
                      )
                    })}
                </div>
              </div>
            ))}

            <input
              type="text"
              placeholder="Item note (e.g. less ice)"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              className="mt-3 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12px]"
            />

            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setCustomizing(null)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={validating}
                onClick={handleConfirmCustomized}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {validating ? 'Validating...' : 'Add to Order'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ShiftModal
        open={shiftModalOpen}
        onClose={() => setShiftModalOpen(false)}
        onShiftChanged={(s) => setActiveShift(s)}
        onNotify={onNotify}
      />

      <ReceiptModal
        order={receiptOrder}
        business={business}
        branch={activeBranch}
        onClose={() => setReceiptOrder(null)}
      />
    </div>
  )
}
