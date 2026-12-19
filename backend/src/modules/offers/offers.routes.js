const express = require('express');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendCreated, sendSuccess } = require('../../utils/response');
const { NotFoundError } = require('../../utils/errors');

const router = express.Router();

const offerSchema = z.object({
  code: z.string().trim().toUpperCase().min(2).max(30).optional().nullable(),
  title: z.string().trim().min(2).max(120),
  description: z.string().max(400).optional().nullable(),
  discountType: z.enum(['PERCENTAGE', 'FLAT']),
  discountValue: z.coerce.number().positive(),
  minPurchaseAmount: z.coerce.number().min(0).default(0),
  maxDiscountAmount: z.coerce.number().positive().optional().nullable(),
  categoryId: z.string().uuid().optional().nullable(),
  startsAt: z.string().transform((v) => new Date(v)),
  endsAt: z.string().transform((v) => new Date(v)),
  isActive: z.boolean().default(true)
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const activeOnly = req.query.activeOnly === 'true';
    const now = new Date();
    const offers = await prisma.offer.findMany({
      where: activeOnly
        ? { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } }
        : {},
      include: { category: { select: { id: true, name: true } } },
      orderBy: { startsAt: 'desc' }
    });
    return sendSuccess(res, offers);
  })
);

router.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate(offerSchema),
  asyncHandler(async (req, res) => {
    const offer = await prisma.offer.create({ data: req.body });
    return sendCreated(res, offer, 'Offer created');
  })
);

router.put(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  validate(offerSchema.partial()),
  asyncHandler(async (req, res) => {
    const existing = await prisma.offer.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('Offer not found');

    const updated = await prisma.offer.update({
      where: { id: existing.id },
      data: req.body
    });
    return sendSuccess(res, updated, 'Offer updated');
  })
);

router.delete(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req, res) => {
    const updated = await prisma.offer.update({
      where: { id: req.params.id },
      data: { isActive: false }
    });
    return sendSuccess(res, updated, 'Offer deactivated');
  })
);

module.exports = router;
