import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CupSoda,
  Plus,
  Pencil,
  Archive,
  RotateCcw,
  Sliders,
  ChefHat,
  Search,
  Upload,
  X,
  Trash2,
  Check,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { formatPKR } from '../utils/formatters'
import { resolveProductImage } from '../utils/productImage'

const MODULE_META = {
  SODA: {
    label: 'Soda',
    addLabel: 'Add Soda',
    flavourLabel: 'Flavour',
    flavourPlaceholder: 'e.g. Blue Lagoon, Strawberry',
    sizePlaceholder: 'Regular / Large',
    unitHint: 'ml',
  },
  ICE_CREAM: {
    label: 'Ice Cream',
    addLabel: 'Add Ice Cream',
    flavourLabel: 'Flavour',
    flavourPlaceholder: 'e.g. Belgian Chocolate, Mango',
    sizePlaceholder: 'Single Scoop / Double Scoop / Cup / Cone',
    unitHint: 'scoop',
  },
  MILKSHAKES: {
    label: 'Milkshakes',
    addLabel: 'Add Milkshake',
    flavourLabel: 'Flavour',
    flavourPlaceholder: 'e.g. Oreo, Mango, KitKat',
    sizePlaceholder: 'Regular / Large',
    unitHint: 'ml',
  },
  JUICES: {
    label: 'Juices',
    addLabel: 'Add Juice',
    flavourLabel: 'Fruit Type',
    flavourPlaceholder: 'e.g. Fresh Orange, Apple, Pomegranate',
    sizePlaceholder: 'Small / Medium / Large',
    unitHint: 'ml',
  },
  DESSERTS: {
    label: 'Desserts',
    addLabel: 'Add Dessert',
    flavourLabel: 'Variant / Flavour',
    flavourPlaceholder: 'e.g. Fudge Brownie, Sundae',
    sizePlaceholder: 'Single / Sharing',
    unitHint: 'g',
  },
  OTHER_PRODUCTS: {
    label: 'Other Products',
    addLabel: 'Add Other Product',
    flavourLabel: 'Type / Flavour',
    flavourPlaceholder: 'e.g. Mineral Water, Chips',
    sizePlaceholder: '500ml / Pack',
    unitHint: 'piece',
  },
}

const UNITS = ['PIECE', 'GRAM', 'KILOGRAM', 'MILLILITRE', 'LITRE']

const EMPTY_PRODUCT_FORM = {
  id: null,
  moduleKey: 'SODA',
  name: '',
  flavour: '',
  description: '',
  imageUrl: '',
  sellingPrice: '',
  costPrice: '',
  sku: '',
  barcode: '',
  isActive: true,
  isAvailable: true,
  trackingMode: 'NONE',
  directInventoryItemId: '',
  directConsumeQty: '1',
  directConsumeUnit: 'PIECE',
  variants: [],
  modifierGroupIds: [],
}

