const express = require('express');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendCreated, sendPaginated, sendSuccess } = require('../../utils/response');
const { NotFoundError } = require('../../utils/errors');
const salesService = require('./sales.service');
const { getOrCreateStoreSettings } = require('../settings/settings.routes');
const { calculatePosTotals } = require('./pos.calculator');

const router = express.Router();

const createSaleSchema = z.object({
  idempotencyKey: z.string().trim().min(6).max(120),
  customerId: z.string().uuid().optional().nullable(),
  walkInCustomerName: z.string().trim().max(120).optional().nullable(),
  walkInCustomerPhone: z.string().trim().max(20).optional().nullable(),
  offerId: z.string().uuid().optional().nullable(),
  offerCode: z.string().trim().optional().nullable(),
  rewardRedemptionId: z.string().uuid().optional().nullable(),
  voucherCode: z.string().trim().optional().nullable(),
  applyMembershipDiscount: z.boolean().default(true),
  pointsToRedeem: z.coerce.number().int().min(0).default(0),
  manualDiscountPercent: z.coerce.number().min(0).max(100).default(0),
  manualDiscountAmount: z.coerce.number().min(0).default(0),
  notes: z.string().max(400).optional().nullable(),
  items: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        quantity: z.coerce.number().int().positive(),
        itemDiscount: z.coerce.number().min(0).default(0)
      })
    )
    .min(1),
  payments: z
    .array(
      z.object({
        method: z.enum(['CASH', 'UPI', 'CARD']),
        amount: z.coerce.number().positive(),
        referenceNumber: z.string().max(120).optional().nullable(),
        tenderedAmount: z.coerce.number().min(0).optional().nullable()
      })
    )
    .min(1)
});

const returnSchema = z.object({
  returnType: z.enum(['RETURN', 'EXCHANGE']).default('RETURN'),
  refundMethod: z.enum(['CASH', 'UPI', 'CARD', 'STORE_EXCHANGE']).default('CASH'),
  reason: z.string().max(400).optional().nullable(),
  items: z
    .array(
      z.object({
        saleItemId: z.string().uuid(),
        quantity: z.coerce.number().int().positive(),
        restocked: z.boolean().default(true),
        conditionNote: z.string().max(200).optional().nullable()
      })
    )
    .min(1),
  exchangeItems: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        quantity: z.coerce.number().int().positive()
      })
    )
    .optional()
    .default([])
});

router.use(authenticate);

// Live POS Tax & Discount Preview (non-mutating)
router.post(
  '/preview',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (req, res) => {
    const settings = await getOrCreateStoreSettings();
    const { items = [], customerId, offerCode, rewardRedemptionId, pointsToRedeem, manualDiscountPercent, manualDiscountAmount, applyMembershipDiscount } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return sendSuccess(res, {
        subtotal: 0,
        itemDiscountTotal: 0,
        offerDiscount: 0,
        membershipDiscount: 0,
        rewardVoucherDiscount: 0,
        loyaltyPointsDiscount: 0,
        manualDiscount: 0,
        totalDiscount: 0,
        taxableAmount: 0,
        cgstTotal: 0,
        sgstTotal: 0,
        taxTotal: 0,
        grandTotal: 0,
        items: []
      });
    }

    const variantIds = items.map((i) => i.variantId);
    const variants = await prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: { product: true }
    });
    const varMap = new Map(variants.map((v) => [v.id, v]));

    let membershipDiscountPercent = 0;
    if (customerId && applyMembershipDiscount !== false) {
      const cust = await prisma.customer.findUnique({
        where: { id: customerId },
        include: { membership: { include: { tier: true } } }
      });
      membershipDiscountPercent = Number(cust?.membership?.tier?.discountPercent || 0);
    }

    let offer = null;
    if (offerCode) {
      const now = new Date();
      offer = await prisma.offer.findFirst({
        where: { code: String(offerCode), isActive: true, startsAt: { lte: now }, endsAt: { gte: now } }
      });
    }

    let rewardVoucher = null;
    if (rewardRedemptionId) {
      const rr = await prisma.rewardRedemption.findUnique({
        where: { id: rewardRedemptionId },
        include: { reward: true }
      });
      if (rr && rr.status === 'APPROVED') rewardVoucher = rr.reward;
    }

    const calcItems = items
      .map((i) => {
        const v = varMap.get(i.variantId);
        if (!v) return null;
        return {
          variantId: v.id,
          quantity: Number(i.quantity),
          unitPrice: Number(v.price),
          itemDiscount: Number(i.itemDiscount || 0),
          productGstRate: v.product.gstRate !== null ? Number(v.product.gstRate) : null
        };
      })
      .filter(Boolean);

    const preview = calculatePosTotals({
      items: calcItems,
      settings,
      offer,
      membershipDiscountPercent,
      rewardVoucher,
      pointsToRedeem: Number(pointsToRedeem || 0),
      manualDiscountPercent: Number(manualDiscountPercent || 0),
      manualDiscountAmount: Number(manualDiscountAmount || 0)
    });

    return sendSuccess(res, preview);
  })
);

