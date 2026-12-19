const express = require('express');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendCreated, sendSuccess } = require('../../utils/response');
const { NotFoundError } = require('../../utils/errors');

const router = express.Router();

const brandSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().min(2).max(100).optional(),
  description: z.string().max(400).optional().nullable(),
  logoUrl: z.string().optional().nullable(),
  isActive: z.boolean().default(true)
});

function toSlug(val) {
  return String(val)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';
    const brands = await prisma.brand.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: { _count: { select: { products: true } } },
      orderBy: { name: 'asc' }
    });
    return sendSuccess(res, brands);
  })
);

router.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate(brandSchema),
  asyncHandler(async (req, res) => {
    const slug = req.body.slug ? toSlug(req.body.slug) : toSlug(req.body.name);
    const created = await prisma.brand.create({
      data: {
        name: req.body.name,
        slug,
        description: req.body.description || null,
        logoUrl: req.body.logoUrl || null,
        isActive: req.body.isActive
      }
    });
    return sendCreated(res, created, 'Brand created');
  })
);

router.put(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  validate(brandSchema.partial()),
  asyncHandler(async (req, res) => {
    const existing = await prisma.brand.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('Brand not found');

    const updated = await prisma.brand.update({
      where: { id: existing.id },
      data: {
        ...req.body,
        ...(req.body.slug ? { slug: toSlug(req.body.slug) } : {})
      }
    });
    return sendSuccess(res, updated, 'Brand updated');
  })
);

module.exports = router;
