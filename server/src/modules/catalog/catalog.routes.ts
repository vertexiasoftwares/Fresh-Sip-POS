import { Router } from 'express'
import { z } from 'zod'
import {
  InventoryTrackingMode,
  MeasurementUnit,
  Prisma,
  ProductModuleKey,
} from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hasBranchAccess, requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import {
  areUnitsCompatible,
  computeInventoryConsumption,
  paisaToPkr,
  pkrToPaisa,
  validateModifierSelections,
} from '../../lib/units.js'

const categorySchema = z.object({
  moduleKey: z.nativeEnum(ProductModuleKey),
  name: z.string().trim().min(2).max(80),
  sortOrder: z.number().int().min(0).optional().default(0),
})

const modifierOptionInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(80),
  additionalPrice: z.number().min(0).default(0),
  isAvailable: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).optional().default(0),
  inventoryItemId: z.string().nullable().optional(),
  ingredientQty: z.number().positive().nullable().optional(),
  ingredientUnit: z.nativeEnum(MeasurementUnit).nullable().optional(),
})

const modifierGroupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  required: z.boolean().default(false),
  minSelect: z.number().int().min(0).default(0),
  maxSelect: z.number().int().min(1).default(1),
  multiSelect: z.boolean().default(false),
  isActive: z.boolean().optional().default(true),
  options: z.array(modifierOptionInputSchema).min(1, 'At least one modifier option is required'),
})

const variantInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(80),
  servingQty: z.number().positive().nullable().optional(),
  servingUnit: z.string().trim().max(30).nullable().optional(),
  sellingPrice: z.number().min(0),
  sku: z.string().trim().max(60).nullable().optional(),
  isAvailable: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).optional().default(0),
})

const branchAvailabilitySchema = z.object({
  branchId: z.string().min(1),
  isAvailable: z.boolean().default(true),
  priceOverride: z.number().min(0).nullable().optional(),
})

const productSchema = z.object({
  moduleKey: z.nativeEnum(ProductModuleKey),
  categoryId: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(120),
  flavour: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  imageUrl: z.string().max(1_500_000).nullable().optional(),
  sellingPrice: z.number().min(0),
  costPrice: z.number().min(0).nullable().optional(),
  sku: z.string().trim().max(60).nullable().optional(),
  barcode: z.string().trim().max(60).nullable().optional(),
  isActive: z.boolean().optional().default(true),
  isAvailable: z.boolean().optional().default(true),
  trackingMode: z.nativeEnum(InventoryTrackingMode).default('NONE'),
  directInventoryItemId: z.string().nullable().optional(),
  directConsumeQty: z.number().positive().nullable().optional(),
  directConsumeUnit: z.nativeEnum(MeasurementUnit).nullable().optional(),
  variants: z.array(variantInputSchema).optional().default([]),
  modifierGroupIds: z.array(z.string()).optional().default([]),
  branchAvailability: z.array(branchAvailabilitySchema).optional(),
})

const updateProductSchema = productSchema.partial()

const archiveSchema = z.object({
  isArchived: z.boolean(),
})

const validateSelectionSchema = z.object({
  variantId: z.string().nullable().optional(),
  selectedOptionIds: z.array(z.string()).default([]),
  quantity: z.number().int().min(1).max(100).default(1),
})

export const catalogRouter = Router()

catalogRouter.use(requireAuth)

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'general'
}

async function assertModuleEnabled(businessId: string, moduleKey: ProductModuleKey) {
  const mod = await prisma.businessModule.findUnique({
    where: { businessId_moduleKey: { businessId, moduleKey } },
  })
  if (!mod || !mod.enabled) {
    throw new AppError(
      400,
      'MODULE_DISABLED',
      `The ${moduleKey.replace('_', ' ')} module is currently disabled.`
    )
  }
}

