const express = require('express');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendCreated, sendSuccess } = require('../../utils/response');
const { BadRequestError, NotFoundError } = require('../../utils/errors');

const router = express.Router();

const createFeedbackSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  category: z
    .enum(['STORE_EXPERIENCE', 'STAFF_SERVICE', 'PRODUCT_QUALITY', 'TRIAL_EXPERIENCE', 'OVERALL'])
    .default('OVERALL'),
  comment: z.string().trim().min(3).max(1000),
  saleId: z.string().uuid().optional().nullable()
});

const replyFeedbackSchema = z.object({
  staffReply: z.string().trim().min(2).max(1000),
  isPublished: z.boolean().optional()
});

router.get(
  '/public',
  asyncHandler(async (_req, res) => {
    const items = await prisma.feedback.findMany({
      where: { isPublished: true, rating: { gte: 4 } },
      include: { customer: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 6
    });
    return sendSuccess(res, items);
  })
);

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const where =
      req.user.role === 'CUSTOMER' ? { customerId: req.user.customer?.id } : {};

    const items = await prisma.feedback.findMany({
      where,
      include: {
        customer: { select: { id: true, fullName: true, phone: true } },
        sale: { select: { id: true, invoiceNumber: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
    return sendSuccess(res, items);
  })
);

router.post(
  '/',
  authenticate,
  authorize('CUSTOMER'),
  validate(createFeedbackSchema),
  asyncHandler(async (req, res) => {
    if (!req.user.customer) throw new BadRequestError('Customer profile required');

    const created = await prisma.feedback.create({
      data: {
        customerId: req.user.customer.id,
        saleId: req.body.saleId || null,
        rating: req.body.rating,
        category: req.body.category,
        comment: req.body.comment
      }
    });
    return sendCreated(res, created, 'Thank you for your feedback!');
  })
);

router.patch(
  '/:id/reply',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate(replyFeedbackSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.feedback.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('Feedback not found');

    const updated = await prisma.feedback.update({
      where: { id: existing.id },
      data: {
        staffReply: req.body.staffReply,
        ...(req.body.isPublished !== undefined ? { isPublished: req.body.isPublished } : {})
      }
    });
    return sendSuccess(res, updated, 'Reply saved');
  })
);

module.exports = router;
