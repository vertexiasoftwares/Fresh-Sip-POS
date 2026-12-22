const PRINTER_PREFS_KEY = 'vertexia-printer-prefs'

export const DEFAULT_PRINTER_PREFS = {
  printerMode: 'system', // 'system' | 'thermal'
  printerName: '',
  paperSize: '80mm',
  autoPrint: false,
  silentPrint: false,
}

export function getPrinterPrefs() {
  try {
    const raw = localStorage.getItem(PRINTER_PREFS_KEY)
    if (!raw) return { ...DEFAULT_PRINTER_PREFS }
    return { ...DEFAULT_PRINTER_PREFS, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULT_PRINTER_PREFS }
  }
}

export function savePrinterPrefs(patch) {
  const next = { ...getPrinterPrefs(), ...patch }
  try {
    localStorage.setItem(PRINTER_PREFS_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage errors
  }
  return next
}

const normalizeText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()

const pad = (value, width, align = 'left') => {
  const text = normalizeText(value)
  const safeText = text.length > width ? text.slice(0, width) : text
  if (align === 'right') return safeText.padStart(width, ' ')
  return safeText.padEnd(width, ' ')
}

const centerText = (value, width) => {
  const text = normalizeText(value)
  const padding = Math.max(0, Math.floor((width - text.length) / 2))
  return ' '.repeat(padding) + text
}

const formatCurrency = (paisa) => `PKR ${Math.round((Number(paisa) || 0) / 100)}`

export function buildReceiptLines({ order = {}, business = {}, branch = {}, paperSize = '80mm' } = {}) {
  const width = paperSize === '80mm' ? 42 : 32
  const header = [
    centerText(business?.name || 'Fresh Sips', width),
    branch?.name ? centerText(branch.name, width) : '',
    business?.address ? centerText(business.address, width) : '',
    business?.contactNumber ? centerText(`Tel: ${business.contactNumber}`, width) : '',
    ''.padEnd(width, '-'),
    `Order: ${order?.orderNumber || 'TEST-001'}`,
    `Date: ${new Date(order?.createdAt || Date.now()).toLocaleString('en-PK')}`,
    order?.customerName ? `Customer: ${order.customerName}` : 'Customer: Walk-in',
    ''.padEnd(width, '-'),
  ].filter(Boolean)

  const items = Array.isArray(order?.items) ? order.items : []
  const itemLines = items.flatMap((item) => {
    const name = normalizeText(item.productName || item.name || 'Item')
    const variant = item.variantName ? ` (${item.variantName})` : ''
    const qty = Number(item.quantity || 1)
    const unit = formatCurrency(item.unitPricePaisa || 0)
    const lineTotal = formatCurrency(item.lineTotalPaisa || 0)
    return [
      `${name}${variant}`,
      `${pad(`${qty} x ${unit}`, width - 12, 'left')} ${pad(lineTotal, 10, 'right')}`,
    ]
  })

  const summary = [
    ''.padEnd(width, '-'),
    `${pad('Subtotal', width - 12, 'left')}${pad(formatCurrency(order?.subtotalPaisa || 0), 10, 'right')}`,
    order?.discountPaisa > 0
      ? `${pad('Discount', width - 12, 'left')}${pad(`-${formatCurrency(order.discountPaisa)}`, 10, 'right')}`
      : '',
    order?.taxPaisa > 0
      ? `${pad('Tax', width - 12, 'left')}${pad(formatCurrency(order.taxPaisa), 10, 'right')}`
      : '',
    `${pad('Total', width - 12, 'left')}${pad(formatCurrency(order?.totalPaisa || 0), 10, 'right')}`,
    ''.padEnd(width, '-'),
    business?.receiptHeader ? centerText(business.receiptHeader, width) : '',
    business?.receiptFooter ? centerText(business.receiptFooter, width) : centerText('Thank you for visiting!', width),
  ].filter(Boolean)

  return [...header, ...itemLines, ...summary]
}

export async function triggerDesktopPrint({ deviceName = '', silent = false } = {}) {
  if (typeof window !== 'undefined' && window.vertexiaDesktop?.printReceipt) {
    return window.vertexiaDesktop.printReceipt({
      deviceName: deviceName || undefined,
      silent: Boolean(silent && deviceName),
    })
  }
  if (typeof window !== 'undefined') {
    window.print()
    return true
  }
  return false
}