async function ensureDefaultCategory(businessId: string, moduleKey: ProductModuleKey) {
  const existing = await prisma.productCategory.findFirst({
    where: { businessId, moduleKey, isActive: true },
    orderBy: { sortOrder: 'asc' },
  })
  if (existing) return existing

  const labels: Record<ProductModuleKey, string> = {
    SODA: 'Soda',
    ICE_CREAM: 'Ice Cream',
    MILKSHAKES: 'Milkshakes',
    JUICES: 'Juices',
    DESSERTS: 'Desserts',
    OTHER_PRODUCTS: 'Other Products',
  }

  return prisma.productCategory.create({
    data: {
      businessId,
      moduleKey,
      name: labels[moduleKey],
      slug: slugify(labels[moduleKey]),
      sortOrder: 0,
    },
  })
}

function serializeProduct(product: {
  id: string
  businessId: string
  categoryId: string
  category?: { id: string; name: string; slug: string }
  moduleKey: ProductModuleKey
  name: string
  flavour: string | null
  description: string | null
  imageUrl: string | null
  sellingPricePaisa: number
  costPricePaisa: number | null
  sku: string | null
  barcode: string | null
  isActive: boolean
  isAvailable: boolean
  isArchived: boolean
  trackingMode: InventoryTrackingMode
  directInventoryItemId: string | null
  directConsumeQty: Prisma.Decimal | null
  directConsumeUnit: MeasurementUnit | null
  createdAt: Date
  updatedAt: Date
  variants?: Array<{
    id: string
    name: string
    servingQty: Prisma.Decimal | null
    servingUnit: string | null
    sellingPricePaisa: number
    sku: string | null
    isAvailable: boolean
    sortOrder: number
  }>
  modifierGroups?: Array<{
    sortOrder: number
    group: {
      id: string
      name: string
      required: boolean
      minSelect: number
      maxSelect: number
      multiSelect: boolean
      options: Array<{
        id: string
        name: string
        additionalPricePaisa: number
        isAvailable: boolean
        sortOrder: number
        inventoryItemId: string | null
        ingredientQty: Prisma.Decimal | null
        ingredientUnit: MeasurementUnit | null
      }>
    }
  }>
  branchAvailability?: Array<{
    branchId: string
    isAvailable: boolean
    priceOverridePaisa: number | null
  }>
}) {
  return {
    id: product.id,
    businessId: product.businessId,
    categoryId: product.categoryId,
    category: product.category ?? null,
    moduleKey: product.moduleKey,
    name: product.name,
    flavour: product.flavour,
    description: product.description,
    imageUrl: product.imageUrl,
    sellingPricePaisa: product.sellingPricePaisa,
    sellingPrice: paisaToPkr(product.sellingPricePaisa),
    costPricePaisa: product.costPricePaisa,
    costPrice: product.costPricePaisa !== null ? paisaToPkr(product.costPricePaisa) : null,
    sku: product.sku,
    barcode: product.barcode,
    isActive: product.isActive,
    isAvailable: product.isAvailable,
    isArchived: product.isArchived,
    trackingMode: product.trackingMode,
    directInventoryItemId: product.directInventoryItemId,
    directConsumeQty: product.directConsumeQty ? Number(product.directConsumeQty) : null,
    directConsumeUnit: product.directConsumeUnit,
    variants: (product.variants || []).map((v) => ({
      id: v.id,
      name: v.name,
      servingQty: v.servingQty ? Number(v.servingQty) : null,
      servingUnit: v.servingUnit,
      sellingPricePaisa: v.sellingPricePaisa,
      sellingPrice: paisaToPkr(v.sellingPricePaisa),
      sku: v.sku,
      isAvailable: v.isAvailable,
      sortOrder: v.sortOrder,
    })),
    modifierGroups: (product.modifierGroups || []).map((pm) => ({
      id: pm.group.id,
      name: pm.group.name,
      required: pm.group.required,
      minSelect: pm.group.minSelect,
      maxSelect: pm.group.maxSelect,
      multiSelect: pm.group.multiSelect,
      options: pm.group.options.map((o) => ({
        id: o.id,
        name: o.name,
        additionalPricePaisa: o.additionalPricePaisa,
        additionalPrice: paisaToPkr(o.additionalPricePaisa),
        isAvailable: o.isAvailable,
        sortOrder: o.sortOrder,
        inventoryItemId: o.inventoryItemId,
        ingredientQty: o.ingredientQty ? Number(o.ingredientQty) : null,
        ingredientUnit: o.ingredientUnit,
      })),
    })),
    branchAvailability: (product.branchAvailability || []).map((ba) => ({
      branchId: ba.branchId,
      isAvailable: ba.isAvailable,
      priceOverridePaisa: ba.priceOverridePaisa,
      priceOverride: ba.priceOverridePaisa !== null ? paisaToPkr(ba.priceOverridePaisa) : null,
    })),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  }
}

