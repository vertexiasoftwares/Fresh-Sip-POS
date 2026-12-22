import { Router } from 'express'
import { z } from 'zod'
import { CashSource, PaymentMethod } from '@prisma/client'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../lib/errors.js'
import { hasBranchAccess, requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { paisaToPkr, pkrToPaisa } from '../../lib/units.js'

const DEFAULT_EXPENSE_CATEGORIES = [
  'Shop Rent',
  'Electricity',
  'Gas',
  'Water',
  'Salaries',
  'Transport',
  'Maintenance',
  'Cleaning',
  'Marketing',
  'Miscellaneous',
]

const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
})

const expenseSchema = z.object({
  branchId: z.string().optional(),
  categoryId: z.string().min(1),
  description: z.string().trim().min(2).max(200),
  amount: z.number().positive(),
  expenseDate: z.string().datetime().optional(),
  method: z.nativeEnum(PaymentMethod),
  cashSource: z.nativeEnum(CashSource).default('BUSINESS_CASH'),
  attachmentUrl: z.string().max(500).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
})

export const expensesRouter = Router()

expensesRouter.use(requireAuth)

async function ensureDefaultExpenseCategories(businessId: string) {
  const count = await prisma.expenseCategory.count({ where: { businessId } })
  if (count === 0) {
    await prisma.expenseCategory.createMany({
      data: DEFAULT_EXPENSE_CATEGORIES.map((name) => ({
        businessId,
        name,
        isDefault: true,
        isActive: true,
      })),
      skipDuplicates: true,
    })
  }
}

expensesRouter.get('/categories', async (req, res, next) => {
  try {
    const auth = req.auth!
    await ensureDefaultExpenseCategories(auth.businessId)
    const categories = await prisma.expenseCategory.findMany({
      where: { businessId: auth.businessId, isActive: true },
      orderBy: [{ name: 'asc' }],
    })
    res.json({ categories })
  } catch (err) {
    next(err)
  }
})

expensesRouter.post(
  '/categories',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(categorySchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const { name } = req.body as z.infer<typeof categorySchema>
      const category = await prisma.expenseCategory.create({
        data: { businessId: auth.businessId, name, isDefault: false },
      })
      res.status(201).json({ category })
    } catch (err) {
      next(err)
    }
  }
)

expensesRouter.get('/', async (req, res, next) => {
  try {
    const auth = req.auth!
    const branchId =
      typeof req.query.branchId === 'string' ? req.query.branchId : auth.activeBranchId
    if (!branchId) {
      throw new AppError(400, 'BRANCH_REQUIRED', 'Active branch is required.')
    }
    if (!hasBranchAccess(auth, branchId)) {
      throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
    }

    const includeSuperseded = req.query.includeSuperseded === 'true'
    const categoryId =
      typeof req.query.categoryId === 'string' && req.query.categoryId !== 'ALL'
        ? req.query.categoryId
        : undefined
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : ''

    const expenses = await prisma.expense.findMany({
      where: {
        businessId: auth.businessId,
        branchId,
        ...(includeSuperseded ? {} : { isSuperseded: false }),
        ...(categoryId ? { categoryId } : {}),
        ...(search
          ? {
              OR: [
                { description: { contains: search, mode: 'insensitive' } },
                { notes: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        category: { select: { id: true, name: true } },
      },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    })

    res.json({
      expenses: expenses.map((e) => ({
        ...e,
        amount: paisaToPkr(e.amountPaisa),
      })),
    })
  } catch (err) {
    next(err)
  }
})

expensesRouter.post(
  '/',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(expenseSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const data = req.body as z.infer<typeof expenseSchema>
      const branchId = data.branchId || auth.activeBranchId
      if (!branchId) {
        throw new AppError(400, 'BRANCH_REQUIRED', 'Active branch is required.')
      }
      if (!hasBranchAccess(auth, branchId)) {
        throw new AppError(403, 'BRANCH_FORBIDDEN', 'You do not have access to this branch.')
      }

      const category = await prisma.expenseCategory.findFirst({
        where: { id: data.categoryId, businessId: auth.businessId },
      })
      if (!category) {
        throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Expense category not found.')
      }

      let shiftId: string | null = null
      if (data.cashSource === 'DRAWER' && data.method === 'CASH') {
        const openShift = await prisma.cashierShift.findFirst({
          where: { businessId: auth.businessId, branchId, status: 'OPEN' },
          orderBy: { openedAt: 'desc' },
        })
        if (!openShift) {
          throw new AppError(
            400,
            'NO_ACTIVE_SHIFT',
            'An open cashier shift is required to pay an expense from the drawer.'
          )
        }
        shiftId = openShift.id
      }

      const expense = await prisma.expense.create({
        data: {
          businessId: auth.businessId,
          branchId,
          categoryId: category.id,
          description: data.description,
          amountPaisa: pkrToPaisa(data.amount),
          expenseDate: data.expenseDate ? new Date(data.expenseDate) : new Date(),
          method: data.method,
          cashSource: data.cashSource,
          shiftId,
          attachmentUrl: data.attachmentUrl || null,
          notes: data.notes || null,
          createdById: auth.userId,
        },
        include: { category: { select: { id: true, name: true } } },
      })

      res.status(201).json({
        expense: { ...expense, amount: paisaToPkr(expense.amountPaisa) },
      })
    } catch (err) {
      next(err)
    }
  }
)

// Audited correction: marks original superseded and creates replacement record
expensesRouter.post(
  '/:id/correct',
  requireRoles('OWNER', 'MANAGER'),
  validateBody(expenseSchema),
  async (req, res, next) => {
    try {
      const auth = req.auth!
      const id = String(req.params.id)
      const data = req.body as z.infer<typeof expenseSchema>

      const existing = await prisma.expense.findFirst({
        where: { id, businessId: auth.businessId, isSuperseded: false },
      })
      if (!existing) {
        throw new AppError(404, 'EXPENSE_NOT_FOUND', 'Active expense record not found.')
      }

      const replacement = await prisma.$transaction(async (tx) => {
        await tx.expense.update({
          where: { id: existing.id },
          data: { isSuperseded: true },
        })
        return tx.expense.create({
          data: {
            businessId: auth.businessId,
            branchId: existing.branchId,
            categoryId: data.categoryId,
            description: data.description,
            amountPaisa: pkrToPaisa(data.amount),
            expenseDate: data.expenseDate ? new Date(data.expenseDate) : existing.expenseDate,
            method: data.method,
            cashSource: data.cashSource,
            shiftId: existing.shiftId,
            attachmentUrl: data.attachmentUrl || null,
            notes: data.notes || null,
            createdById: auth.userId,
            correctedFromId: existing.id,
          },
          include: { category: { select: { id: true, name: true } } },
        })
      })

      res.status(201).json({
        expense: { ...replacement, amount: paisaToPkr(replacement.amountPaisa) },
      })
    } catch (err) {
      next(err)
    }
  }
)
