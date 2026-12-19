const prisma = require('../../config/prisma');
const { BadRequestError, ForbiddenError, NotFoundError } = require('../../utils/errors');
const { generateCode } = require('../../utils/crypto');
const { recordAuditLog } = require('../../utils/audit');
const { emitStaffEvent } = require('../../sockets');
const { getOrCreateStoreSettings } = require('../settings/settings.routes');
const loyaltyService = require('../loyalty/loyalty.service');
const { calculatePosTotals, round2 } = require('./pos.calculator');

async function generateUniqueInvoiceNumber(tx) {
  const now = new Date();
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')
  ].join('');
  const countToday = await tx.invoice.count({
    where: {
      invoiceNumber: { startsWith: `INV-${datePart}-` }
    }
  });
  const seq = String(countToday + 1).padStart(4, '0');
  const suffix = Math.floor(10 + Math.random() * 89);
  return `INV-${datePart}-${seq}-${suffix}`;
}

async function createPosSale({ payload, user, ipAddress = null }) {
  // 1. Verify cashier permissions
  let cashier = await prisma.employee.findUnique({ where: { userId: user.id } });
  if (!cashier && user.role === 'ADMIN') {
    // Ensure admin has an employee record if acting as cashier
    cashier = await prisma.employee.findFirst({ where: { isActive: true } });
  }
  if (!cashier || !cashier.isActive) {
    throw new ForbiddenError('Active cashier employee profile is required to process POS bills');
  }

  // 2. Idempotency check
  const existingSale = await prisma.sale.findUnique({
    where: { idempotencyKey: payload.idempotencyKey },
    include: {
      customer: { include: { membership: { include: { tier: true } } } },
      cashier: true,
      items: true,
      payments: true,
      invoice: true
    }
  });
  if (existingSale) {
    return { sale: existingSale, idempotentHit: true };
  }

  const settings = await getOrCreateStoreSettings();

  const sale = await prisma.$transaction(async (tx) => {
    // Re-check idempotency inside transaction
    const txExisting = await tx.sale.findUnique({
      where: { idempotencyKey: payload.idempotencyKey },
      include: { items: true, payments: true, invoice: true, customer: true, cashier: true }
    });
    if (txExisting) return txExisting;

    // 3 & 4. Lock relevant inventory rows in deterministic order to avoid deadlocks and validate stock
    const sortedVariantIds = Array.from(new Set(payload.items.map((i) => i.variantId))).sort();
    const lockedInventoryMap = new Map();
    const variantDetailsMap = new Map();

    for (const variantId of sortedVariantIds) {
      const invRows = await tx.$queryRaw`
        SELECT id, variant_id, quantity, shop_floor_qty, backroom_qty
        FROM inventory
        WHERE variant_id = ${variantId}::uuid
        FOR UPDATE
      `;
      if (!invRows || invRows.length === 0) {
        throw new NotFoundError(`Inventory missing for variant ${variantId}`);
      }
      lockedInventoryMap.set(variantId, invRows[0]);

      const variant = await tx.productVariant.findUnique({
        where: { id: variantId },
        include: { product: true }
      });
      if (!variant || !variant.isActive || !variant.product.isActive) {
        throw new BadRequestError(`Variant ${variantId} is inactive or unavailable`);
      }
      variantDetailsMap.set(variantId, variant);
    }

    // Aggregate quantities per variant to catch duplicate line items exceeding stock
    const requestedQtyByVariant = new Map();
    for (const item of payload.items) {
      requestedQtyByVariant.set(
        item.variantId,
        (requestedQtyByVariant.get(item.variantId) || 0) + Number(item.quantity)
      );
    }
    for (const [variantId, totalQty] of requestedQtyByVariant.entries()) {
      const inv = lockedInventoryMap.get(variantId);
      const variant = variantDetailsMap.get(variantId);
      if (Number(inv.quantity) < totalQty) {
        throw new BadRequestError(
          `Insufficient stock for ${variant.product.name} (${variant.size}/${variant.color}): requested ${totalQty}, available ${inv.quantity}`
        );
      }
    }

    // Load optional customer + membership
    let customer = null;
    let membershipDiscountPercent = 0;
    if (payload.customerId) {
      customer = await tx.customer.findUnique({
        where: { id: payload.customerId },
        include: { membership: { include: { tier: true } } }
      });
      if (!customer) throw new NotFoundError('Customer not found');
      if (customer.membership?.tier?.isActive) {
        membershipDiscountPercent = Number(customer.membership.tier.discountPercent);
      }
    }

    // Load optional offer
    let offer = null;
    if (payload.offerId || payload.offerCode) {
      const now = new Date();
      offer = await tx.offer.findFirst({
        where: {
          ...(payload.offerId ? { id: payload.offerId } : { code: payload.offerCode }),
          isActive: true,
          startsAt: { lte: now },
          endsAt: { gte: now }
        }
      });
      if (!offer) throw new BadRequestError('Offer is invalid or expired');
    }

    // Load optional reward redemption voucher
    let rewardRedemption = null;
    let rewardVoucher = null;
    if (payload.rewardRedemptionId || payload.voucherCode) {
      rewardRedemption = await tx.rewardRedemption.findFirst({
        where: {
          ...(payload.rewardRedemptionId
            ? { id: payload.rewardRedemptionId }
            : { voucherCode: payload.voucherCode }),
          status: 'APPROVED'
        },
        include: { reward: true, membership: true }
      });
      if (!rewardRedemption) {
        throw new BadRequestError('Reward voucher is invalid, already used, or expired');
      }
      if (rewardRedemption.expiresAt && rewardRedemption.expiresAt < new Date()) {
        throw new BadRequestError('Reward voucher has expired');
      }
      if (customer && rewardRedemption.membership.customerId !== customer.id) {
        throw new BadRequestError('This reward voucher belongs to another customer');
      }
      rewardVoucher = rewardRedemption.reward;
    }

    // Validate loyalty points to redeem
    const pointsToRedeem = Number(payload.pointsToRedeem || 0);
    if (pointsToRedeem > 0) {
      if (!customer || !customer.membership) {
        throw new BadRequestError('Customer membership is required to redeem loyalty points');
      }
      if (customer.membership.pointsBalance < pointsToRedeem) {
        throw new BadRequestError(
          `Customer only has ${customer.membership.pointsBalance} points available`
        );
      }
    }

    // Validate cashier manual discount limit (Admins bypass staff limit)
    const manualDiscountPercent = Number(payload.manualDiscountPercent || 0);
    const manualDiscountAmount = Number(payload.manualDiscountAmount || 0);
    if (user.role !== 'ADMIN') {
      const lineSubtotal = payload.items.reduce((sum, item) => {
        const v = variantDetailsMap.get(item.variantId);
        return sum + Number(v.price) * Number(item.quantity);
      }, 0);
      const effectiveManualPct =
        manualDiscountPercent > 0
          ? manualDiscountPercent
          : lineSubtotal > 0
          ? (manualDiscountAmount / lineSubtotal) * 100
          : 0;
      if (effectiveManualPct > Number(cashier.maxDiscountPercent) + 0.01) {
        throw new ForbiddenError(
          `Manual discount exceeds your authorized limit of ${Number(cashier.maxDiscountPercent)}%`
        );
      }
    }

    // 5 & 6. Calculate discounts & GST
    const calcInputItems = payload.items.map((item) => {
      const variant = variantDetailsMap.get(item.variantId);
      return {
        variantId: variant.id,
        quantity: item.quantity,
        unitPrice: Number(variant.price),
        itemDiscount: Number(item.itemDiscount || 0),
        productGstRate: variant.product.gstRate !== null ? Number(variant.product.gstRate) : null,
        variant
      };
    });

    const totals = calculatePosTotals({
      items: calcInputItems,
      settings,
      offer,
      membershipDiscountPercent: payload.applyMembershipDiscount === false ? 0 : membershipDiscountPercent,
      rewardVoucher,
      pointsToRedeem,
      manualDiscountPercent,
      manualDiscountAmount
    });

    // 7. Validate physical payment totals (CASH, UPI, CARD)
    const paymentSum = round2(payload.payments.reduce((s, p) => s + Number(p.amount), 0));
    if (Math.abs(paymentSum - totals.grandTotal) > 0.05) {
      throw new BadRequestError(
        `Payment total (₹${paymentSum.toFixed(2)}) does not match invoice grand total (₹${totals.grandTotal.toFixed(2)})`
      );
    }

    const preparedPayments = payload.payments.map((p) => {
      const amount = round2(Number(p.amount));
      let tenderedAmount = p.tenderedAmount !== undefined && p.tenderedAmount !== null ? round2(Number(p.tenderedAmount)) : null;
      let changeGiven = null;
      if (p.method === 'CASH') {
        if (tenderedAmount !== null) {
          if (tenderedAmount < amount) {
            throw new BadRequestError('Cash tendered amount cannot be less than cash payment amount');
          }
          changeGiven = round2(tenderedAmount - amount);
        } else {
          tenderedAmount = amount;
          changeGiven = 0;
        }
      }
      return {
        method: p.method,
        amount,
        referenceNumber: p.referenceNumber || null,
        tenderedAmount,
        changeGiven
      };
    });

    // 13. Unique invoice number
    const invoiceNumber = await generateUniqueInvoiceNumber(tx);

    // 8 & 9 & 10. Create Sale, SaleItems (snapshots), and Payments
    const createdSale = await tx.sale.create({
      data: {
        invoiceNumber,
        customerId: customer ? customer.id : null,
        cashierId: cashier.id,
        offerId: offer ? offer.id : null,
        rewardRedemptionId: rewardRedemption ? rewardRedemption.id : null,
        idempotencyKey: payload.idempotencyKey,
        status: 'COMPLETED',
        subtotal: totals.subtotal,
        itemDiscountTotal: totals.itemDiscountTotal,
        offerDiscount: totals.offerDiscount,
        membershipDiscount: totals.membershipDiscount,
        loyaltyPointsDiscount: round2(totals.loyaltyPointsDiscount + totals.rewardVoucherDiscount),
        manualDiscount: totals.manualDiscount,
        taxableAmount: totals.taxableAmount,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        taxTotal: totals.taxTotal,
        grandTotal: totals.grandTotal,
        pointsRedeemed: pointsToRedeem,
        notes: payload.notes || null,
        items: {
          create: totals.items.map((line) => ({
            variantId: line.variant.id,
            productNameSnapshot: line.variant.product.name,
            variantSkuSnapshot: line.variant.sku,
            sizeSnapshot: line.variant.size,
            colorSnapshot: line.variant.color,
            quantity: line.quantity,
            unitPriceSnapshot: line.unitPrice,
            discountSnapshot: line.totalLineDiscount,
            gstRateSnapshot: line.gstRate,
            taxAmountSnapshot: line.taxAmount,
            lineTotal: line.lineTotal
          }))
        },
        payments: {
          create: preparedPayments
        }
      },
      include: {
        items: true,
        payments: true,
        customer: true,
        cashier: true
      }
    });

    // 11 & 12. Deduct stock & create stock movements
    for (const [variantId, qtySold] of requestedQtyByVariant.entries()) {
      const inv = lockedInventoryMap.get(variantId);
      const prevQty = Number(inv.quantity);
      const newQty = prevQty - qtySold;
      let shopFloorQty = Number(inv.shop_floor_qty);
      let backroomQty = Number(inv.backroom_qty);

      if (shopFloorQty >= qtySold) {
        shopFloorQty -= qtySold;
      } else {
        const overflow = qtySold - shopFloorQty;
        shopFloorQty = 0;
        backroomQty = Math.max(0, backroomQty - overflow);
      }

      await tx.inventory.update({
        where: { variantId },
        data: { quantity: newQty, shopFloorQty, backroomQty }
      });

      await tx.stockMovement.create({
        data: {
          variantId,
          type: 'SALE',
          quantityDelta: -qtySold,
          previousQty: prevQty,
          newQty,
          reason: `In-store POS sale ${invoiceNumber}`,
          referenceType: 'SALE',
          referenceId: createdSale.id,
          performedById: user.id
        }
      });
    }

    // Mark reward redemption voucher USED if applied
    if (rewardRedemption) {
      await tx.rewardRedemption.update({
        where: { id: rewardRedemption.id },
        data: { status: 'USED', usedAt: new Date() }
      });
    }

    // Deduct redeemed loyalty points in ledger
    if (pointsToRedeem > 0 && customer?.membership) {
      await loyaltyService.applyLoyaltyLedgerEntry(
        {
          membershipId: customer.membership.id,
          type: 'REDEEM',
          pointsDelta: -pointsToRedeem,
          description: `Redeemed ${pointsToRedeem} pts on bill ${invoiceNumber}`,
          referenceType: 'SALE',
          referenceId: createdSale.id,
          idempotencyKey: `sale-redeem:${createdSale.id}`,
          performedById: user.id
        },
        tx
      );
    }

    // 14 & 15. Award loyalty points & evaluate tier upgrade
    let pointsEarned = 0;
    let upgradedTier = null;
    if (customer) {
      const loyaltyRes = await loyaltyService.awardSaleLoyaltyPoints(
        {
          customerId: customer.id,
          saleId: createdSale.id,
          invoiceNumber,
          eligibleNetAmount: totals.taxableAmount,
          grandTotal: totals.grandTotal,
          pointsExpiryDays: settings.pointsExpiryDays
        },
        tx
      );
      pointsEarned = loyaltyRes.pointsEarned;
      upgradedTier = loyaltyRes.upgradedTier;

      await tx.sale.update({
        where: { id: createdSale.id },
        data: { pointsEarned }
      });
    }

    // Create Invoice record
    await tx.invoice.create({
      data: {
        saleId: createdSale.id,
        invoiceNumber,
        customerNameSnapshot: customer ? customer.fullName : payload.walkInCustomerName || 'Walk-in Customer',
        customerPhoneSnapshot: customer ? customer.phone : payload.walkInCustomerPhone || null,
        storeGstinSnapshot: settings.gstin,
        subtotal: totals.subtotal,
        discountTotal: totals.totalDiscount,
        taxTotal: totals.taxTotal,
        grandTotal: totals.grandTotal,
        metadataJson: {
          storeName: settings.storeName,
          storeAddress: `${settings.addressLine1}, ${settings.city}, ${settings.state} ${settings.postalCode}`,
          cgstTotal: totals.cgstTotal,
          sgstTotal: totals.sgstTotal,
          pointsEarned,
          pointsRedeemed: pointsToRedeem,
          upgradedTier
        }
      }
    });

    await recordAuditLog(
      {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'POS_SALE_COMPLETED',
        entityType: 'Sale',
        entityId: createdSale.id,
        summary: `Completed POS sale ${invoiceNumber} for ₹${totals.grandTotal.toFixed(2)}`,
        metadata: { invoiceNumber, grandTotal: totals.grandTotal, pointsEarned, pointsToRedeem },
        ipAddress
      },
      tx
    );

    return tx.sale.findUnique({
      where: { id: createdSale.id },
      include: {
        customer: { include: { membership: { include: { tier: true } } } },
        cashier: true,
        items: true,
        payments: true,
        invoice: true
      }
    });
  });

  emitStaffEvent('pos:sale-completed', {
    id: sale.id,
    invoiceNumber: sale.invoiceNumber,
    grandTotal: Number(sale.grandTotal)
  });

  return { sale, idempotentHit: false };
}