// --- Categories ---

catalogRouter.get('/categories', async (req, res, next) => {
  try {
    const auth = req.auth!
    const moduleKey =
      typeof req.query.moduleKey === 'string' && req.query.moduleKey !== 'ALL'
        ? (req.query.moduleKey as ProductModuleKey)
        : undefined

    const categories = await prisma.productCategory.findMany({
      where: {
        businessId: auth.businessId,
        isActive: true,
        ...(moduleKey ? { moduleKey } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    })

    res.json({ categories })
  } catch (err) {
    next(err)
  }
})

catalogRouter.post(
  '/categories',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(categorySchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof categorySchema>
      await assertModuleEnabled(auth.businessId, data.moduleKey)

      const category = await prisma.productCategory.create({
        data: {
          businessId: auth.businessId,
          moduleKey: data.moduleKey,
          name: data.name,
          slug: slugify(data.name),
          sortOrder: data.sortOrder,
        },
      })

      res.status(201).json({ category })
    } catch (err) {
      next(err)
    }
  }
)

// --- Modifier Groups ---

catalogRouter.get('/modifiers', async (req, res, next) => {
  try {
    const auth = req.auth!
    const groups = await prisma.modifierGroup.findMany({
      where: { businessId: auth.businessId },
      include: {
        options: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
      },
      orderBy: [{ name: 'asc' }],
    })

    res.json({
      modifierGroups: groups.map((g) => ({
        ...g,
        options: g.options.map((o) => ({
          ...o,
          additionalPrice: paisaToPkr(o.additionalPricePaisa),
          ingredientQty: o.ingredientQty ? Number(o.ingredientQty) : null,
        })),
      })),
    })
  } catch (err) {
    next(err)
  }
})

catalogRouter.post(
  '/modifiers',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(modifierGroupSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof modifierGroupSchema>

      if (data.minSelect > data.maxSelect) {
        throw new AppError(400, 'INVALID_MODIFIER_RULE', 'minSelect cannot exceed maxSelect.')
      }

      const created = await prisma.modifierGroup.create({
        data: {
          businessId: auth.businessId,
          name: data.name,
          required: data.required,
          minSelect: data.minSelect,
          maxSelect: data.maxSelect,
          multiSelect: data.multiSelect,
          isActive: data.isActive,
          options: {
            create: data.options.map((opt, idx) => ({
              name: opt.name,
              additionalPricePaisa: pkrToPaisa(opt.additionalPrice),
              isAvailable: opt.isAvailable,
              sortOrder: opt.sortOrder ?? idx,
              inventoryItemId: opt.inventoryItemId || null,
              ingredientQty: opt.ingredientQty ?? null,
              ingredientUnit: opt.ingredientUnit ?? null,
            })),
          },
        },
        include: { options: { orderBy: { sortOrder: 'asc' } } },
      })

      res.status(201).json({
        modifierGroup: {
          ...created,
          options: created.options.map((o) => ({
            ...o,
            additionalPrice: paisaToPkr(o.additionalPricePaisa),
            ingredientQty: o.ingredientQty ? Number(o.ingredientQty) : null,
          })),
        },
      })
    } catch (err) {
      next(err)
    }
  }
)

