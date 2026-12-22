import { MeasurementUnit } from '@prisma/client'
import { AppError } from './errors.js'

const UNIT_FAMILY: Record<MeasurementUnit, 'COUNT' | 'MASS' | 'VOLUME'> = {
  PIECE: 'COUNT',
  GRAM: 'MASS',
  KILOGRAM: 'MASS',
  MILLILITRE: 'VOLUME',
  LITRE: 'VOLUME',
}

const UNIT_TO_SMALLEST: Record<MeasurementUnit, number> = {
  PIECE: 1,
  GRAM: 1,
  KILOGRAM: 1000,
  MILLILITRE: 1,
  LITRE: 1000,
}

export function areUnitsCompatible(a: MeasurementUnit, b: MeasurementUnit): boolean {
  return UNIT_FAMILY[a] === UNIT_FAMILY[b]
}

/**
 * Converts a quantity from `fromUnit` into `baseUnit`.
 * Throws 400 INVALID_UNIT_CONVERSION if units belong to incompatible dimensions.
 */
export function normalizeToBaseUnit(
  quantity: number,
  fromUnit: MeasurementUnit,
  baseUnit: MeasurementUnit
): number {
  if (!areUnitsCompatible(fromUnit, baseUnit)) {
    throw new AppError(
      400,
      'INVALID_UNIT_CONVERSION',
      `Cannot convert ${fromUnit} to ${baseUnit}.`
    )
  }
  if (fromUnit === baseUnit) {
    return Number(quantity.toFixed(4))
  }
  const inSmallest = quantity * UNIT_TO_SMALLEST[fromUnit]
  const converted = inSmallest / UNIT_TO_SMALLEST[baseUnit]
  return Number(converted.toFixed(4))
}

export function pkrToPaisa(pkr: number): number {
  return Math.round(Number(pkr) * 100)
}

export function paisaToPkr(paisa: number): number {
  return Number((paisa / 100).toFixed(2))
}

export interface CostableIngredient {
  quantity: number
  unit: MeasurementUnit
  inventoryItem: {
    baseUnit: MeasurementUnit
    unitCostPaisa: number | null
  }
}

/**
 * Calculates total ingredient cost in integer paisa.
 * Returns null if any ingredient lacks a known unitCostPaisa (never treats unknown cost as 0).
 */
export function calculateRecipeCostPaisa(items: CostableIngredient[]): number | null {
  if (items.length === 0) return null
  let totalPaisa = 0
  for (const item of items) {
    if (item.inventoryItem.unitCostPaisa === null || item.inventoryItem.unitCostPaisa === undefined) {
      return null
    }
    const normalizedQty = normalizeToBaseUnit(
      item.quantity,
      item.unit,
      item.inventoryItem.baseUnit
    )
    totalPaisa += Math.round(normalizedQty * item.inventoryItem.unitCostPaisa)
  }
  return totalPaisa
}

export interface ModifierGroupRule {
  id: string
  name: string
  required: boolean
  minSelect: number
  maxSelect: number
  multiSelect: boolean
  options: Array<{
    id: string
    name: string
    isAvailable: boolean
  }>
}

/**
 * Validates selected modifier option IDs against each attached modifier group's rules.
 */
export function validateModifierSelections(
  groups: ModifierGroupRule[],
  selectedOptionIds: string[]
): void {
  const selectedSet = new Set(selectedOptionIds)
  const knownOptionIds = new Set(groups.flatMap((g) => g.options.map((o) => o.id)))

  for (const id of selectedSet) {
    if (!knownOptionIds.has(id)) {
      throw new AppError(400, 'INVALID_MODIFIER', `Modifier option ${id} does not belong to this product.`)
    }
  }

  for (const group of groups) {
    const chosenInGroup = group.options.filter((o) => selectedSet.has(o.id))
    for (const opt of chosenInGroup) {
      if (!opt.isAvailable) {
        throw new AppError(
          400,
          'MODIFIER_UNAVAILABLE',
          `Modifier option "${opt.name}" is currently unavailable.`
        )
      }
    }

    const effectiveMin = group.required ? Math.max(1, group.minSelect) : group.minSelect
    const effectiveMax = group.multiSelect ? group.maxSelect : Math.min(1, group.maxSelect || 1)

    if (chosenInGroup.length < effectiveMin) {
      throw new AppError(
        400,
        'MODIFIER_MIN_NOT_MET',
        `"${group.name}" requires at least ${effectiveMin} selection(s).`
      )
    }
    if (effectiveMax > 0 && chosenInGroup.length > effectiveMax) {
      throw new AppError(
        400,
        'MODIFIER_MAX_EXCEEDED',
        `"${group.name}" allows at most ${effectiveMax} selection(s).`
      )
    }
  }
}

export interface ConsumptionRequirement {
  inventoryItemId: string
  quantityInBaseUnit: number
  baseUnit: MeasurementUnit
}

/**
 * Reusable Phase 03-ready inventory consumption calculator.
 * Aggregates direct/recipe and modifier ingredient deductions in each item's baseUnit.
 */
export function computeInventoryConsumption(params: {
  quantity: number
  trackingMode: 'NONE' | 'DIRECT' | 'RECIPE'
  directItem?: {
    inventoryItemId: string
    consumeQty: number
    consumeUnit: MeasurementUnit
    baseUnit: MeasurementUnit
  } | null
  recipeItems?: Array<{
    inventoryItemId: string
    quantity: number
    unit: MeasurementUnit
    baseUnit: MeasurementUnit
  }>
  modifierIngredients?: Array<{
    inventoryItemId: string
    quantity: number
    unit: MeasurementUnit
    baseUnit: MeasurementUnit
  }>
}): ConsumptionRequirement[] {
  const totals = new Map<string, { qty: number; baseUnit: MeasurementUnit }>()

  const add = (id: string, qty: number, fromUnit: MeasurementUnit, baseUnit: MeasurementUnit) => {
    const normalized = normalizeToBaseUnit(qty * params.quantity, fromUnit, baseUnit)
    const prev = totals.get(id)
    if (prev) {
      prev.qty = Number((prev.qty + normalized).toFixed(4))
    } else {
      totals.set(id, { qty: normalized, baseUnit })
    }
  }

  if (params.trackingMode === 'DIRECT' && params.directItem) {
    add(
      params.directItem.inventoryItemId,
      params.directItem.consumeQty,
      params.directItem.consumeUnit,
      params.directItem.baseUnit
    )
  } else if (params.trackingMode === 'RECIPE' && params.recipeItems) {
    for (const item of params.recipeItems) {
      add(item.inventoryItemId, item.quantity, item.unit, item.baseUnit)
    }
  }

  if (params.modifierIngredients) {
    for (const mod of params.modifierIngredients) {
      add(mod.inventoryItemId, mod.quantity, mod.unit, mod.baseUnit)
    }
  }

  return Array.from(totals.entries()).map(([inventoryItemId, val]) => ({
    inventoryItemId,
    quantityInBaseUnit: val.qty,
    baseUnit: val.baseUnit,
  }))
}
