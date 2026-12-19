const express = require('express');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendCreated, sendPaginated, sendSuccess } = require('../../utils/response');
const { BadRequestError, NotFoundError } = require('../../utils/errors');
const { generateQrDataUrl } = require('../../services/qr.service');
const { generateSecureToken } = require('../../utils/crypto');
const loyaltyService = require('./loyalty.service');
const { recordAuditLog } = require('../../utils/audit');

const router = express.Router();

const updateTierSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  minAnnualSpend: z.coerce.number().min(0).optional(),
  pointsPer100: z.coerce.number().int().min(1).max(100).optional(),
  discountPercent: z.coerce.number().min(0).max(50).optional(),
  birthdayBonusPoints: z.coerce.number().int().min(0).max(10000).optional(),
  benefits: z.array(z.string().trim()).optional(),
  isActive: z.boolean().optional()
});

const rewardSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().max(400).optional().nullable(),
  code: z.string().trim().toUpperCase().min(2).max(40),
  rewardType: z.enum(['DISCOUNT_FLAT', 'DISCOUNT_PERCENT', 'VOUCHER', 'FREE_ALTERATION', 'GIFT']),
  pointsCost: z.coerce.number().int().positive(),
  discountValue: z.coerce.number().min(0).default(0),
  minTierCode: z.enum(['SILVER', 'GOLD', 'PLATINUM']).default('SILVER'),
  minSpendRequired: z.coerce.number().min(0).default(0),
  isActive: z.boolean().default(true),
  validUntil: z.string().optional().nullable()
});

const adjustPointsSchema = z.object({
  membershipId: z.string().uuid(),
  pointsDelta: z.coerce.number().int().refine((v) => v !== 0, 'Points delta cannot be zero'),
  reason: z.string().trim().min(3).max(240)
});

// Public / Customer accessible Tiers & Rewards list
router.get(
  '/tiers',
  asyncHandler(async (_req, res) => {
    const tiers = await prisma.membershipTier.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' }
    });
    return sendSuccess(
      res,
      tiers.map((t) => ({
        ...t,
        minAnnualSpend: Number(t.minAnnualSpend),
        discountPercent: Number(t.discountPercent)
      }))
    );
  })
);

router.get(
  '/rewards',
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';
    const rewards = await prisma.reward.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { pointsCost: 'asc' }
    });
    return sendSuccess(
      res,
      rewards.map((r) => ({
        ...r,
        discountValue: Number(r.discountValue),
        minSpendRequired: Number(r.minSpendRequired)
      }))
    );
  })
);

// Authenticated routes below
router.use(authenticate);

// Customer's own Loyalty Profile + Digital QR Card
router.get(
  '/profile',
  asyncHandler(async (req, res) => {
    let customerId = req.user.customer?.id;
    if (req.query.customerId && (req.user.role === 'ADMIN' || req.user.role === 'STAFF')) {
      customerId = String(req.query.customerId);
    }
    if (!customerId) throw new NotFoundError('Customer membership profile not found');

    const membership = await loyaltyService.ensureCustomerMembership(customerId);
    const full = await prisma.membership.findUnique({
      where: { id: membership.id },
      include: {
        tier: true,
        customer: { select: { id: true, fullName: true, phone: true, email: true, dateOfBirth: true } },
        redemptions: {
          include: { reward: true },
          orderBy: { redeemedAt: 'desc' },
          take: 20
        }
      }
    });

    const allTiers = await prisma.membershipTier.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' }
    });
    const nextTier = allTiers.find((t) => t.sortOrder > full.tier.sortOrder) || null;
    const qrDataUrl = await generateQrDataUrl(full.qrToken);

    return sendSuccess(res, {
      ...full,
      annualEligibleSpend: Number(full.annualEligibleSpend),
      lifetimeSpend: Number(full.lifetimeSpend),
      tier: {
        ...full.tier,
        minAnnualSpend: Number(full.tier.minAnnualSpend),
        discountPercent: Number(full.tier.discountPercent)
      },
      nextTier: nextTier
        ? {
            ...nextTier,
            minAnnualSpend: Number(nextTier.minAnnualSpend),
            remainingSpend: Math.max(0, Number(nextTier.minAnnualSpend) - Number(full.annualEligibleSpend))
          }
        : null,
      qrDataUrl
    });
  })
);