catalogRouter.patch(
  '/modifiers/:id',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(modifierGroupSchema.partial()),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const data = req.body as Partial<z.infer<typeof modifierGroupSchema>>

      const existing = await prisma.modifierGroup.findFirst({
        where: { id, businessId: auth.businessId },
      })
      if (!existing) {
        throw new AppError(404, 'MODIFIER_GROUP_NOT_FOUND', 'Modifier group not found.')
      }

      const updated = await prisma.$transaction(async (tx) => {
        if (data.options) {
          await tx.modifierOption.deleteMany({ where: { groupId: existing.id } })
          await tx.modifierOption.createMany({
            data: data.options.map((opt, idx) => ({
              groupId: existing.id,
              name: opt.name,
              additionalPricePaisa: pkrToPaisa(opt.additionalPrice),
              isAvailable: opt.isAvailable,
              sortOrder: opt.sortOrder ?? idx,
              inventoryItemId: opt.inventoryItemId || null,
              ingredientQty: opt.ingredientQty ?? null,
              ingredientUnit: opt.ingredientUnit ?? null,
            })),
          })
        }

        return tx.modifierGroup.update({
          where: { id: existing.id },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.required !== undefined ? { required: data.required } : {}),
            ...(data.minSelect !== undefined ? { minSelect: data.minSelect } : {}),
            ...(data.maxSelect !== undefined ? { maxSelect: data.maxSelect } : {}),
            ...(data.multiSelect !== undefined ? { multiSelect: data.multiSelect } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          },
          include: { options: { orderBy: { sortOrder: 'asc' } } },
        })
      })

      res.json({
        modifierGroup: {
          ...updated,
          options: updated.options.map((o) => ({
            ...o,
            additionalPrice: paisaToPkr(o.additionalPricePaisa),
            ingredientQty: o.ingredientQty ? Number(o.ingredientQty) : null,
          })),
        },
      })
    } catch (err) {
      next(err)
    }
  }
)

// --- Products ---