async function processSaleReturn({ saleId, payload, user, ipAddress = null }) {
  let cashier = await prisma.employee.findUnique({ where: { userId: user.id } });
  if (!cashier && user.role === 'ADMIN') {
    cashier = await prisma.employee.findFirst({ where: { isActive: true } });
  }
  if (!cashier || !cashier.isActive) {
    throw new ForbiddenError('Active staff employee profile required');
  }
  if (user.role !== 'ADMIN' && !cashier.canProcessReturns) {
    throw new ForbiddenError('You do not have permission to process returns or exchanges');
  }

  const returnRecord = await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({
      where: { id: saleId },
      include: {
        items: true,
        customer: { include: { membership: true } }
      }
    });
    if (!sale) throw new NotFoundError('Original sale not found');

    let totalRefund = 0;
    const returnItemsData = [];

    for (const reqItem of payload.items) {
      const saleItem = sale.items.find((si) => si.id === reqItem.saleItemId);
      if (!saleItem) {
        throw new NotFoundError(`Sale item ${reqItem.saleItemId} not found in sale`);
      }

      const returnableQty = saleItem.quantity - saleItem.returnedQty;
      if (reqItem.quantity > returnableQty) {
        throw new BadRequestError(
          `Cannot return ${reqItem.quantity} of ${saleItem.productNameSnapshot}; only ${returnableQty} remaining`
        );
      }

      const unitPaid = Number(saleItem.lineTotal) / saleItem.quantity;
      const itemRefund = round2(unitPaid * reqItem.quantity);
      totalRefund = round2(totalRefund + itemRefund);

      await tx.saleItem.update({
        where: { id: saleItem.id },
        data: { returnedQty: { increment: reqItem.quantity } }
      });

      const restocked = reqItem.restocked !== false;
      if (restocked) {
        const invRows = await tx.$queryRaw`
          SELECT quantity, shop_floor_qty FROM inventory WHERE variant_id = ${saleItem.variantId}::uuid FOR UPDATE
        `;
        if (invRows && invRows.length > 0) {
          const prevQty = Number(invRows[0].quantity);
          const newQty = prevQty + reqItem.quantity;
          await tx.inventory.update({
            where: { variantId: saleItem.variantId },
            data: {
              quantity: newQty,
              shopFloorQty: Number(invRows[0].shop_floor_qty) + reqItem.quantity
            }
          });
          await tx.stockMovement.create({
            data: {
              variantId: saleItem.variantId,
              type: payload.returnType === 'EXCHANGE' ? 'EXCHANGE_IN' : 'RETURN',
              quantityDelta: reqItem.quantity,
              previousQty: prevQty,
              newQty,
              reason: `${payload.returnType} against ${sale.invoiceNumber}: ${payload.reason || 'Customer return'}`,
              referenceType: 'RETURN',
              referenceId: sale.id,
              performedById: user.id
            }
          });
        }
      }

      returnItemsData.push({
        saleItemId: saleItem.id,
        variantId: saleItem.variantId,
        quantity: reqItem.quantity,
        refundAmount: itemRefund,
        restocked,
        conditionNote: reqItem.conditionNote || null
      });
    }

    // Proportional loyalty points reversal (clamped to prevent negative balance!)
    let pointsReversed = 0;
    if (sale.customer?.membership && sale.pointsEarned > 0 && Number(sale.grandTotal) > 0) {
      const proportion = Math.min(1, totalRefund / Number(sale.grandTotal));
      const desiredReversal = Math.round(sale.pointsEarned * proportion);
      const currentRows = await tx.$queryRaw`
        SELECT points_balance FROM memberships WHERE id = ${sale.customer.membership.id}::uuid FOR UPDATE
      `;
      const currentBalance = Number(currentRows[0]?.points_balance || 0);
      pointsReversed = Math.min(currentBalance, desiredReversal);

      if (pointsReversed > 0) {
        await loyaltyService.applyLoyaltyLedgerEntry(
          {
            membershipId: sale.customer.membership.id,
            type: 'REVERSE',
            pointsDelta: -pointsReversed,
            description: `Points reversed for return on ${sale.invoiceNumber}`,
            referenceType: 'RETURN',
            referenceId: sale.id,
            performedById: user.id
          },
          tx
        );
      }

      const nextAnnual = Math.max(0, Number(sale.customer.membership.annualEligibleSpend) - totalRefund);
      await tx.membership.update({
        where: { id: sale.customer.membership.id },
        data: { annualEligibleSpend: round2(nextAnnual) }
      });
    }

    // Check updated sale status
    const refreshedItems = await tx.saleItem.findMany({ where: { saleId: sale.id } });
    const allReturned = refreshedItems.every((i) => i.returnedQty >= i.quantity);
    await tx.sale.update({
      where: { id: sale.id },
      data: { status: allReturned ? 'FULLY_RETURNED' : 'PARTIALLY_RETURNED' }
    });

    // Optional Exchange replacement items
    let exchangeOutTotal = 0;
    if (payload.returnType === 'EXCHANGE' && Array.isArray(payload.exchangeItems) && payload.exchangeItems.length > 0) {
      for (const ex of payload.exchangeItems) {
        const invRows = await tx.$queryRaw`
          SELECT quantity, shop_floor_qty, backroom_qty FROM inventory WHERE variant_id = ${ex.variantId}::uuid FOR UPDATE
        `;
        if (!invRows || invRows.length === 0) throw new NotFoundError('Exchange variant inventory not found');
        const prevQty = Number(invRows[0].quantity);
        if (prevQty < ex.quantity) throw new BadRequestError('Insufficient stock for exchange item');
        const variant = await tx.productVariant.findUnique({ where: { id: ex.variantId } });
        exchangeOutTotal = round2(exchangeOutTotal + Number(variant.price) * ex.quantity);

        const newQty = prevQty - ex.quantity;
        await tx.inventory.update({
          where: { variantId: ex.variantId },
          data: {
            quantity: newQty,
            shopFloorQty: Math.max(0, Number(invRows[0].shop_floor_qty) - ex.quantity)
          }
        });

        await tx.stockMovement.create({
          data: {
            variantId: ex.variantId,
            type: 'EXCHANGE_OUT',
            quantityDelta: -ex.quantity,
            previousQty: prevQty,
            newQty,
            reason: `Exchange replacement for ${sale.invoiceNumber}`,
            referenceType: 'EXCHANGE',
            referenceId: sale.id,
            performedById: user.id
          }
        });
      }
    }

    const netRefundAmount = Math.max(0, round2(totalRefund - exchangeOutTotal));

    const createdReturn = await tx.return.create({
      data: {
        returnNumber: generateCode('RET'),
        saleId: sale.id,
        processedById: cashier.id,
        returnType: payload.returnType,
        refundMethod: payload.refundMethod,
        refundAmount: netRefundAmount,
        pointsReversed,
        reason: payload.reason || null,
        items: { create: returnItemsData }
      },
      include: {
        items: { include: { variant: { include: { product: true } } } },
        sale: { select: { invoiceNumber: true, status: true } }
      }
    });

    await recordAuditLog(
      {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'POS_RETURN_PROCESSED',
        entityType: 'Return',
        entityId: createdReturn.id,
        summary: `Processed ${payload.returnType} ${createdReturn.returnNumber} on ${sale.invoiceNumber} (Refund ₹${netRefundAmount.toFixed(2)}, Reversed ${pointsReversed} pts)`,
        ipAddress
      },
      tx
    );

    return createdReturn;
  });

  return returnRecord;
}

module.exports = {
  createPosSale,
  processSaleReturn
};
