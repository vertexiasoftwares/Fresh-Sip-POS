import React, { useEffect, useState } from 'react'
import { CheckCircle, Printer, Store, X } from 'lucide-react'
import { formatPKR } from '../utils/formatters'
import { getPrinterPrefs, triggerDesktopPrint } from '../utils/thermalPrinter'

export default function ReceiptModal({ order, business, onClose }) {
  const printerPrefs = getPrinterPrefs()
  const [paperWidth, setPaperWidth] = useState(
    business?.receiptWidth || printerPrefs.paperSize || '80mm'
  )

  useEffect(() => {
    if (!order) return
    const prefs = getPrinterPrefs()
    setPaperWidth(business?.receiptWidth || prefs.paperSize || '80mm')
    if (prefs.autoPrint) {
      const timer = setTimeout(() => {
        triggerDesktopPrint({
          deviceName: prefs.printerName,
          silent: prefs.silentPrint,
        }).catch(() => {})
      }, 250)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [order, business?.receiptWidth])

  if (!order) return null

  const handlePrint = async () => {
    const prefs = getPrinterPrefs()
    try {
      await triggerDesktopPrint({
        deviceName: prefs.printerName,
        silent: prefs.silentPrint,
      })
    } catch {
      window.print()
    }
  }

  const totalPayments = (order.payments || []).reduce((sum, p) => sum + Number(p.amountPaisa || 0), 0)
  const cashPayment = (order.payments || []).find((p) => p.method === 'CASH')

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm print:static print:block print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-2xl print:w-full print:max-w-none print:overflow-visible print:rounded-none print:shadow-none"
      >
        {/* Pharmacy POS Style Green Header */}
        <div className="flex items-center justify-between bg-[#16a34a] p-4 text-white print:hidden">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <CheckCircle size={20} />
            <span>Sale Success</span>
          </h2>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-white/15 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setPaperWidth('58mm')}
                className={`rounded-md px-2 py-0.5 transition ${
                  paperWidth === '58mm' ? 'bg-white text-[#16a34a]' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                58mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth('80mm')}
                className={`rounded-md px-2 py-0.5 transition ${
                  paperWidth === '80mm' ? 'bg-white text-[#16a34a]' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                80mm
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1 transition-colors hover:bg-green-700"
              aria-label="Close"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Receipt Content */}
        <div
          id="printable-receipt"
          className={`mx-auto max-h-[70vh] overflow-y-auto p-6 print:max-h-none print:overflow-visible print:p-0 ${
            paperWidth === '58mm' ? 'max-w-[300px]' : 'w-full'
          }`}
        >
          <div className="mb-5 text-center">
            {business?.logoUrl ? (
              <div className="mb-2 flex justify-center">
                <img
                  src={business.logoUrl}
                  alt="Logo"
                  className="h-14 w-auto object-contain"
                />
              </div>
            ) : (
              <div className="mb-2 flex justify-center text-[#16a34a] print:grayscale">
                <Store size={30} />
              </div>
            )}
            <h1 className="mb-1 text-xl font-bold text-gray-800">
              {business?.name || 'Fresh Sips'}
            </h1>
            {business?.address && (
              <p className="text-xs whitespace-pre-wrap text-gray-500">{business.address}</p>
            )}
            {business?.contactNumber && (
              <p className="text-xs text-gray-500">Tel: {business.contactNumber}</p>
            )}

            <div className="my-3 w-full border-b border-gray-200" />

            <p className="text-xs text-gray-400">
              {new Date(order.createdAt || Date.now()).toLocaleString('en-PK')}
            </p>
            <div className="mt-1.5">
              <p className="text-lg font-bold text-gray-800">Bill #: {order.orderNumber}</p>
              <p className="text-[11px] font-semibold tracking-wider text-gray-500 uppercase">
                {order.orderType || 'TAKEAWAY'} • {order.cashier?.name || 'Cashier'}
              </p>
            </div>
          </div>

          {/* Customer Info */}
          {(order.customer?.name || order.customerName) && (
            <div className="mb-4 rounded-lg border border-gray-200 bg-gray-50 p-3">
              <h3 className="mb-1 text-[11px] font-semibold text-gray-500 uppercase">
                Customer Details
              </h3>
              <p className="text-sm font-medium text-gray-800">
                {order.customer?.name || order.customerName}
              </p>
              {order.customer?.phone && (
                <p className="text-xs text-gray-600">{order.customer.phone}</p>
              )}
            </div>
          )}

          {/* Items */}
          <div className="mb-4 space-y-2.5 border-t border-b border-dashed border-gray-300 py-3.5">
            {(order.items || []).map((item) => (
              <div key={item.id} className="flex justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <span className="font-medium text-gray-800">
                    {item.productName}
                    {item.variantName ? ` (${item.variantName})` : ''}
                  </span>
                  {Array.isArray(item.modifiers) && item.modifiers.length > 0 && (
                    <div className="text-[11px] text-gray-500">
                      + {item.modifiers.map((m) => m.optionName).join(', ')}
                    </div>
                  )}
                  <div className="text-xs text-gray-500">
                    {item.quantity} x {formatPKR((item.unitPricePaisa || 0) / 100)}
                  </div>
                </div>
                <span className="shrink-0 font-semibold text-gray-800 tabular-nums">
                  {formatPKR((item.lineTotalPaisa || 0) / 100)}
                </span>
              </div>
            ))}
          </div>

          {/* Totals */}
          <div className="mb-4 space-y-1.5 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatPKR((order.subtotalPaisa || 0) / 100)}</span>
            </div>
            {order.discountPaisa > 0 && (
              <div className="flex justify-between text-green-600">
                <span>Discount</span>
                <span className="tabular-nums">-{formatPKR(order.discountPaisa / 100)}</span>
              </div>
            )}
            {order.taxPaisa > 0 && (
              <div className="flex justify-between text-gray-600">
                <span>Tax</span>
                <span className="tabular-nums">{formatPKR(order.taxPaisa / 100)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-gray-200 pt-2 text-lg font-bold text-gray-900">
              <span>Total</span>
              <span className="tabular-nums">{formatPKR((order.totalPaisa || 0) / 100)}</span>
            </div>

            <div className="mt-3 space-y-1 border-t border-dashed border-gray-300 pt-3">
              {(order.payments || []).map((p, idx) => (
                <div key={p.id || idx} className="flex justify-between text-xs font-medium text-gray-700">
                  <span>{p.method}</span>
                  <span className="tabular-nums">{formatPKR((p.amountPaisa || 0) / 100)}</span>
                </div>
              ))}
              {cashPayment?.cashReceivedPaisa > 0 && (
                <>
                  <div className="flex justify-between text-xs text-gray-600">
                    <span>Cash Received</span>
                    <span className="tabular-nums">{formatPKR(cashPayment.cashReceivedPaisa / 100)}</span>
                  </div>
                  <div className="flex justify-between text-xs font-semibold text-gray-800">
                    <span>Change</span>
                    <span className="tabular-nums">{formatPKR((cashPayment.changePaisa || 0) / 100)}</span>
                  </div>
                </>
              )}
              {totalPayments < (order.totalPaisa || 0) && (
                <div className="flex justify-between text-xs font-bold text-amber-700">
                  <span>Credit Balance (Udhaar)</span>
                  <span className="tabular-nums">
                    {formatPKR(((order.totalPaisa || 0) - totalPayments) / 100)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Receipt Header & Footer */}
          {(business?.receiptHeader || business?.receiptFooter) && (
            <div className="border-t border-dashed border-gray-200 pt-3 text-center text-xs text-gray-500">
              {business.receiptHeader && <p className="font-medium text-gray-700">{business.receiptHeader}</p>}
              {business.receiptFooter && <p className="mt-1 whitespace-pre-wrap">{business.receiptFooter}</p>}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-3 border-t border-gray-200 bg-gray-50 p-4 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-gray-300 bg-white px-4 py-2 font-medium text-gray-700 transition-colors hover:bg-gray-100"
          >
            Done
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#16a34a] px-4 py-2 font-bold text-white shadow-lg shadow-green-600/20 transition-colors hover:bg-green-700"
          >
            <Printer size={18} />
            <span>Print Receipt</span>
          </button>
        </div>
      </div>
    </div>
  )
}
