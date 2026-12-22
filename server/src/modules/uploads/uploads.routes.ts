import { Router } from 'express'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { AppError } from '../../lib/errors.js'
import { env } from '../../config/env.js'
import { requireAuth, requireRoles } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'

const MAX_IMAGE_BYTES = 2 * 1024 * 1024 // 2 MB
const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

const uploadSchema = z.object({
  dataUrl: z.string().min(20),
})

export const uploadsRouter = Router()

uploadsRouter.use(requireAuth, requireRoles('OWNER', 'MANAGER'))

uploadsRouter.post('/product-image', validateBody(uploadSchema), async (req, res, next) => {
  try {
    const { dataUrl } = req.body as z.infer<typeof uploadSchema>
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
    if (!match) {
      throw new AppError(
        400,
        'INVALID_IMAGE_FORMAT',
        'Only PNG, JPEG, and WEBP base64 images are allowed.'
      )
    }

    const mime = match[1]
    const ext = MIME_TO_EXT[mime]
    const buffer = Buffer.from(match[2], 'base64')

    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      throw new AppError(400, 'IMAGE_TOO_LARGE', 'Image size must be under 2 MB.')
    }

    const uploadDir = path.resolve(env.UPLOADS_DIR, 'products')
    await fs.mkdir(uploadDir, { recursive: true })

    const filename = `${crypto.randomUUID()}.${ext}`
    await fs.writeFile(path.join(uploadDir, filename), buffer)

    res.status(201).json({
      imageUrl: `/uploads/products/${filename}`,
    })
  } catch (err) {
    next(err)
  }
})

uploadsRouter.post('/receipt-attachment', validateBody(uploadSchema), async (req, res, next) => {
  try {
    const { dataUrl } = req.body as z.infer<typeof uploadSchema>
    const match = /^data:(image\/(?:png|jpeg|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(
      dataUrl
    )
    if (!match) {
      throw new AppError(
        400,
        'INVALID_ATTACHMENT_FORMAT',
        'Only PNG, JPEG, WEBP, and PDF attachments are allowed.'
      )
    }

    const mime = match[1]
    const ext = mime === 'application/pdf' ? 'pdf' : MIME_TO_EXT[mime]
    const buffer = Buffer.from(match[2], 'base64')

    if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
      throw new AppError(400, 'ATTACHMENT_TOO_LARGE', 'Attachment size must be under 3 MB.')
    }

    const uploadDir = path.resolve(env.UPLOADS_DIR, 'receipts')
    await fs.mkdir(uploadDir, { recursive: true })

    const filename = `${crypto.randomUUID()}.${ext}`
    await fs.writeFile(path.join(uploadDir, filename), buffer)

    res.status(201).json({
      attachmentUrl: `/uploads/receipts/${filename}`,
    })
  } catch (err) {
    next(err)
  }
})
