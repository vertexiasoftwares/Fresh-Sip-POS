import React, { useEffect, useState } from 'react'
import {
  Store,
  FileText,
  DollarSign,
  Package,
  Settings as SettingsIcon,
  Save,
  RotateCcw,
  Upload,
  Trash2,
  Info,
  Globe,
  Mail,
  Phone,
  ShoppingCart,
  Clock,
  RefreshCw,
  Printer,
  Layers,
  CloudUpload,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import PasswordConfirmModal from './common/PasswordConfirmModal'
import {
  getPrinterPrefs,
  savePrinterPrefs,
  triggerDesktopPrint,
} from '../utils/thermalPrinter'

const TABS = [
  { id: 'store', label: 'Store Info', icon: Store },
  { id: 'modules', label: 'Product Modules', icon: Layers },
  { id: 'receipt', label: 'Receipt & Printer', icon: FileText },
  { id: 'tax', label: 'Tax & Pricing', icon: DollarSign },
  { id: 'stock', label: 'Stock', icon: Package },
  { id: 'system', label: 'Backup & System', icon: SettingsIcon },
  { id: 'about', label: 'About', icon: Info },
]

function ToggleSwitch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
        checked ? 'bg-[#1ba83a]' : 'bg-gray-300'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  )
}

export default function SettingsPage({ onNotify }) {
  const { user, business, modules, refreshBusiness } = useAuth()
  const [activeTab, setActiveTab] = useState('store')

  const [bizForm, setBizForm] = useState({
    name: business?.name || 'Fresh Sips',
    tagline: business?.tagline || 'Beverage & Dessert POS',
    contactNumber: business?.contactNumber || '',
    address: business?.address || '',
    currency: business?.currency || 'PKR',
    timezone: business?.timezone || 'Asia/Karachi',
    receiptHeader: business?.receiptHeader || '',
    receiptFooter: business?.receiptFooter || 'Thank you for visiting!',
    logoUrl: business?.logoUrl || null,
    taxEnabled: Boolean(business?.taxEnabled),
    taxRate: Number(business?.taxRate || 0),
    creditSalesEnabled: Boolean(business?.creditSalesEnabled),
    productionEnabled: Boolean(business?.productionEnabled ?? true),
    receiptWidth: business?.receiptWidth || '80mm',
    cashierMaxDiscountPct: Number(business?.cashierMaxDiscountPct ?? 10),
    allowInsufficientStockOverride: Boolean(business?.allowInsufficientStockOverride),
  })

  const [moduleDraft, setModuleDraft] = useState(() => modules || [])
  const [isSaving, setIsSaving] = useState(false)

  const [backupConfig, setBackupConfig] = useState(null)
  const [backupHistory, setBackupHistory] = useState([])
  const [printers, setPrinters] = useState([])
  const [loadingPrinters, setLoadingPrinters] = useState(false)
  const [printerPrefs, setPrinterPrefs] = useState(() => getPrinterPrefs())
  const [runningBackup, setRunningBackup] = useState(false)
  const [restoringPath, setRestoringPath] = useState('')

  const [passwordModal, setPasswordModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    action: null,
  })

  const refreshPrinters = React.useCallback(async () => {
    if (!window.vertexiaDesktop?.getPrinters) return
    setLoadingPrinters(true)
    try {
      const list = await window.vertexiaDesktop.getPrinters()
      setPrinters(Array.isArray(list) ? list : [])
    } catch {
      // Ignore
    } finally {
      setLoadingPrinters(false)
    }
  }, [])

  const loadDesktopBackupStatus = React.useCallback(async () => {
    try {
      const res = await apiFetch('/api/backup/status')
      setBackupConfig(res.config)
      setBackupHistory(res.history || [])
      if (res.config) {
        setPrinterPrefs((prev) =>
          savePrinterPrefs({
            ...prev,
            printerName: res.config.printerName ?? prev.printerName,
            silentPrint:
              typeof res.config.silentPrint === 'boolean'
                ? res.config.silentPrint
                : prev.silentPrint,
          })
        )
      }
    } catch {
      // Ignore if unauthorized
    }
    await refreshPrinters()
  }, [refreshPrinters])

  useEffect(() => {
    loadDesktopBackupStatus()
  }, [loadDesktopBackupStatus])

  useEffect(() => {
    if (business) {
      setBizForm({
        name: business.name || 'Fresh Sips',
        tagline: business.tagline || '',
        contactNumber: business.contactNumber || '',
        address: business.address || '',
        currency: business.currency || 'PKR',
        timezone: business.timezone || 'Asia/Karachi',
        receiptHeader: business.receiptHeader || '',
        receiptFooter: business.receiptFooter || '',
        logoUrl: business.logoUrl || null,
        taxEnabled: Boolean(business.taxEnabled),
        taxRate: Number(business.taxRate || 0),
        creditSalesEnabled: Boolean(business.creditSalesEnabled),
        productionEnabled: Boolean(business.productionEnabled ?? true),
        receiptWidth: business.receiptWidth || '80mm',
        cashierMaxDiscountPct: Number(business.cashierMaxDiscountPct ?? 10),
        allowInsufficientStockOverride: Boolean(business.allowInsufficientStockOverride),
      })
    }
  }, [business])

  useEffect(() => {
    if (modules) setModuleDraft(modules)
  }, [modules])

  const handleSaveDesktopConfig = async (patch) => {
    try {
      const res = await apiFetch('/api/backup/config', { method: 'PUT', body: patch })
      setBackupConfig(res.config)
      onNotify?.('Backup & printer settings saved.')
    } catch (err) {
      onNotify?.(err.message || 'Failed to save backup/printer settings.')
    }
  }

  const updatePrinterPref = (patch) => {
    const next = savePrinterPrefs(patch)
    setPrinterPrefs(next)
    if (
      Object.prototype.hasOwnProperty.call(patch, 'printerName') ||
      Object.prototype.hasOwnProperty.call(patch, 'silentPrint')
    ) {
      handleSaveDesktopConfig({
        ...(Object.prototype.hasOwnProperty.call(patch, 'printerName')
          ? { printerName: patch.printerName }
          : {}),
        ...(Object.prototype.hasOwnProperty.call(patch, 'silentPrint')
          ? { silentPrint: patch.silentPrint }
          : {}),
      })
    }
  }

  const verifyPassword = async (password) => {
    const res = await apiFetch('/api/auth/verify-password', {
      method: 'POST',
      body: { password },
    })
    if (!res?.valid) {
      throw new Error('Incorrect password. Please try again.')
    }
  }

  const executeSaveAll = async () => {
    setIsSaving(true)
    try {
      await apiFetch('/api/business', {
        method: 'PATCH',
        body: {
          name: bizForm.name,
          tagline: bizForm.tagline,
          contactNumber: bizForm.contactNumber || null,
          address: bizForm.address || null,
          currency: bizForm.currency,
          timezone: bizForm.timezone,
          receiptHeader: bizForm.receiptHeader || null,
          receiptFooter: bizForm.receiptFooter || null,
          logoUrl: bizForm.logoUrl,
          taxEnabled: bizForm.taxEnabled,
          taxRate: Number(bizForm.taxRate) || 0,
          creditSalesEnabled: bizForm.creditSalesEnabled,
          productionEnabled: bizForm.productionEnabled,
          receiptWidth: bizForm.receiptWidth,
          cashierMaxDiscountPct: Number(bizForm.cashierMaxDiscountPct) || 0,
          allowInsufficientStockOverride: bizForm.allowInsufficientStockOverride,
        },
      })

      if (Array.isArray(moduleDraft) && moduleDraft.length > 0) {
        await apiFetch('/api/business/modules', {
          method: 'PUT',
          body: {
            modules: moduleDraft.map((m) => ({
              moduleKey: m.moduleKey,
              enabled: m.enabled,
            })),
          },
        })
      }

      savePrinterPrefs({ paperSize: bizForm.receiptWidth || '80mm' })
      await refreshBusiness()
      onNotify?.('All settings saved successfully.')
    } catch (err) {
      onNotify?.(err.message || 'Failed to save settings.')
    } finally {
      setIsSaving(false)
    }
  }

  const executeRestoreDefaults = async () => {
    setIsSaving(true)
    try {
      const defaults = {
        name: 'Fresh Sips',
        tagline: 'Beverage & Dessert POS',
        currency: 'PKR',
        timezone: 'Asia/Karachi',
        receiptHeader: '',
        receiptFooter: 'Thank you for visiting!',
        logoUrl: null,
        taxEnabled: false,
        taxRate: 0,
        creditSalesEnabled: false,
        productionEnabled: true,
        receiptWidth: '80mm',
        cashierMaxDiscountPct: 10,
        allowInsufficientStockOverride: false,
      }
      setBizForm((prev) => ({ ...prev, ...defaults }))
      setPrinterPrefs(
        savePrinterPrefs({
          printerMode: 'system',
          printerName: '',
          paperSize: '80mm',
          autoPrint: false,
          silentPrint: false,
        })
      )
      await apiFetch('/api/business', {
        method: 'PATCH',
        body: {
          ...defaults,
          contactNumber: bizForm.contactNumber || null,
          address: bizForm.address || null,
          logoUrl: null,
          receiptHeader: null,
        },
      })
      if (Array.isArray(moduleDraft) && moduleDraft.length > 0) {
        const allEnabled = moduleDraft.map((m) => ({ ...m, enabled: true }))
        setModuleDraft(allEnabled)
        await apiFetch('/api/business/modules', {
          method: 'PUT',
          body: {
            modules: allEnabled.map((m) => ({
              moduleKey: m.moduleKey,
              enabled: true,
            })),
          },
        })
      }
      await refreshBusiness()
      onNotify?.('Settings and logo restored to default.')
    } catch (err) {
      onNotify?.(err.message || 'Failed to restore default settings.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleSaveClick = () => {
    setPasswordModal({
      isOpen: true,
      title: 'Confirm Save Changes',
      message: 'Enter your password to save system settings.',
      action: executeSaveAll,
    })
  }

  const handleRestoreClick = () => {
    if (window.confirm('Are you sure you want to restore default settings?')) {
      setPasswordModal({
        isOpen: true,
        title: 'Confirm Restore Defaults',
        message: 'Enter your password to restore default settings.',
        action: executeRestoreDefaults,
      })
    }
  }

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onloadend = () => {
      setBizForm((prev) => ({ ...prev, logoUrl: reader.result }))
      onNotify?.('Logo selected. Click Save Changes to persist.')
    }
    reader.readAsDataURL(file)
  }

  const handleToggleModule = (moduleKey) => {
    setModuleDraft((prev) =>
      prev.map((m) => (m.moduleKey === moduleKey ? { ...m, enabled: !m.enabled } : m))
    )
  }

  const handleSelectBackupFolder = async () => {
    if (window.vertexiaDesktop?.selectFolder) {
      const dir = await window.vertexiaDesktop.selectFolder()
      if (dir) {
        await handleSaveDesktopConfig({ destinationDir: dir })
      }
    }
  }

  const handleBackupNow = async () => {
    setRunningBackup(true)
    try {
      const res = await apiFetch('/api/backup/run', { method: 'POST', body: {} })
      onNotify?.(`Backup created at ${res.backupPath}`)
      await loadDesktopBackupStatus()
    } catch (err) {
      onNotify?.(err.message || 'Backup failed.')
    } finally {
      setRunningBackup(false)
    }
  }

  const handleRestoreBackup = async (backupPath) => {
    if (
      !window.confirm(
        'Are you sure you want to RESTORE from this backup? A safety backup will be created first.'
      )
    ) {
      return
    }
    setRestoringPath(backupPath)
    try {
      await apiFetch('/api/backup/restore', {
        method: 'POST',
        body: { backupPath, confirm: true },
      })
      onNotify?.('Restore completed successfully. Reloading...')
      setTimeout(() => window.location.reload(), 1200)
    } catch (err) {
      onNotify?.(err.message || 'Restore failed.')
    } finally {
      setRestoringPath('')
    }
  }

  const inputClass =
    'w-full rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-800 outline-none transition focus:border-[#1ba83a] focus:ring-2 focus:ring-[#1ba83a]/15'

  return (
    <div className="flex h-full flex-col px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-bold tracking-tight text-gray-800">System Settings</h2>
          <p className="text-[13px] text-gray-500">
            Configure your beverage &amp; dessert POS system preferences
          </p>
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={handleRestoreClick}
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2 text-[13px] font-semibold text-red-600 transition-colors hover:bg-red-50"
          >
            <RotateCcw size={16} />
            <span>Restore Defaults</span>
          </button>
          <button
            type="button"
            onClick={handleSaveClick}
            disabled={isSaving}
            className="flex items-center gap-2 rounded-xl bg-[#1ba83a] px-6 py-2 text-[13px] font-bold text-white shadow-lg shadow-green-500/20 transition-colors hover:bg-[#158f30] disabled:opacity-50"
          >
            <Save size={16} />
            <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {/* Main Content: Left Sidebar Tabs + Right White Panel */}
      <div className="flex flex-1 flex-col gap-6 overflow-hidden lg:flex-row">
        {/* Sidebar Tabs */}
        <div className="w-full shrink-0 overflow-hidden rounded-2xl border border-emerald-900/10 bg-[#073314] shadow-sm lg:w-64">
          <nav className="flex flex-row gap-1 overflow-x-auto p-2.5 lg:flex-col lg:space-y-1">
            {TABS.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex shrink-0 items-center gap-3 rounded-xl px-4 py-3 text-left text-[13.5px] transition-colors ${
                    isActive
                      ? 'bg-emerald-400 font-bold text-[#073314]'
                      : 'text-emerald-50/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon
                    size={19}
                    className={isActive ? 'text-[#073314]' : 'text-emerald-200/75'}
                  />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </nav>
        </div>

        {/* Form Panel */}
        <div className="flex-1 overflow-y-auto rounded-2xl border border-gray-200/80 bg-white p-6 shadow-sm sm:p-8">
          {/* 1. Store Info */}
          {activeTab === 'store' && (
            <div className="max-w-2xl space-y-6">
              <div className="border-b border-gray-200 pb-3">
                <h3 className="text-lg font-bold text-gray-800">Store Information</h3>
                <p className="mt-0.5 text-xs text-gray-500">
                  Your shop branding, contact details, and logo shown across the POS and receipts
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Shop Name
                  </label>
                  <input
                    type="text"
                    value={bizForm.name}
                    onChange={(e) => setBizForm((f) => ({ ...f, name: e.target.value }))}
                    className={inputClass}
                    placeholder="e.g. Fresh Sips"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Tagline / Subtitle
                  </label>
                  <input
                    type="text"
                    value={bizForm.tagline}
                    onChange={(e) => setBizForm((f) => ({ ...f, tagline: e.target.value }))}
                    className={inputClass}
                    placeholder="e.g. Soda & Ice Cream Shop"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Address</label>
                  <textarea
                    value={bizForm.address}
                    onChange={(e) => setBizForm((f) => ({ ...f, address: e.target.value }))}
                    rows={3}
                    className={inputClass}
                    placeholder="Full shop address for receipts"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={bizForm.contactNumber}
                    onChange={(e) =>
                      setBizForm((f) => ({ ...f, contactNumber: e.target.value }))
                    }
                    className={inputClass}
                    placeholder="0300-1234567"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Timezone</label>
                  <select
                    value={bizForm.timezone}
                    onChange={(e) => setBizForm((f) => ({ ...f, timezone: e.target.value }))}
                    className={inputClass}
                  >
                    <option value="Asia/Karachi">Asia/Karachi (PKT)</option>
                    <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-2 block text-sm font-medium text-gray-700">Store Logo</label>
                  <div className="flex items-start gap-6">
                    <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-gray-50 p-1.5">
                      <img
                        src={bizForm.logoUrl || '/pos-logo-new.png'}
                        alt="Store Logo"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleLogoUpload}
                          className="hidden"
                          id="store-logo-upload"
                        />
                        <label
                          htmlFor="store-logo-upload"
                          className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
                        >
                          <Upload size={16} />
                          <span>Upload Logo</span>
                        </label>
                        {bizForm.logoUrl && (
                          <button
                            type="button"
                            onClick={() => setBizForm((f) => ({ ...f, logoUrl: null }))}
                            className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
                          >
                            <Trash2 size={16} />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                      <p className="mt-2 text-xs text-gray-500">
                        Recommended: Square PNG or JPG. Appears on sidebar, header, and receipts.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. Product Modules */}
          {activeTab === 'modules' && (
            <div className="max-w-3xl space-y-6">
              <div className="border-b border-gray-200 pb-3">
                <h3 className="text-lg font-bold text-gray-800">Product Modules</h3>
                <p className="mt-0.5 text-xs text-gray-500">
                  Enable or disable beverage and dessert modules for your shop. Disabled modules
                  preserve existing historical data.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {moduleDraft.map((mod) => (
                  <div
                    key={mod.moduleKey}
                    className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3.5"
                  >
                    <div>
                      <p className="text-sm font-bold text-gray-800">{mod.displayName}</p>
                      <p className="text-xs text-gray-500">{mod.moduleKey}</p>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(mod.enabled)}
                      onChange={() => handleToggleModule(mod.moduleKey)}
                      label={mod.displayName}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Receipt & Printer */}
          {activeTab === 'receipt' && (
            <div className="max-w-2xl space-y-6">
              <div className="border-b border-gray-200 pb-3">
                <h3 className="text-lg font-bold text-gray-800">Receipt Configuration</h3>
                <p className="mt-0.5 text-xs text-gray-500">
                  Customize receipt header/footer text and thermal printer behavior
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Receipt Header Text
                  </label>
                  <input
                    type="text"
                    value={bizForm.receiptHeader}
                    onChange={(e) =>
                      setBizForm((f) => ({ ...f, receiptHeader: e.target.value }))
                    }
                    className={inputClass}
                    placeholder="Greeting at top of receipt"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Receipt Footer Text
                  </label>
                  <textarea
                    value={bizForm.receiptFooter}
                    onChange={(e) =>
                      setBizForm((f) => ({ ...f, receiptFooter: e.target.value }))
                    }
                    rows={2}
                    className={inputClass}
                    placeholder="Message at bottom of receipt"
                  />
                </div>

                <div className="space-y-4 border-t border-gray-200 pt-5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-base font-bold text-gray-800">Receipt Printer</h4>
                    <button
                      type="button"
                      onClick={refreshPrinters}
                      disabled={loadingPrinters}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                      <RefreshCw size={14} className={loadingPrinters ? 'animate-spin' : ''} />
                      <span>Refresh Printers</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-gray-700">
                        Printer Mode
                      </label>
                      <select
                        value={printerPrefs.printerMode || 'system'}
                        onChange={(e) => updatePrinterPref({ printerMode: e.target.value })}
                        className={inputClass}
                      >
                        <option value="system">System Print Dialog</option>
                        <option value="thermal">Windows Thermal Printer</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-gray-700">
                        Paper Size
                      </label>
                      <select
                        value={bizForm.receiptWidth || printerPrefs.paperSize}
                        onChange={(e) => {
                          setBizForm((f) => ({ ...f, receiptWidth: e.target.value }))
                          updatePrinterPref({ paperSize: e.target.value })
                        }}
                        className={inputClass}
                      >
                        <option value="58mm">58mm</option>
                        <option value="80mm">80mm</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-gray-700">
                      Printer Name
                    </label>
                    <select
                      value={printerPrefs.printerName || ''}
                      onChange={(e) =>
                        updatePrinterPref({
                          printerName: e.target.value,
                          printerMode: e.target.value ? 'thermal' : 'system',
                        })
                      }
                      className={inputClass}
                    >
                      <option value="">Default / System Dialog</option>
                      {printers.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.displayName || p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3">
                      <span className="text-sm font-medium text-gray-700">
                        Auto print after sale
                      </span>
                      <ToggleSwitch
                        checked={Boolean(printerPrefs.autoPrint)}
                        onChange={(v) => updatePrinterPref({ autoPrint: v })}
                        label="Auto print after sale"
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3">
                      <span className="text-sm font-medium text-gray-700">
                        Silent thermal printing
                      </span>
                      <ToggleSwitch
                        checked={Boolean(printerPrefs.silentPrint)}
                        onChange={(v) => updatePrinterPref({ silentPrint: v })}
                        label="Silent thermal printing"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      await triggerDesktopPrint({
                        deviceName: printerPrefs.printerName,
                        silent: printerPrefs.silentPrint,
                      })
                      onNotify?.('Test print triggered.')
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#1ba83a] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#158f30]"
                  >
                    <Printer size={16} />
                    <span>Test Print</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 4. Tax & Pricing */}
          {activeTab === 'tax' && (
            <div className="max-w-2xl space-y-6">
              <div className="border-b border-gray-200 pb-3">
                <h3 className="text-lg font-bold text-gray-800">Tax &amp; Pricing</h3>
                <p className="mt-0.5 text-xs text-gray-500">
                  Configure sales tax, currency, cashier discount limits, and credit/production
                  modes
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Default Tax Rate (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={bizForm.taxRate}
                    onChange={(e) =>
                      setBizForm((f) => ({ ...f, taxRate: Number(e.target.value) }))
                    }
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Currency Code
                  </label>
                  <input
                    type="text"
                    value={bizForm.currency}
                    onChange={(e) => setBizForm((f) => ({ ...f, currency: e.target.value }))}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Cashier Max Discount (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={bizForm.cashierMaxDiscountPct}
                    onChange={(e) =>
                      setBizForm((f) => ({
                        ...f,
                        cashierMaxDiscountPct: Number(e.target.value),
                      }))
                    }
                    className={inputClass}
                  />
                </div>

                <div className="space-y-3 sm:col-span-2">
                  <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3.5">
                    <div>
                      <p className="text-sm font-semibold text-gray-800">Enable Tax on Orders</p>
                      <p className="text-xs text-gray-500">
                        Apply the configured tax rate to POS orders
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(bizForm.taxEnabled)}
                      onChange={(v) => setBizForm((f) => ({ ...f, taxEnabled: v }))}
                      label="Enable Tax on Orders"
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3.5">
                    <div>
                      <p className="text-sm font-semibold text-gray-800">
                        Enable Credit Sales (Udhaar)
                      </p>
                      <p className="text-xs text-gray-500">
                        Allow registered customers to buy on credit
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(bizForm.creditSalesEnabled)}
                      onChange={(v) => setBizForm((f) => ({ ...f, creditSalesEnabled: v }))}
                      label="Enable Credit Sales"
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3.5">
                    <div>
                      <p className="text-sm font-semibold text-gray-800">
                        Enable Daily Production
                      </p>
                      <p className="text-xs text-gray-500">
                        Track prepared syrups, bases, and batch expiry
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(bizForm.productionEnabled)}
                      onChange={(v) => setBizForm((f) => ({ ...f, productionEnabled: v }))}
                      label="Enable Daily Production"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 5. Stock */}
          {activeTab === 'stock' && (
            <div className="max-w-2xl space-y-6">
              <div className="border-b border-gray-200 pb-3">
                <h3 className="text-lg font-bold text-gray-800">Stock Management</h3>
                <p className="mt-0.5 text-xs text-gray-500">
                  Control inventory deduction behavior during POS checkout
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4 rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-4">
                  <div>
                    <p className="text-sm font-semibold text-gray-800">
                      Allow Insufficient Stock Override
                    </p>
                    <p className="text-xs text-gray-500">
                      Permit authorized staff to complete checkout even when tracked ingredient
                      stock is low
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={Boolean(bizForm.allowInsufficientStockOverride)}
                    onChange={(v) =>
                      setBizForm((f) => ({ ...f, allowInsufficientStockOverride: v }))
                    }
                    label="Allow Insufficient Stock Override"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 6. Backup & System */}
          {activeTab === 'system' && (
            <div className="max-w-2xl space-y-6">
              <div className="border-b border-gray-200 pb-3">
                <h3 className="text-lg font-bold text-gray-800">
                  Backup &amp; System Preferences
                </h3>
                <p className="mt-0.5 text-xs text-gray-500">
                  Configure offline PostgreSQL backups and restore points
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Backup Destination Folder
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={backupConfig?.destinationDir || ''}
                      readOnly
                      className="flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-700 outline-none"
                      placeholder="Default local backup directory"
                    />
                    <button
                      type="button"
                      onClick={handleSelectBackupFolder}
                      className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      Browse
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Auto Backup Frequency
                  </label>
                  <select
                    value={backupConfig?.frequency || 'DAILY'}
                    onChange={(e) => handleSaveDesktopConfig({ frequency: e.target.value })}
                    className={inputClass}
                  >
                    <option value="DAILY">Daily</option>
                    <option value="WEEKLY">Weekly</option>
                  </select>
                </div>

                <div className="flex items-end">
                  <div className="flex w-full items-center justify-between rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-2.5">
                    <span className="text-sm font-medium text-gray-700">Enable Auto Backup</span>
                    <ToggleSwitch
                      checked={Boolean(backupConfig?.autoBackupEnabled)}
                      onChange={(v) => handleSaveDesktopConfig({ autoBackupEnabled: v })}
                      label="Enable Auto Backup"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-gray-200 pt-5">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h4 className="text-base font-bold text-gray-800">Local Backups</h4>
                    <p className="text-xs text-gray-500">
                      PostgreSQL pg_dump snapshots &amp; uploaded assets
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleBackupNow}
                    disabled={runningBackup}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#1ba83a] px-4 py-2 text-sm font-bold text-white hover:bg-[#158f30] disabled:opacity-50"
                  >
                    <CloudUpload size={16} />
                    <span>{runningBackup ? 'Backing Up...' : 'Backup Now'}</span>
                  </button>
                </div>

                <div className="max-h-60 space-y-2 overflow-y-auto rounded-xl border border-gray-200 bg-gray-50 p-3">
                  {backupHistory.length === 0 ? (
                    <div className="py-4 text-center text-sm text-gray-500">
                      No backups found yet
                    </div>
                  ) : (
                    backupHistory.map((b) => (
                      <div
                        key={b.path}
                        className="flex items-center justify-between rounded-xl border border-gray-200 bg-white p-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-gray-800">
                            {b.businessName}
                          </p>
                          <p className="text-xs text-gray-500">
                            {new Date(b.createdAt).toLocaleString()}
                          </p>
                        </div>
                        {user?.role === 'OWNER' && (
                          <button
                            type="button"
                            disabled={Boolean(restoringPath)}
                            onClick={() => handleRestoreBackup(b.path)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            <RotateCcw size={13} />
                            <span>{restoringPath === b.path ? 'Restoring...' : 'Restore'}</span>
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 7. About */}
          {activeTab === 'about' && (
            <div className="max-w-4xl space-y-6">
              <div className="flex flex-col justify-between gap-3 border-b border-gray-200 pb-5 sm:flex-row sm:items-end">
                <div>
                  <p className="text-xs font-bold tracking-wider text-emerald-600 uppercase">
                    Product information
                  </p>
                  <h3 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                    About Fresh Sips — Vertexia POS
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    A focused workspace for everyday beverage &amp; dessert shop operations.
                  </p>
                </div>
                <span className="w-fit rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                  Version 1.0.3
                </span>
              </div>

              <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-6 shadow-sm">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#073314] text-emerald-300 shadow-sm">
                    <Package size={27} />
                  </div>
                  <div>
                    <h4 className="text-xl font-bold text-slate-900">Fresh Sips — Vertexia POS</h4>
                    <p className="mt-1 font-medium text-emerald-700">
                      Beverage &amp; Dessert Point of Sale &amp; Inventory Management
                    </p>
                    <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
                      A complete offline-first POS solution designed to simplify sales, custom
                      recipes, batch production, suppliers, customer credit, and daily cash
                      operations.
                    </p>
                  </div>
                </div>
              </div>

              <section>
                <div className="mb-3 flex items-center gap-2">
                  <ShoppingCart size={17} className="text-emerald-600" />
                  <h4 className="text-base font-bold text-slate-900">Key features</h4>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    [ShoppingCart, 'POS & Fast Billing'],
                    [Package, 'Smart Inventory & Recipes'],
                    [Clock, 'Batch & Expiry Tracking'],
                    [FileText, 'Purchase Management'],
                    [RotateCcw, 'Returns & Cash Shifts'],
                    [Globe, 'Offline-First Architecture'],
                  ].map(([Icon, label]) => (
                    <div
                      key={label}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                        <Icon size={17} />
                      </span>
                      <span className="text-sm font-semibold text-slate-700">{label}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">
                  Developed by
                </p>
                <div className="mt-3 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <h4 className="text-lg font-bold text-slate-900">Vertexia Agency</h4>
                    <p className="mt-1 text-sm text-slate-500">
                      Product development and software partner
                    </p>
                  </div>
                  <div className="grid gap-2 text-sm sm:grid-cols-3 lg:text-right">
                    <a
                      href="https://www.vertexiaagency.com"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 font-semibold text-emerald-600 hover:text-emerald-700 lg:justify-end"
                    >
                      <Globe size={15} />
                      www.vertexiaagency.com
                    </a>
                    <a
                      href="mailto:office@vertexiaagency.com"
                      className="flex items-center gap-2 font-semibold text-slate-600 hover:text-emerald-700 lg:justify-end"
                    >
                      <Mail size={15} />
                      office@vertexiaagency.com
                    </a>
                    <a
                      href="tel:+923172981931"
                      className="flex items-center gap-2 font-semibold text-slate-600 hover:text-emerald-700 lg:justify-end"
                    >
                      <Phone size={15} />
                      +92 317 298 1931
                    </a>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>

      {/* Password Confirmation Modal */}
      <PasswordConfirmModal
        isOpen={passwordModal.isOpen}
        title={passwordModal.title}
        message={passwordModal.message}
        onClose={() => setPasswordModal((prev) => ({ ...prev, isOpen: false, action: null }))}
        onConfirm={async (password) => {
          await verifyPassword(password)
          if (typeof passwordModal.action === 'function') {
            await passwordModal.action()
          }
        }}
      />
    </div>
  )
}