// Enroll customer into membership if not already enrolled
router.post(
  '/enroll',
  asyncHandler(async (req, res) => {
    const customerId = req.user.customer?.id || req.body?.customerId;
    if (!customerId) throw new BadRequestError('Customer ID required');
    if (req.user.role === 'CUSTOMER' && customerId !== req.user.customer?.id) {
      throw new BadRequestError('Cannot enroll another customer');
    }
    const membership = await loyaltyService.ensureCustomerMembership(customerId);
    return sendCreated(res, membership, 'Enrolled in StyleHub Loyalty Membership');
  })
);

// Regenerate customer membership QR token (security feature)
router.post(
  '/rotate-qr',
  asyncHandler(async (req, res) => {
    const customerId = req.user.customer?.id;
    if (!customerId) throw new BadRequestError('Customer profile required');

    const membership = await prisma.membership.update({
      where: { customerId },
      data: { qrToken: generateSecureToken(24) }
    });
    const qrDataUrl = await generateQrDataUrl(membership.qrToken);
    return sendSuccess(res, { qrToken: membership.qrToken, qrDataUrl }, 'Membership QR refreshed');
  })
);

// Points Ledger History
router.get(
  '/transactions',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));

    let membershipId = req.query.membershipId ? String(req.query.membershipId) : undefined;
    if (req.user.role === 'CUSTOMER') {
      const m = await loyaltyService.ensureCustomerMembership(req.user.customer.id);
      membershipId = m.id;
    }

    const where = membershipId ? { membershipId } : {};

    const [items, total] = await Promise.all([
      prisma.loyaltyTransaction.findMany({
        where,
        include: {
          membership: {
            select: {
              membershipNumber: true,
              customer: { select: { id: true, fullName: true, phone: true } }
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit
      }),
      prisma.loyaltyTransaction.count({ where })
    ]);

    return sendPaginated(res, items, total, page, limit);
  })
);

// Redeem a Reward from Catalog
router.post(
  '/redeem',
  validate(
    z.object({
      rewardId: z.string().uuid(),
      membershipId: z.string().uuid().optional(),
      idempotencyKey: z.string().max(120).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    let membershipId = req.body.membershipId;
    if (req.user.role === 'CUSTOMER') {
      const m = await loyaltyService.ensureCustomerMembership(req.user.customer.id);
      membershipId = m.id;
    }
    if (!membershipId) throw new BadRequestError('Membership ID is required');

    const redemption = await loyaltyService.redeemRewardCatalogItem({
      membershipId,
      rewardId: req.body.rewardId,
      actorUserId: req.user.id,
      idempotencyKey: req.body.idempotencyKey
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorRole: req.user.role,
      action: 'REWARD_REDEEMED',
      entityType: 'RewardRedemption',
      entityId: redemption.id,
      summary: `Redeemed "${redemption.reward.title}" (${redemption.pointsSpent} pts) -> Voucher ${redemption.voucherCode}`,
      ipAddress: req.ip
    });

    return sendCreated(res, redemption, 'Reward redeemed! Present your voucher code at the store counter.');
  })
);

// ============================================================
// ADMIN LOYALTY MANAGEMENT ROUTES
// ============================================================

router.put(
  '/tiers/:id',
  authorize('ADMIN'),
  validate(updateTierSchema),
  asyncHandler(async (req, res) => {
    const updated = await prisma.membershipTier.update({
      where: { id: req.params.id },
      data: req.body
    });
    await recordAuditLog({
      actorUserId: req.user.id,
      actorRole: req.user.role,
      action: 'LOYALTY_TIER_UPDATED',
      entityType: 'MembershipTier',
      entityId: updated.id,
      summary: `Updated tier ${updated.code}`,
      metadata: req.body,
      ipAddress: req.ip
    });
    return sendSuccess(res, updated, 'Membership tier updated');
  })
);

router.post(
  '/rewards',
  authorize('ADMIN'),
  validate(rewardSchema),
  asyncHandler(async (req, res) => {
    const reward = await prisma.reward.create({
      data: {
        ...req.body,
        validUntil: req.body.validUntil ? new Date(req.body.validUntil) : null
      }
    });
    return sendCreated(res, reward, 'Reward created');
  })
);

router.put(
  '/rewards/:id',
  authorize('ADMIN'),
  validate(rewardSchema.partial()),
  asyncHandler(async (req, res) => {
    const reward = await prisma.reward.update({
      where: { id: req.params.id },
      data: {
        ...req.body,
        ...(req.body.validUntil !== undefined
          ? { validUntil: req.body.validUntil ? new Date(req.body.validUntil) : null }
          : {})
      }
    });
    return sendSuccess(res, reward, 'Reward updated');
  })
);

// List all customer memberships (Admin/Staff)
router.get(
  '/memberships',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (req, res) => {
    const tierCode = req.query.tierCode || undefined;
    const memberships = await prisma.membership.findMany({
      where: tierCode ? { tier: { code: String(tierCode) } } : {},
      include: {
        customer: { select: { id: true, fullName: true, phone: true, email: true, segment: true } },
        tier: true
      },
      orderBy: { pointsBalance: 'desc' }
    });
    return sendSuccess(res, memberships);
  })
);