export default function ProductsPage({ searchQuery = '', onNotify }) {
  const { user, modules } = useAuth()
  const canEdit = user?.role === 'OWNER' || user?.role === 'MANAGER'

  const [products, setProducts] = useState([])
  const [modifierGroups, setModifierGroups] = useState([])
  const [inventoryItems, setInventoryItems] = useState([])
  const [loading, setLoading] = useState(true)

  const [moduleFilter, setModuleFilter] = useState('ALL')
  const [localSearch, setLocalSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)

  const [productModalOpen, setProductModalOpen] = useState(false)
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM)
  const [savingProduct, setSavingProduct] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)

  const [modifierModalOpen, setModifierModalOpen] = useState(false)
  const [modForm, setModForm] = useState({
    id: null,
    name: '',
    required: false,
    minSelect: 0,
    maxSelect: 1,
    multiSelect: false,
    options: [{ name: '', additionalPrice: 0, isAvailable: true }],
  })
  const [savingMod, setSavingMod] = useState(false)

  const [recipeTarget, setRecipeTarget] = useState(null)
  const [recipeData, setRecipeData] = useState(null)
  const [recipeVariantId, setRecipeVariantId] = useState('')
  const [recipeRows, setRecipeRows] = useState([])
  const [savingRecipe, setSavingRecipe] = useState(false)

  const imageInputRef = useRef(null)

  const enabledModules = useMemo(
    () => (modules || []).filter((m) => m.enabled),
    [modules]
  )

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [prodRes, modRes, invRes] = await Promise.all([
        apiFetch(`/api/catalog/products?includeArchived=${showArchived}`),
        apiFetch('/api/catalog/modifiers'),
        apiFetch('/api/inventory/items').catch(() => ({ items: [] })),
      ])
      setProducts(prodRes.products || [])
      setModifierGroups(modRes.modifierGroups || [])
      setInventoryItems(invRes.items || [])
    } catch (err) {
      onNotify?.(err.message || 'Failed to load catalog.')
    } finally {
      setLoading(false)
    }
  }, [showArchived, onNotify])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const filteredProducts = useMemo(() => {
    const q = (localSearch || searchQuery).trim().toLowerCase()
    return products.filter((p) => {
      const matchMod = moduleFilter === 'ALL' || p.moduleKey === moduleFilter
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.flavour || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      return matchMod && matchQ
    })
  }, [products, moduleFilter, localSearch, searchQuery])

  const openCreateForModule = (moduleKey) => {
    setProductForm({
      ...EMPTY_PRODUCT_FORM,
      moduleKey,
    })
    setProductModalOpen(true)
  }

  const openEditProduct = (p) => {
    setProductForm({
      id: p.id,
      moduleKey: p.moduleKey,
      name: p.name,
      flavour: p.flavour || '',
      description: p.description || '',
      imageUrl: p.imageUrl || '',
      sellingPrice: String(p.sellingPrice ?? 0),
      costPrice: p.costPrice !== null && p.costPrice !== undefined ? String(p.costPrice) : '',
      sku: p.sku || '',
      barcode: p.barcode || '',
      isActive: p.isActive,
      isAvailable: p.isAvailable,
      trackingMode: p.trackingMode || 'NONE',
      directInventoryItemId: p.directInventoryItemId || '',
      directConsumeQty: p.directConsumeQty ? String(p.directConsumeQty) : '1',
      directConsumeUnit: p.directConsumeUnit || 'PIECE',
      variants: (p.variants || []).map((v) => ({
        name: v.name,
        servingQty: v.servingQty ? String(v.servingQty) : '',
        servingUnit: v.servingUnit || '',
        sellingPrice: String(v.sellingPrice),
        sku: v.sku || '',
        isAvailable: v.isAvailable,
      })),
      modifierGroupIds: (p.modifierGroups || []).map((g) => g.id),
    })
    setProductModalOpen(true)
  }

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingImage(true)
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
      const res = await apiFetch('/api/uploads/product-image', {
        method: 'POST',
        body: { dataUrl },
      })
      setProductForm((f) => ({ ...f, imageUrl: res.imageUrl }))
      onNotify?.('Product image uploaded.')
    } catch (err) {
      onNotify?.(err.message || 'Image upload failed.')
    } finally {
      setUploadingImage(false)
    }
  }

  const handleSaveProduct = async (e) => {
    e.preventDefault()
    setSavingProduct(true)
    try {
      const payload = {
        moduleKey: productForm.moduleKey,
        name: productForm.name.trim(),
        flavour: productForm.flavour.trim() || null,
        description: productForm.description.trim() || null,
        imageUrl:
          productForm.imageUrl ||
          resolveProductImage({
            name: productForm.name,
            flavour: productForm.flavour,
            moduleKey: productForm.moduleKey,
          }),
        sellingPrice: Number(productForm.sellingPrice) || 0,
        costPrice: productForm.costPrice !== '' ? Number(productForm.costPrice) : null,
        sku: productForm.sku.trim() || null,
        barcode: productForm.barcode.trim() || null,
        isActive: productForm.isActive,
        isAvailable: productForm.isAvailable,
        trackingMode: productForm.trackingMode,
        directInventoryItemId:
          productForm.trackingMode === 'DIRECT' ? productForm.directInventoryItemId || null : null,
        directConsumeQty:
          productForm.trackingMode === 'DIRECT' ? Number(productForm.directConsumeQty) || 1 : null,
        directConsumeUnit:
          productForm.trackingMode === 'DIRECT' ? productForm.directConsumeUnit : null,
        variants: productForm.variants
          .filter((v) => v.name.trim())
          .map((v, idx) => ({
            name: v.name.trim(),
            servingQty: v.servingQty !== '' ? Number(v.servingQty) : null,
            servingUnit: v.servingUnit.trim() || null,
            sellingPrice: Number(v.sellingPrice) || 0,
            sku: v.sku.trim() || null,
            isAvailable: v.isAvailable !== false,
            sortOrder: idx,
          })),
        modifierGroupIds: productForm.modifierGroupIds,
      }

      if (productForm.id) {
        await apiFetch(`/api/catalog/products/${productForm.id}`, {
          method: 'PATCH',
          body: payload,
        })
        onNotify?.(`Updated "${payload.name}".`)
      } else {
        await apiFetch('/api/catalog/products', {
          method: 'POST',
          body: payload,
        })
        onNotify?.(`Created "${payload.name}".`)
      }
      setProductModalOpen(false)
      await loadAll()
    } catch (err) {
      onNotify?.(err.message || 'Failed to save product.')
    } finally {
      setSavingProduct(false)
    }
  }

  const handleToggleArchive = async (p) => {
    try {
      await apiFetch(`/api/catalog/products/${p.id}/archive`, {
        method: 'PATCH',
        body: { isArchived: !p.isArchived },
      })
      onNotify?.(p.isArchived ? `Restored "${p.name}".` : `Archived "${p.name}".`)
      await loadAll()
    } catch (err) {
      onNotify?.(err.message || 'Failed to update archive status.')
    }
  }

  const openRecipeModal = async (p) => {
    setRecipeTarget(p)
    setRecipeVariantId('')
    try {
      const data = await apiFetch(`/api/recipes/${p.id}`)
      setRecipeData(data)
      setRecipeRows(
        (data.baseRecipe?.items || []).map((i) => ({
          inventoryItemId: i.inventoryItemId,
          quantity: String(i.quantity),
          unit: i.unit,
        }))
      )
    } catch (err) {
      onNotify?.(err.message || 'Failed to load recipe.')
    }
  }

  const handleSelectRecipeVariant = (variantId) => {
    setRecipeVariantId(variantId)
    if (!recipeData) return
    const items = variantId
      ? recipeData.variantRecipes?.find((v) => v.variantId === variantId)?.items || []
      : recipeData.baseRecipe?.items || []
    setRecipeRows(
      items.map((i) => ({
        inventoryItemId: i.inventoryItemId,
        quantity: String(i.quantity),
        unit: i.unit,
      }))
    )
  }

  const handleSaveRecipe = async (e) => {
    e.preventDefault()
    if (!recipeTarget) return
    setSavingRecipe(true)
    try {
      const res = await apiFetch(`/api/recipes/${recipeTarget.id}`, {
        method: 'PUT',
        body: {
          variantId: recipeVariantId || null,
          items: recipeRows
            .filter((r) => r.inventoryItemId && Number(r.quantity) > 0)
            .map((r) => ({
              inventoryItemId: r.inventoryItemId,
              quantity: Number(r.quantity),
              unit: r.unit,
            })),
        },
      })
      onNotify?.(
        res.estimatedCost !== null
          ? `Recipe saved. Estimated cost: ${formatPKR(res.estimatedCost)}`
          : 'Recipe saved (cost unknown until all ingredients have unit costs).'
      )
      await openRecipeModal(recipeTarget)
      await loadAll()
    } catch (err) {
      onNotify?.(err.message || 'Failed to save recipe.')
    } finally {
      setSavingRecipe(false)
    }
  }

  const handleSaveModifierGroup = async (e) => {
    e.preventDefault()
    setSavingMod(true)
    try {
      const payload = {
        name: modForm.name.trim(),
        required: modForm.required,
        minSelect: Number(modForm.minSelect) || 0,
        maxSelect: Number(modForm.maxSelect) || 1,
        multiSelect: modForm.multiSelect,
        options: modForm.options
          .filter((o) => o.name.trim())
          .map((o, idx) => ({
            name: o.name.trim(),
            additionalPrice: Number(o.additionalPrice) || 0,
            isAvailable: o.isAvailable !== false,
            sortOrder: idx,
          })),
      }
      if (modForm.id) {
        await apiFetch(`/api/catalog/modifiers/${modForm.id}`, {
          method: 'PATCH',
          body: payload,
        })
        onNotify?.(`Updated modifier group "${payload.name}".`)
      } else {
        await apiFetch('/api/catalog/modifiers', {
          method: 'POST',
          body: payload,
        })
        onNotify?.(`Created modifier group "${payload.name}".`)
      }
      setModForm({
        id: null,
        name: '',
        required: false,
        minSelect: 0,
        maxSelect: 1,
        multiSelect: false,
        options: [{ name: '', additionalPrice: 0, isAvailable: true }],
      })
      await loadAll()
    } catch (err) {
      onNotify?.(err.message || 'Failed to save modifier group.')
    } finally {
      setSavingMod(false)
    }
  }

  const activeMeta = MODULE_META[productForm.moduleKey] || MODULE_META.SODA

  return (
    <div className="w-full flex-1 space-y-4 px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CupSoda className="h-8 w-8 text-[#0f5a23]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-[#111827]">
              Products &amp; Menu
            </h1>
            <p className="text-[12px] font-medium text-[#4b5563]">
              Configure products, serving sizes, modifiers, and recipes
            </p>
          </div>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setModifierModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe6e1] bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#111827] shadow-sm hover:bg-[#f4f8f5]"
            >
              <Sliders className="h-4 w-4 text-[#0f5a23]" />
              <span>Modifier Groups</span>
            </button>
            {enabledModules.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  openCreateForModule(
                    moduleFilter !== 'ALL' ? moduleFilter : enabledModules[0].moduleKey
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1b7a2f] px-4 py-2 text-[13px] font-bold text-white shadow-sm hover:bg-[#166a27]"
              >
                <Plus className="h-4 w-4" strokeWidth={2.5} />
                <span>Add Product</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Category Count Summary Cards in One Row */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <button
          type="button"
          onClick={() => setModuleFilter('ALL')}
          className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
            moduleFilter === 'ALL'
              ? 'border-[#1b7a2f] bg-[#edf7ef] shadow-sm'
              : 'border-gray-200/80 bg-white hover:border-[#b5e1bf]'
          }`}
        >
          <span className="text-[11px] font-semibold tracking-wide text-gray-500 uppercase">
            All Products
          </span>
          <span className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">
            {products.length}
          </span>
        </button>
        {enabledModules.map((m) => {
          const count = products.filter((p) => p.moduleKey === m.moduleKey).length
          const active = moduleFilter === m.moduleKey
          return (
            <button
              key={m.moduleKey}
              type="button"
              onClick={() => setModuleFilter(m.moduleKey)}
              className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                active
                  ? 'border-[#1b7a2f] bg-[#edf7ef] shadow-sm'
                  : 'border-gray-200/80 bg-white hover:border-[#b5e1bf]'
              }`}
            >
              <span className="truncate text-[11px] font-semibold tracking-wide text-gray-500 uppercase">
                {m.label}
              </span>
              <span className="mt-1 text-2xl font-bold text-[#1b7a2f] tabular-nums">
                {count}
              </span>
            </button>
          )
        })}
      </section>

      {/* Filters + Search */}
      <div className="dashboard-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setModuleFilter('ALL')}
              className={`rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition ${
                moduleFilter === 'ALL'
                  ? 'border-[#126825] bg-[#126825] text-white'
                  : 'border-[#e6ede8] bg-[#f8faf8] text-[#1f2937] hover:bg-[#edf3ee]'
              }`}
            >
              All ({products.length})
            </button>
            {enabledModules.map((m) => (
              <button
                key={m.moduleKey}
                type="button"
                onClick={() => setModuleFilter(m.moduleKey)}
                className={`rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition ${
                  moduleFilter === m.moduleKey
                    ? 'border-[#126825] bg-[#126825] text-white'
                    : 'border-[#e6ede8] bg-[#f8faf8] text-[#1f2937] hover:bg-[#edf3ee]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-[#374151]">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded accent-[#0f5a23]"
              />
              <span>Show Archived</span>
            </label>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6b7280]" />
              <input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search products..."
                className="w-full rounded-full border border-[#e3eae5] bg-white py-1.5 pr-3 pl-8 text-[12px] outline-none focus:border-[#1b7a2f]"
              />
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full table-auto border-collapse text-left">
            <thead>
              <tr className="border-b border-[#edf2ee] text-[11.5px] font-bold text-[#1f2937]">
                <th className="py-2.5 pr-2">Product</th>
                <th className="py-2.5 pr-2">Module</th>
                <th className="py-2.5 pr-2">Variants</th>
                <th className="py-2.5 pr-2">Price</th>
                <th className="py-2.5 pr-2">Tracking</th>
                <th className="py-2.5 pr-2">Status</th>
                {canEdit && <th className="py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff3f0]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[13px] text-[#6b7280]">
                    Loading products...
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[13px] text-[#6b7280]">
                    No products found. Use the Add buttons above to create your first product.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => (
                  <tr key={p.id} className="h-[52px] transition hover:bg-[#f7faf8]">
                    <td className="py-2 pr-2">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={resolveProductImage({
                            name: p.name,
                            flavour: p.flavour,
                            moduleKey: p.moduleKey,
                            imageUrl: p.imageUrl,
                          })}
                          alt={p.name}
                          className="h-9 w-9 rounded-lg border border-[#e3eae5] object-cover"
                        />
                        <div>
                          <p className="text-[12.5px] font-semibold text-[#111827]">{p.name}</p>
                          <p className="text-[10.5px] text-[#6b7280]">
                            {p.flavour || p.sku || 'Standard'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2 pr-2">
                      <span className="rounded-full bg-[#e3f4e6] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#156d29]">
                        {MODULE_META[p.moduleKey]?.label || p.moduleKey}
                      </span>
                    </td>
                    <td className="py-2 pr-2 text-[12px] text-[#374151]">
                      {p.variants?.length > 0
                        ? `${p.variants.length} sizes`
                        : 'Direct price'}
                    </td>
                    <td className="py-2 pr-2 text-[12.5px] font-semibold text-[#111827]">
                      {p.variants?.length > 0
                        ? `${formatPKR(Math.min(...p.variants.map((v) => v.sellingPrice)))}+`
                        : formatPKR(p.sellingPrice)}
                    </td>
                    <td className="py-2 pr-2 text-[11px] font-semibold text-[#374151]">
                      {p.trackingMode}
                    </td>
                    <td className="py-2 pr-2">
                      {p.isArchived ? (
                        <span className="rounded-full bg-[#eef1ef] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#4b5563]">
                          Archived
                        </span>
                      ) : p.isActive && p.isAvailable ? (
                        <span className="rounded-full bg-[#ddf3e1] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#156d29]">
                          Available
                        </span>
                      ) : (
                        <span className="rounded-full bg-[#fff1d9] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#b86e0c]">
                          Unavailable
                        </span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openRecipeModal(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#e5ebe7] bg-white px-2 py-1 text-[11px] font-semibold text-[#0f5a23] hover:bg-[#f2f7f3]"
                            title="Configure Recipe"
                          >
                            <ChefHat className="h-3.5 w-3.5" />
                            <span>Recipe</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white text-[#1f2937] hover:bg-[#f2f7f3]"
                            aria-label="Edit product"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleArchive(p)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white text-[#4b5563] hover:bg-[#f2f7f3]"
                            aria-label={p.isArchived ? 'Restore product' : 'Archive product'}
                            title={p.isArchived ? 'Restore' : 'Archive'}
                          >
                            {p.isArchived ? (
                              <RotateCcw className="h-3.5 w-3.5" />
                            ) : (
                              <Archive className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Product Create/Edit Modal */}
      {productModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setProductModalOpen(false)}
        >
          <form
            onSubmit={handleSaveProduct}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#e6ede8] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h2 className="text-[17px] font-bold text-[#111827]">
                {productForm.id ? `Edit ${activeMeta.label}` : 'Add Product'}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="rounded-lg p-1 text-[#6b7280] hover:bg-[#f3f6f4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!productForm.id && enabledModules.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5 border-b border-gray-100 pb-3">
                {enabledModules.map((m) => {
                  const active = productForm.moduleKey === m.moduleKey
                  return (
                    <button
                      key={m.moduleKey}
                      type="button"
                      onClick={() =>
                        setProductForm((f) => ({
                          ...f,
                          moduleKey: m.moduleKey,
                          categoryId: '',
                        }))
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-[#1b7a2f] text-white shadow-xs'
                          : 'bg-gray-100 text-gray-600 hover:bg-[#edf7ef] hover:text-[#0f5621]'
                      }`}
                    >
                      {m.label}
                    </button>
                  )
                })}
              </div>
            )}

            <div className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Product Name *
                  <input
                    type="text"
                    required
                    value={productForm.name}
                    onChange={(e) => setProductForm((f) => ({ ...f, name: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[13px] outline-none focus:border-[#1b7a2f]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  {activeMeta.flavourLabel}
                  <input
                    type="text"
                    value={productForm.flavour}
                    onChange={(e) => setProductForm((f) => ({ ...f, flavour: e.target.value }))}
                    placeholder={activeMeta.flavourPlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[13px] outline-none focus:border-[#1b7a2f]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Base Price (PKR) *
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={productForm.sellingPrice}
                    onChange={(e) =>
                      setProductForm((f) => ({ ...f, sellingPrice: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[13px] outline-none focus:border-[#1b7a2f]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Cost Price (PKR)
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={productForm.costPrice}
                    onChange={(e) => setProductForm((f) => ({ ...f, costPrice: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[13px] outline-none focus:border-[#1b7a2f]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  SKU
                  <input
                    type="text"
                    value={productForm.sku}
                    onChange={(e) => setProductForm((f) => ({ ...f, sku: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[13px] outline-none focus:border-[#1b7a2f]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Tracking Mode
                  <select
                    value={productForm.trackingMode}
                    onChange={(e) =>
                      setProductForm((f) => ({ ...f, trackingMode: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12.5px] outline-none focus:border-[#1b7a2f]"
                  >
                    <option value="NONE">None</option>
                    <option value="DIRECT">Direct Stock</option>
                    <option value="RECIPE">Recipe</option>
                  </select>
                </label>
              </div>

              {productForm.trackingMode === 'DIRECT' && (
                <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e7ede8] bg-[#f8faf8] p-3 sm:grid-cols-3">
                  <label className="block text-[11px] font-semibold text-[#1f2937]">
                    Inventory Item *
                    <select
                      required
                      value={productForm.directInventoryItemId}
                      onChange={(e) =>
                        setProductForm((f) => ({ ...f, directInventoryItemId: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-1.5 text-[12px]"
                    >
                      <option value="">Select item</option>
                      {inventoryItems.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.name} ({inv.baseUnit})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] font-semibold text-[#1f2937]">
                    Consume Qty *
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      required
                      value={productForm.directConsumeQty}
                      onChange={(e) =>
                        setProductForm((f) => ({ ...f, directConsumeQty: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-1.5 text-[12px]"
                    />
                  </label>
                  <label className="block text-[11px] font-semibold text-[#1f2937]">
                    Unit *
                    <select
                      value={productForm.directConsumeUnit}
                      onChange={(e) =>
                        setProductForm((f) => ({ ...f, directConsumeUnit: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-1.5 text-[12px]"
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {/* Variants / Sizes */}
              <div className="rounded-xl border border-[#e7ede8] bg-[#fafcfb] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold text-[#0d4d1e]">
                    Serving Sizes / Variants (Optional)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setProductForm((f) => ({
                        ...f,
                        variants: [
                          ...f.variants,
                          {
                            name: '',
                            servingQty: '',
                            servingUnit: activeMeta.unitHint,
                            sellingPrice: f.sellingPrice || '0',
                            sku: '',
                            isAvailable: true,
                          },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[#e3f4e6] px-2.5 py-1 text-[11px] font-semibold text-[#0d4d1e]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Size / Variant</span>
                  </button>
                </div>
                {productForm.variants.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {productForm.variants.map((v, idx) => (
                      <div key={idx} className="grid grid-cols-12 items-center gap-2">
                        <input
                          type="text"
                          placeholder={activeMeta.sizePlaceholder}
                          value={v.name}
                          onChange={(e) =>
                            setProductForm((f) => ({
                              ...f,
                              variants: f.variants.map((row, i) =>
                                i === idx ? { ...row, name: e.target.value } : row
                              ),
                            }))
                          }
                          className="col-span-4 rounded-lg border border-[#dfe6e1] bg-white px-2.5 py-1.5 text-[12px]"
                        />
                        <input
                          type="number"
                          placeholder="Qty"
                          value={v.servingQty}
                          onChange={(e) =>
                            setProductForm((f) => ({
                              ...f,
                              variants: f.variants.map((row, i) =>
                                i === idx ? { ...row, servingQty: e.target.value } : row
                              ),
                            }))
                          }
                          className="col-span-2 rounded-lg border border-[#dfe6e1] bg-white px-2 py-1.5 text-[12px]"
                        />
                        <input
                          type="text"
                          placeholder="Unit"
                          value={v.servingUnit}
                          onChange={(e) =>
                            setProductForm((f) => ({
                              ...f,
                              variants: f.variants.map((row, i) =>
                                i === idx ? { ...row, servingUnit: e.target.value } : row
                              ),
                            }))
                          }
                          className="col-span-2 rounded-lg border border-[#dfe6e1] bg-white px-2 py-1.5 text-[12px]"
                        />
                        <input
                          type="number"
                          placeholder="Price"
                          value={v.sellingPrice}
                          onChange={(e) =>
                            setProductForm((f) => ({
                              ...f,
                              variants: f.variants.map((row, i) =>
                                i === idx ? { ...row, sellingPrice: e.target.value } : row
                              ),
                            }))
                          }
                          className="col-span-3 rounded-lg border border-[#dfe6e1] bg-white px-2 py-1.5 text-[12px]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm((f) => ({
                              ...f,
                              variants: f.variants.filter((_, i) => i !== idx),
                            }))
                          }
                          className="col-span-1 flex justify-center text-[#d32f2f]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Attach Modifier Groups */}
              {modifierGroups.length > 0 && (
                <div className="rounded-xl border border-[#e7ede8] bg-[#fafcfb] p-3">
                  <p className="text-[12px] font-bold text-[#0d4d1e]">
                    Modifier Groups (Toppings, Extras, Preferences)
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {modifierGroups.map((g) => {
                      const checked = productForm.modifierGroupIds.includes(g.id)
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() =>
                            setProductForm((f) => ({
                              ...f,
                              modifierGroupIds: checked
                                ? f.modifierGroupIds.filter((id) => id !== g.id)
                                : [...f.modifierGroupIds, g.id],
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-semibold ${
                            checked
                              ? 'border-[#127227] bg-[#e3f4e6] text-[#0d4d1e]'
                              : 'border-[#dfe6e1] bg-white text-[#4b5563]'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                          <span>{g.name}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Image & Toggles */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    disabled={uploadingImage}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe6e1] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#111827] hover:bg-[#f4f8f5]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#156d29]" />
                    <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
                  </button>
                  <img
                    src={
                      productForm.imageUrl ||
                      resolveProductImage({
                        name: productForm.name,
                        flavour: productForm.flavour,
                        moduleKey: productForm.moduleKey,
                      })
                    }
                    alt="Preview"
                    className="h-9 w-9 rounded-lg border border-[#dfe6e1] object-cover"
                  />
                </div>

                <div className="flex items-center gap-4 text-[12px] font-semibold text-[#1f2937]">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={productForm.isActive}
                      onChange={(e) =>
                        setProductForm((f) => ({ ...f, isActive: e.target.checked }))
                      }
                      className="rounded accent-[#0f5a23]"
                    />
                    <span>Active</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={productForm.isAvailable}
                      onChange={(e) =>
                        setProductForm((f) => ({ ...f, isAvailable: e.target.checked }))
                      }
                      className="rounded accent-[#0f5a23]"
                    />
                    <span>Available</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold text-[#374151]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="rounded-xl bg-[#0d4d1e] px-5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#14652a] disabled:opacity-60"
              >
                {savingProduct ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modifier Group Manager Modal */}
      {modifierModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setModifierModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#e6ede8] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h2 className="text-[17px] font-bold text-[#111827]">Modifier Groups</h2>
              <button
                type="button"
                onClick={() => setModifierModalOpen(false)}
                className="rounded-lg p-1 text-[#6b7280] hover:bg-[#f3f6f4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {modifierGroups.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between rounded-xl border border-[#e7ede8] bg-[#f8faf8] px-3 py-2"
                >
                  <div>
                    <p className="text-[13px] font-bold text-[#111827]">{g.name}</p>
                    <p className="text-[11px] text-[#6b7280]">
                      {g.required ? 'Required' : 'Optional'} • {g.multiSelect ? 'Multi' : 'Single'} •{' '}
                      {g.options.map((o) => `${o.name} (+${o.additionalPrice})`).join(', ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setModForm({
                        id: g.id,
                        name: g.name,
                        required: g.required,
                        minSelect: g.minSelect,
                        maxSelect: g.maxSelect,
                        multiSelect: g.multiSelect,
                        options: g.options.map((o) => ({
                          name: o.name,
                          additionalPrice: o.additionalPrice,
                          isAvailable: o.isAvailable,
                        })),
                      })
                    }
                    className="rounded-lg border border-[#dfe6e1] bg-white px-2.5 py-1 text-[11px] font-semibold"
                  >
                    Edit
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleSaveModifierGroup} className="mt-4 space-y-3 border-t border-[#edf2ee] pt-4">
              <h3 className="text-[13.5px] font-bold text-[#0d4d1e]">
                {modForm.id ? 'Edit Modifier Group' : 'Create Modifier Group'}
              </h3>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <input
                  type="text"
                  required
                  placeholder="Group Name (e.g. Toppings)"
                  value={modForm.name}
                  onChange={(e) => setModForm((f) => ({ ...f, name: e.target.value }))}
                  className="col-span-2 rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Min"
                  value={modForm.minSelect}
                  onChange={(e) => setModForm((f) => ({ ...f, minSelect: e.target.value }))}
                  className="rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                />
                <input
                  type="number"
                  min="1"
                  placeholder="Max"
                  value={modForm.maxSelect}
                  onChange={(e) => setModForm((f) => ({ ...f, maxSelect: e.target.value }))}
                  className="rounded-xl border border-[#dfe6e1] px-3 py-1.5 text-[12.5px]"
                />
              </div>
              <div className="flex items-center gap-4 text-[12px] font-semibold">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={modForm.required}
                    onChange={(e) => setModForm((f) => ({ ...f, required: e.target.checked }))}
                  />
                  <span>Required</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={modForm.multiSelect}
                    onChange={(e) => setModForm((f) => ({ ...f, multiSelect: e.target.checked }))}
                  />
                  <span>Multi-Select</span>
                </label>
              </div>
              <div className="space-y-2">
                {modForm.options.map((opt, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Option name (e.g. Extra Oreo)"
                      value={opt.name}
                      onChange={(e) =>
                        setModForm((f) => ({
                          ...f,
                          options: f.options.map((o, i) =>
                            i === idx ? { ...o, name: e.target.value } : o
                          ),
                        }))
                      }
                      className="col-span-7 rounded-lg border border-[#dfe6e1] px-2.5 py-1.5 text-[12px]"
                    />
                    <input
                      type="number"
                      min="0"
                      placeholder="+PKR"
                      value={opt.additionalPrice}
                      onChange={(e) =>
                        setModForm((f) => ({
                          ...f,
                          options: f.options.map((o, i) =>
                            i === idx ? { ...o, additionalPrice: e.target.value } : o
                          ),
                        }))
                      }
                      className="col-span-4 rounded-lg border border-[#dfe6e1] px-2.5 py-1.5 text-[12px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setModForm((f) => ({
                          ...f,
                          options: f.options.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-1 text-[#d32f2f]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setModForm((f) => ({
                      ...f,
                      options: [...f.options, { name: '', additionalPrice: 0, isAvailable: true }],
                    }))
                  }
                  className="text-[11.5px] font-semibold text-[#0d4d1e] hover:underline"
                >
                  + Add Option
                </button>
              </div>
              <button
                type="submit"
                disabled={savingMod}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {savingMod ? 'Saving...' : 'Save Modifier Group'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Recipe Modal */}
      {recipeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setRecipeTarget(null)}
        >
          <form
            onSubmit={handleSaveRecipe}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#e6ede8] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <div>
                <h2 className="text-[16px] font-bold text-[#111827]">
                  Recipe — {recipeTarget.name}
                </h2>
                <p className="text-[11.5px] text-[#6b7280]">
                  Configure ingredients and quantities per serving
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRecipeTarget(null)}
                className="rounded-lg p-1 text-[#6b7280] hover:bg-[#f3f6f4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {recipeTarget.variants?.length > 0 && (
              <div className="mt-3">
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Recipe Scope
                  <select
                    value={recipeVariantId}
                    onChange={(e) => handleSelectRecipeVariant(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-3 py-2 text-[12.5px]"
                  >
                    <option value="">Base Product Recipe</option>
                    {recipeTarget.variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        Variant: {v.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <div className="mt-3 space-y-2">
              {recipeRows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 items-center gap-2">
                  <select
                    required
                    value={row.inventoryItemId}
                    onChange={(e) => {
                      const inv = inventoryItems.find((i) => i.id === e.target.value)
                      setRecipeRows((rows) =>
                        rows.map((r, i) =>
                          i === idx
                            ? {
                                ...r,
                                inventoryItemId: e.target.value,
                                unit: inv?.baseUnit || r.unit,
                              }
                            : r
                        )
                      )
                    }}
                    className="col-span-6 rounded-lg border border-[#dfe6e1] bg-white px-2.5 py-1.5 text-[12px]"
                  >
                    <option value="">Select ingredient...</option>
                    {inventoryItems.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.name} ({inv.baseUnit})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0.001"
                    step="any"
                    required
                    placeholder="Qty"
                    value={row.quantity}
                    onChange={(e) =>
                      setRecipeRows((rows) =>
                        rows.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                      )
                    }
                    className="col-span-2 rounded-lg border border-[#dfe6e1] px-2 py-1.5 text-[12px]"
                  />
                  <select
                    value={row.unit}
                    onChange={(e) =>
                      setRecipeRows((rows) =>
                        rows.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r))
                      )
                    }
                    className="col-span-3 rounded-lg border border-[#dfe6e1] bg-white px-2 py-1.5 text-[12px]"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setRecipeRows((rows) => rows.filter((_, i) => i !== idx))}
                    className="col-span-1 text-[#d32f2f]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setRecipeRows((rows) => [
                    ...rows,
                    { inventoryItemId: '', quantity: '1', unit: 'MILLILITRE' },
                  ])
                }
                className="text-[12px] font-semibold text-[#0d4d1e] hover:underline"
              >
                + Add Ingredient
              </button>
            </div>

            {recipeData && (
              <div className="mt-3 rounded-xl bg-[#f7faf8] px-3 py-2 text-[12px] text-[#374151]">
                Estimated Cost:{' '}
                <strong className="text-[#0d4d1e]">
                  {(() => {
                    const cost = recipeVariantId
                      ? recipeData.variantRecipes?.find((v) => v.variantId === recipeVariantId)
                          ?.estimatedCost
                      : recipeData.baseRecipe?.estimatedCost
                    return cost !== null && cost !== undefined
                      ? formatPKR(cost)
                      : 'Unknown (set ingredient unit costs)'
                  })()}
                </strong>
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2 border-t border-[#edf2ee] pt-3">
              <button
                type="button"
                onClick={() => setRecipeTarget(null)}
                className="rounded-xl border border-[#dfe6e1] px-4 py-2 text-[12.5px] font-semibold"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={savingRecipe}
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                {savingRecipe ? 'Saving...' : 'Save Recipe'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