catalogRouter.get('/products', async (req, res, next) => {
  try {
    const auth = req.auth!
    const posOnly = req.query.posOnly === 'true'
    const includeArchived = req.query.includeArchived === 'true' && !posOnly
    const moduleKey =
      typeof req.query.moduleKey === 'string' && req.query.moduleKey !== 'ALL'
        ? (req.query.moduleKey as ProductModuleKey)
        : undefined
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : ''
    const branchId =
      typeof req.query.branchId === 'string' ? req.query.branchId : auth.activeBranchId

    if (branchId && !hasBranchAccess(auth, branchId)) {
      throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
    }

    let enabledModuleKeys: ProductModuleKey[] | undefined
    if (posOnly) {
      const mods = await prisma.businessModule.findMany({
        where: { businessId: auth.businessId, enabled: true },
        select: { moduleKey: true },
      })
      enabledModuleKeys = mods.map((m) => m.moduleKey)
    }

    const products = await prisma.product.findMany({
      where: {
        businessId: auth.businessId,
        ...(includeArchived ? {} : { isArchived: false }),
        ...(posOnly ? { isActive: true, isAvailable: true } : {}),
        ...(moduleKey ? { moduleKey } : {}),
        ...(enabledModuleKeys ? { moduleKey: { in: enabledModuleKeys } } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { flavour: { contains: search, mode: 'insensitive' } },
                { sku: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        variants: { orderBy: [{ sortOrder: 'asc' }, { sellingPricePaisa: 'asc' }] },
        modifierGroups: {
          orderBy: { sortOrder: 'asc' },
          include: {
            group: {
              include: {
                options: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
              },
            },
          },
        },
        branchAvailability: true,
      },
      orderBy: [{ createdAt: 'desc' }],
    })

    const filtered = posOnly && branchId
      ? products.filter((p) => {
          const override = p.branchAvailability.find((ba) => ba.branchId === branchId)
          return override ? override.isAvailable : true
        })
      : products

    res.json({ products: filtered.map(serializeProduct) })
  } catch (err) {
    next(err)
  }
})

catalogRouter.post(
  '/products',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(productSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof productSchema>

      await assertModuleEnabled(auth.businessId, data.moduleKey)

      let categoryId = data.categoryId
      if (categoryId) {
        const cat = await prisma.productCategory.findFirst({
          where: { id: categoryId, businessId: auth.businessId },
        })
        if (!cat) {
          throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Product category not found.')
        }
      } else {
        const defaultCat = await ensureDefaultCategory(auth.businessId, data.moduleKey)
        categoryId = defaultCat.id
      }

      if (data.trackingMode === 'DIRECT') {
        if (!data.directInventoryItemId || !data.directConsumeQty || !data.directConsumeUnit) {
          throw new AppError(
            400,
            'DIRECT_TRACKING_INCOMPLETE',
            'Direct inventory tracking requires an inventory item, quantity, and unit.'
          )
        }
        const inv = await prisma.inventoryItem.findFirst({
          where: { id: data.directInventoryItemId, businessId: auth.businessId },
        })
        if (!inv) {
          throw new AppError(404, 'INVENTORY_ITEM_NOT_FOUND', 'Linked inventory item not found.')
        }
        if (!areUnitsCompatible(data.directConsumeUnit, inv.baseUnit)) {
          throw new AppError(
            400,
            'INVALID_UNIT_CONVERSION',
            `Unit ${data.directConsumeUnit} is incompatible with ${inv.name} (${inv.baseUnit}).`
          )
        }
      }

      const created = await prisma.product.create({
        data: {
          businessId: auth.businessId,
          categoryId,
          moduleKey: data.moduleKey,
          name: data.name,
          flavour: data.flavour || null,
          description: data.description || null,
          imageUrl: data.imageUrl || null,
          sellingPricePaisa: pkrToPaisa(data.sellingPrice),
          costPricePaisa:
            data.costPrice !== null && data.costPrice !== undefined
              ? pkrToPaisa(data.costPrice)
              : null,
          sku: data.sku || null,
          barcode: data.barcode || null,
          isActive: data.isActive,
          isAvailable: data.isAvailable,
          trackingMode: data.trackingMode,
          directInventoryItemId:
            data.trackingMode === 'DIRECT' ? data.directInventoryItemId || null : null,
          directConsumeQty:
            data.trackingMode === 'DIRECT' ? data.directConsumeQty ?? null : null,
          directConsumeUnit:
            data.trackingMode === 'DIRECT' ? data.directConsumeUnit ?? null : null,
          variants:
            data.variants.length > 0
              ? {
                  create: data.variants.map((v, idx) => ({
                    name: v.name,
                    servingQty: v.servingQty ?? null,
                    servingUnit: v.servingUnit || null,
                    sellingPricePaisa: pkrToPaisa(v.sellingPrice),
                    sku: v.sku || null,
                    isAvailable: v.isAvailable,
                    sortOrder: v.sortOrder ?? idx,
                  })),
                }
              : undefined,
          modifierGroups:
            data.modifierGroupIds.length > 0
              ? {
                  create: data.modifierGroupIds.map((groupId, idx) => ({
                    groupId,
                    sortOrder: idx,
                  })),
                }
              : undefined,
          branchAvailability:
            data.branchAvailability && data.branchAvailability.length > 0
              ? {
                  create: data.branchAvailability.map((ba) => ({
                    branchId: ba.branchId,
                    isAvailable: ba.isAvailable,
                    priceOverridePaisa:
                      ba.priceOverride !== null && ba.priceOverride !== undefined
                        ? pkrToPaisa(ba.priceOverride)
                        : null,
                  })),
                }
              : undefined,
        },
        include: {
          category: { select: { id: true, name: true, slug: true } },
          variants: { orderBy: { sortOrder: 'asc' } },
          modifierGroups: {
            orderBy: { sortOrder: 'asc' },
            include: {
              group: { include: { options: { orderBy: { sortOrder: 'asc' } } } },
            },
          },
          branchAvailability: true,
        },
      })

      res.status(201).json({ product: serializeProduct(created) })
    } catch (err) {
      next(err)
    }
  }
)

catalogRouter.patch(
  '/products/:id',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(updateProductSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const data = req.body as z.infer<typeof updateProductSchema>

      const existing = await prisma.product.findFirst({
        where: { id, businessId: auth.businessId },
      })
      if (!existing) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.')
      }

      if (data.moduleKey && data.moduleKey !== existing.moduleKey) {
        await assertModuleEnabled(auth.businessId, data.moduleKey)
      }

      const updated = await prisma.$transaction(async (tx) => {
        if (data.variants) {
          await tx.productVariant.deleteMany({ where: { productId: existing.id } })
          if (data.variants.length > 0) {
            await tx.productVariant.createMany({
              data: data.variants.map((v, idx) => ({
                productId: existing.id,
                name: v.name,
                servingQty: v.servingQty ?? null,
                servingUnit: v.servingUnit || null,
                sellingPricePaisa: pkrToPaisa(v.sellingPrice),
                sku: v.sku || null,
                isAvailable: v.isAvailable,
                sortOrder: v.sortOrder ?? idx,
              })),
            })
          }
        }

        if (data.modifierGroupIds) {
          await tx.productModifierGroup.deleteMany({ where: { productId: existing.id } })
          if (data.modifierGroupIds.length > 0) {
            await tx.productModifierGroup.createMany({
              data: data.modifierGroupIds.map((groupId, idx) => ({
                productId: existing.id,
                groupId,
                sortOrder: idx,
              })),
            })
          }
        }

        if (data.branchAvailability) {
          await tx.productBranchAvailability.deleteMany({ where: { productId: existing.id } })
          if (data.branchAvailability.length > 0) {
            await tx.productBranchAvailability.createMany({
              data: data.branchAvailability.map((ba) => ({
                productId: existing.id,
                branchId: ba.branchId,
                isAvailable: ba.isAvailable,
                priceOverridePaisa:
                  ba.priceOverride !== null && ba.priceOverride !== undefined
                    ? pkrToPaisa(ba.priceOverride)
                    : null,
              })),
            })
          }
        }

        return tx.product.update({
          where: { id: existing.id },
          data: {
            ...(data.moduleKey !== undefined ? { moduleKey: data.moduleKey } : {}),
            ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.flavour !== undefined ? { flavour: data.flavour } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.imageUrl !== undefined ? { imageUrl: data.imageUrl } : {}),
            ...(data.sellingPrice !== undefined
              ? { sellingPricePaisa: pkrToPaisa(data.sellingPrice) }
              : {}),
            ...(data.costPrice !== undefined
              ? { costPricePaisa: data.costPrice !== null ? pkrToPaisa(data.costPrice) : null }
              : {}),
            ...(data.sku !== undefined ? { sku: data.sku } : {}),
            ...(data.barcode !== undefined ? { barcode: data.barcode } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
            ...(data.isAvailable !== undefined ? { isAvailable: data.isAvailable } : {}),
            ...(data.trackingMode !== undefined ? { trackingMode: data.trackingMode } : {}),
            ...(data.directInventoryItemId !== undefined
              ? { directInventoryItemId: data.directInventoryItemId }
              : {}),
            ...(data.directConsumeQty !== undefined
              ? { directConsumeQty: data.directConsumeQty }
              : {}),
            ...(data.directConsumeUnit !== undefined
              ? { directConsumeUnit: data.directConsumeUnit }
              : {}),
          },
          include: {
            category: { select: { id: true, name: true, slug: true } },
            variants: { orderBy: { sortOrder: 'asc' } },
            modifierGroups: {
              orderBy: { sortOrder: 'asc' },
              include: {
                group: { include: { options: { orderBy: { sortOrder: 'asc' } } } },
              },
            },
            branchAvailability: true,
          },
        })
      })

      res.json({ product: serializeProduct(updated) })
    } catch (err) {
      next(err)
    }
  }
)