// Admin manual points adjustment
router.post(
  '/adjust',
  authorize('ADMIN'),
  validate(adjustPointsSchema),
  asyncHandler(async (req, res) => {
    const entry = await prisma.$transaction(async (tx) => {
      const type = req.body.pointsDelta > 0 ? 'ADJUST_ADD' : 'ADJUST_SUBTRACT';
      const txEntry = await loyaltyService.applyLoyaltyLedgerEntry(
        {
          membershipId: req.body.membershipId,
          type,
          pointsDelta: req.body.pointsDelta,
          description: `Admin adjustment: ${req.body.reason}`,
          referenceType: 'ADMIN_ADJUSTMENT',
          performedById: req.user.id
        },
        tx
      );

      await recordAuditLog(
        {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'LOYALTY_POINTS_ADJUSTED',
          entityType: 'Membership',
          entityId: req.body.membershipId,
          summary: `Adjusted points by ${req.body.pointsDelta}: ${req.body.reason}`,
          ipAddress: req.ip
        },
        tx
      );

      return txEntry;
    });

    return sendCreated(res, entry, 'Points balance adjusted');
  })
);

// List & approve/cancel reward redemptions
router.get(
  '/redemptions',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (_req, res) => {
    const redemptions = await prisma.rewardRedemption.findMany({
      include: {
        reward: true,
        membership: {
          include: { customer: { select: { id: true, fullName: true, phone: true } }, tier: true }
        }
      },
      orderBy: { redeemedAt: 'desc' },
      take: 100
    });
    return sendSuccess(res, redemptions);
  })
);

router.patch(
  '/redemptions/:id/status',
  authorize('ADMIN', 'STAFF'),
  validate(z.object({ status: z.enum(['APPROVED', 'USED', 'CANCELLED']) })),
  asyncHandler(async (req, res) => {
    const existing = await prisma.rewardRedemption.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('Redemption not found');

    const updated = await prisma.$transaction(async (tx) => {
      if (req.body.status === 'CANCELLED' && existing.status !== 'CANCELLED' && existing.status !== 'USED') {
        await loyaltyService.applyLoyaltyLedgerEntry(
          {
            membershipId: existing.membershipId,
            type: 'ADJUST_ADD',
            pointsDelta: existing.pointsSpent,
            description: `Refunded points for cancelled voucher ${existing.voucherCode}`,
            referenceType: 'REWARD_CANCELLATION',
            referenceId: existing.id,
            performedById: req.user.id
          },
          tx
        );
      }

      return tx.rewardRedemption.update({
        where: { id: existing.id },
        data: {
          status: req.body.status,
          approvedById: req.user.id,
          ...(req.body.status === 'USED' ? { usedAt: new Date() } : {})
        },
        include: { reward: true }
      });
    });

    return sendSuccess(res, updated, `Redemption marked ${req.body.status}`);
  })
);

module.exports = router;