// Create Physical POS Sale
router.post(
  '/',
  authorize('ADMIN', 'STAFF'),
  validate(createSaleSchema),
  asyncHandler(async (req, res) => {
    const { sale, idempotentHit } = await salesService.createPosSale({
      payload: req.body,
      user: req.user,
      ipAddress: req.ip
    });

    if (idempotentHit) {
      return sendSuccess(res, sale, 'Duplicate billing prevented via idempotency key');
    }
    return sendCreated(res, sale, `Invoice ${sale.invoiceNumber} generated`);
  })
);

// List Sales (Staff/Admin see all; Customer sees own physical purchase history)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const q = req.query.q ? String(req.query.q).trim() : '';

    const where = {};
    if (req.user.role === 'CUSTOMER') {
      where.customerId = req.user.customer?.id || '00000000-0000-0000-0000-000000000000';
    } else if (q) {
      where.OR = [
        { invoiceNumber: { contains: q, mode: 'insensitive' } },
        { customer: { fullName: { contains: q, mode: 'insensitive' } } },
        { customer: { phone: { contains: q, mode: 'insensitive' } } }
      ];
    }

    const [items, total] = await Promise.all([
      prisma.sale.findMany({
        where,
        include: {
          customer: { select: { id: true, fullName: true, phone: true } },
          cashier: { select: { id: true, fullName: true } },
          payments: true,
          invoice: true,
          items: true,
          returns: { include: { items: true } }
        },
        orderBy: { soldAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit
      }),
      prisma.sale.count({ where })
    ]);

    return sendPaginated(res, items, total, page, limit);
  })
);

// Single Sale / Invoice
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const sale = await prisma.sale.findUnique({
      where: { id: req.params.id },
      include: {
        customer: { include: { membership: { include: { tier: true } } } },
        cashier: true,
        items: { include: { variant: { include: { product: { include: { brand: true } } } } } },
        payments: true,
        invoice: true,
        returns: { include: { items: true, processedBy: { select: { fullName: true } } } }
      }
    });

    if (!sale) throw new NotFoundError('Sale not found');
    if (req.user.role === 'CUSTOMER' && sale.customerId !== req.user.customer?.id) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    return sendSuccess(res, sale);
  })
);

// Process Return / Exchange
router.post(
  '/:id/returns',
  authorize('ADMIN', 'STAFF'),
  validate(returnSchema),
  asyncHandler(async (req, res) => {
    const result = await salesService.processSaleReturn({
      saleId: req.params.id,
      payload: req.body,
      user: req.user,
      ipAddress: req.ip
    });
    return sendCreated(res, result, `${result.returnType} ${result.returnNumber} processed`);
  })
);

module.exports = router;
