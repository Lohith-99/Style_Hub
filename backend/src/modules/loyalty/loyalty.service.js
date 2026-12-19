const prisma = require('../../config/prisma');
const { generateMembershipNumber, generateSecureToken, generateCode } = require('../../utils/crypto');
const { BadRequestError, NotFoundError } = require('../../utils/errors');

const TIER_ORDER = {
  SILVER: 1,
  GOLD: 2,
  PLATINUM: 3
};

async function ensureCustomerMembership(customerId, tx = prisma) {
  let membership = await tx.membership.findUnique({
    where: { customerId },
    include: { tier: true }
  });

  if (membership) return membership;

  const silverTier = await tx.membershipTier.findUnique({ where: { code: 'SILVER' } });
  if (!silverTier) {
    throw new NotFoundError('Default SILVER membership tier is not configured');
  }

  membership = await tx.membership.create({
    data: {
      customerId,
      tierId: silverTier.id,
      membershipNumber: generateMembershipNumber(),
      qrToken: generateSecureToken(24)
    },
    include: { tier: true }
  });

  return membership;
}

async function applyLoyaltyLedgerEntry(
  {
    membershipId,
    type,
    pointsDelta,
    description,
    referenceType = null,
    referenceId = null,
    idempotencyKey = null,
    performedById = null,
    expiresAt = null
  },
  tx = prisma
) {
  if (idempotencyKey) {
    const existing = await tx.loyaltyTransaction.findUnique({ where: { idempotencyKey } });
    if (existing) return existing;
  }

  // Lock membership row for balance consistency
  const rows = await tx.$queryRaw`
    SELECT id, points_balance FROM memberships WHERE id = ${membershipId}::uuid FOR UPDATE
  `;
  if (!rows || rows.length === 0) {
    throw new NotFoundError('Membership not found');
  }

  const currentBalance = Number(rows[0].points_balance);
  const nextBalance = currentBalance + pointsDelta;

  if (nextBalance < 0) {
    throw new BadRequestError(
      `Insufficient loyalty points balance (${currentBalance} available, attempted change ${pointsDelta})`
    );
  }

  await tx.membership.update({
    where: { id: membershipId },
    data: { pointsBalance: nextBalance }
  });

  return tx.loyaltyTransaction.create({
    data: {
      membershipId,
      type,
      pointsDelta,
      balanceAfter: nextBalance,
      description,
      referenceType,
      referenceId,
      idempotencyKey,
      performedById,
      expiresAt
    }
  });
}

async function evaluateAndUpgradeTier(membershipId, tx = prisma) {
  const membership = await tx.membership.findUnique({
    where: { id: membershipId },
    include: { tier: true }
  });
  if (!membership) return null;

  const tiers = await tx.membershipTier.findMany({
    where: { isActive: true },
    orderBy: { minAnnualSpend: 'desc' }
  });

  const annualSpend = Number(membership.annualEligibleSpend);
  const qualifiedTier =
    tiers.find((t) => annualSpend >= Number(t.minAnnualSpend)) || membership.tier;

  if (
    qualifiedTier &&
    qualifiedTier.id !== membership.tierId &&
    TIER_ORDER[qualifiedTier.code] > TIER_ORDER[membership.tier.code]
  ) {
    return tx.membership.update({
      where: { id: membership.id },
      data: {
        tierId: qualifiedTier.id,
        tierUpdatedAt: new Date()
      },
      include: { tier: true }
    });
  }

  return membership;
}

async function awardSaleLoyaltyPoints(
  { customerId, saleId, invoiceNumber, eligibleNetAmount, grandTotal, pointsExpiryDays = 365 },
  tx
) {
  if (!customerId) return { pointsEarned: 0, upgradedTier: null };

  const membership = await ensureCustomerMembership(customerId, tx);
  const pointsPer100 = membership.tier.pointsPer100;
  const pointsEarned = Math.max(0, Math.floor((Number(eligibleNetAmount) / 100) * pointsPer100));

  // Update spending totals first, then evaluate tier upgrade
  const nextAnnual = Number(membership.annualEligibleSpend) + Number(eligibleNetAmount);
  const nextLifetime = Number(membership.lifetimeSpend) + Number(grandTotal);

  await tx.membership.update({
    where: { id: membership.id },
    data: {
      annualEligibleSpend: Number(nextAnnual.toFixed(2)),
      lifetimeSpend: Number(nextLifetime.toFixed(2))
    }
  });

  // Update customer segment based on lifetime spend
  const nextSegment = nextLifetime >= 25000 ? 'VIP' : nextLifetime >= 5000 ? 'REGULAR' : 'NEW';
  await tx.customer.update({
    where: { id: customerId },
    data: { segment: nextSegment }
  });

  if (pointsEarned > 0) {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + pointsExpiryDays);

    await applyLoyaltyLedgerEntry(
      {
        membershipId: membership.id,
        type: 'EARN',
        pointsDelta: pointsEarned,
        description: `Earned ${pointsEarned} pts on in-store bill ${invoiceNumber}`,
        referenceType: 'SALE',
        referenceId: saleId,
        idempotencyKey: `sale-earn:${saleId}`,
        expiresAt
      },
      tx
    );
  }

  const afterTierCheck = await evaluateAndUpgradeTier(membership.id, tx);
  return {
    pointsEarned,
    upgradedTier:
      afterTierCheck && afterTierCheck.tier.code !== membership.tier.code
        ? afterTierCheck.tier.code
        : null
  };
}

async function redeemRewardCatalogItem({ membershipId, rewardId, actorUserId = null, idempotencyKey = null }) {
  return prisma.$transaction(async (tx) => {
    if (idempotencyKey) {
      const existing = await tx.rewardRedemption.findUnique({
        where: { idempotencyKey },
        include: { reward: true }
      });
      if (existing) return existing;
    }

    const membership = await tx.membership.findUnique({
      where: { id: membershipId },
      include: { tier: true }
    });
    if (!membership) throw new NotFoundError('Membership not found');

    const reward = await tx.reward.findUnique({ where: { id: rewardId } });
    if (!reward || !reward.isActive) throw new NotFoundError('Reward not found or inactive');
    if (reward.validUntil && reward.validUntil < new Date()) {
      throw new BadRequestError('This reward has expired');
    }

    if (TIER_ORDER[membership.tier.code] < TIER_ORDER[reward.minTierCode]) {
      throw new BadRequestError(`This reward requires at least ${reward.minTierCode} tier`);
    }

    await applyLoyaltyLedgerEntry(
      {
        membershipId: membership.id,
        type: 'REDEEM',
        pointsDelta: -reward.pointsCost,
        description: `Redeemed reward "${reward.title}"`,
        referenceType: 'REWARD',
        referenceId: reward.id,
        idempotencyKey: idempotencyKey ? `reward-ledger:${idempotencyKey}` : null,
        performedById: actorUserId
      },
      tx
    );

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);

    return tx.rewardRedemption.create({
      data: {
        membershipId: membership.id,
        rewardId: reward.id,
        voucherCode: generateCode('RWD'),
        pointsSpent: reward.pointsCost,
        status: 'APPROVED',
        approvedById: actorUserId,
        idempotencyKey,
        expiresAt
      },
      include: { reward: true }
    });
  });
}

module.exports = {
  TIER_ORDER,
  ensureCustomerMembership,
  applyLoyaltyLedgerEntry,
  evaluateAndUpgradeTier,
  awardSaleLoyaltyPoints,
  redeemRewardCatalogItem
};