catalogRouter.patch(
  '/products/:id/archive',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(archiveSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const { isArchived } = req.body as z.infer<typeof archiveSchema>

      const existing = await prisma.product.findFirst({
        where: { id, businessId: auth.businessId },
      })
      if (!existing) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.')
      }

      const updated = await prisma.product.update({
        where: { id: existing.id },
        data: { isArchived, isActive: !isArchived },
      })

      res.json({ id: updated.id, isArchived: updated.isArchived })
    } catch (err) {
      next(err)
    }
  }
)

catalogRouter.post(
  '/products/:id/validate-selection',
  validateBody(validateSelectionSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const { variantId, selectedOptionIds, quantity } = req.body as z.infer<
        typeof validateSelectionSchema
      >

      const product = await prisma.product.findFirst({
        where: { id, businessId: auth.businessId, isArchived: false, isActive: true },
        include: {
          variants: true,
          directInventoryItem: true,
          modifierGroups: {
            include: {
              group: {
                include: {
                  options: {
                    include: { inventoryItem: true },
                  },
                },
              },
            },
          },
          recipeItems: {
            include: { inventoryItem: true },
          },
        },
      })

      if (!product) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found or inactive.')
      }

      let basePricePaisa = product.sellingPricePaisa
      if (variantId) {
        const variant = product.variants.find((v) => v.id === variantId)
        if (!variant || !variant.isAvailable) {
          throw new AppError(400, 'VARIANT_UNAVAILABLE', 'Selected variant is unavailable.')
        }
        basePricePaisa = variant.sellingPricePaisa
      } else if (product.variants.length > 0) {
        throw new AppError(400, 'VARIANT_REQUIRED', 'Please select a serving size / variant.')
      }

      const groups = product.modifierGroups.map((pm) => pm.group)
      validateModifierSelections(groups, selectedOptionIds)

      const selectedSet = new Set(selectedOptionIds)
      const chosenOptions = groups.flatMap((g) => g.options).filter((o) => selectedSet.has(o.id))
      const modifierPricePaisa = chosenOptions.reduce((sum, o) => sum + o.additionalPricePaisa, 0)
      const unitPricePaisa = basePricePaisa + modifierPricePaisa
      const lineTotalPaisa = unitPricePaisa * quantity

      const relevantRecipe = product.recipeItems.filter((r) =>
        variantId ? r.variantId === variantId || r.variantId === null : r.variantId === null
      )

      const consumption = computeInventoryConsumption({
        quantity,
        trackingMode: product.trackingMode,
        directItem:
          product.trackingMode === 'DIRECT' &&
          product.directInventoryItem &&
          product.directConsumeQty &&
          product.directConsumeUnit
            ? {
                inventoryItemId: product.directInventoryItem.id,
                consumeQty: Number(product.directConsumeQty),
                consumeUnit: product.directConsumeUnit,
                baseUnit: product.directInventoryItem.baseUnit,
              }
            : null,
        recipeItems: relevantRecipe.map((r) => ({
          inventoryItemId: r.inventoryItemId,
          quantity: Number(r.quantity),
          unit: r.unit,
          baseUnit: r.inventoryItem.baseUnit,
        })),
        modifierIngredients: chosenOptions
          .filter((o) => o.inventoryItem && o.ingredientQty && o.ingredientUnit)
          .map((o) => ({
            inventoryItemId: o.inventoryItemId!,
            quantity: Number(o.ingredientQty),
            unit: o.ingredientUnit!,
            baseUnit: o.inventoryItem!.baseUnit,
          })),
      })

      res.json({
        valid: true,
        unitPricePaisa,
        unitPrice: paisaToPkr(unitPricePaisa),
        lineTotalPaisa,
        lineTotal: paisaToPkr(lineTotalPaisa),
        consumption,
      })
    } catch (err) {
      next(err)
    }
  }
)
