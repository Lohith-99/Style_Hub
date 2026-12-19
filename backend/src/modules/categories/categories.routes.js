const express = require('express');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendCreated, sendSuccess } = require('../../utils/response');
const { NotFoundError } = require('../../utils/errors');

const router = express.Router();

const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().min(2).max(100).optional(),
  description: z.string().max(400).optional().nullable(),
  genderScope: z.string().trim().default('ALL'),
  imageUrl: z.string().optional().nullable(),
  displayOrder: z.coerce.number().int().default(0),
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
    const categories = await prisma.category.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: {
        _count: { select: { products: true } }
      },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }]
    });
    return sendSuccess(res, categories);
  })
);

router.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate(categorySchema),
  asyncHandler(async (req, res) => {
    const slug = req.body.slug ? toSlug(req.body.slug) : toSlug(req.body.name);
    const created = await prisma.category.create({
      data: {
        name: req.body.name,
        slug,
        description: req.body.description || null,
        genderScope: req.body.genderScope,
        imageUrl: req.body.imageUrl || null,
        displayOrder: req.body.displayOrder,
        isActive: req.body.isActive
      }
    });
    return sendCreated(res, created, 'Category created');
  })
);

router.put(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  validate(categorySchema.partial()),
  asyncHandler(async (req, res) => {
    const existing = await prisma.category.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('Category not found');

    const updated = await prisma.category.update({
      where: { id: existing.id },
      data: {
        ...req.body,
        ...(req.body.slug ? { slug: toSlug(req.body.slug) } : {})
      }
    });
    return sendSuccess(res, updated, 'Category updated');
  })
);

router.delete(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req, res) => {
    const existing = await prisma.category.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('Category not found');

    const updated = await prisma.category.update({
      where: { id: existing.id },
      data: { isActive: false }
    });
    return sendSuccess(res, updated, 'Category deactivated');
  })
);

module.exports = router;
