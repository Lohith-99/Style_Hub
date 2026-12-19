function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function resolveLineGstRate(unitNetPrice, productGstRate, settings) {
  if (productGstRate !== null && productGstRate !== undefined) {
    return Number(productGstRate);
  }
  const threshold = Number(settings.gstThresholdAmount ?? 1000);
  const lowRate = Number(settings.gstLowRate ?? 5);
  const highRate = Number(settings.gstHighRate ?? 12);
  return unitNetPrice <= threshold ? lowRate : highRate;
}

/**
 * Pure deterministic POS pricing, discount, and GST calculation engine.
 * Used identically by POS preview, atomic checkout, and unit tests.
 */
function calculatePosTotals({
  items,
  settings,
  offer = null,
  membershipDiscountPercent = 0,
  rewardVoucher = null,
  pointsToRedeem = 0,
  manualDiscountPercent = 0,
  manualDiscountAmount = 0
}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('At least one line item is required');
  }

  let subtotal = 0;
  let itemDiscountTotal = 0;

  const preparedLines = items.map((item) => {
    const qty = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);
    const lineGross = round2(unitPrice * qty);
    const lineItemDiscount = round2(Math.min(lineGross, Number(item.itemDiscount || 0)));
    const lineAfterItemDiscount = round2(lineGross - lineItemDiscount);

    subtotal = round2(subtotal + lineGross);
    itemDiscountTotal = round2(itemDiscountTotal + lineItemDiscount);

    return {
      ...item,
      quantity: qty,
      unitPrice,
      lineGross,
      lineItemDiscount,
      lineAfterItemDiscount
    };
  });

  const netAfterItemDiscounts = round2(subtotal - itemDiscountTotal);

  // 1. Store / Promo Offer discount
  let offerDiscount = 0;
  if (offer) {
    if (netAfterItemDiscounts >= Number(offer.minPurchaseAmount || 0)) {
      if (offer.discountType === 'PERCENTAGE') {
        offerDiscount = round2((netAfterItemDiscounts * Number(offer.discountValue)) / 100);
        if (offer.maxDiscountAmount) {
          offerDiscount = Math.min(offerDiscount, Number(offer.maxDiscountAmount));
        }
      } else {
        offerDiscount = Math.min(netAfterItemDiscounts, Number(offer.discountValue));
      }
    }
  }

  // 2. Membership Tier discount
  const remainingAfterOffer = Math.max(0, round2(netAfterItemDiscounts - offerDiscount));
  let membershipDiscount = 0;
  if (Number(membershipDiscountPercent) > 0) {
    membershipDiscount = round2((remainingAfterOffer * Number(membershipDiscountPercent)) / 100);
  }

  // 3. Reward Redemption voucher discount (respects allowCombineDiscountAndReward)
  let rewardVoucherDiscount = 0;
  if (rewardVoucher) {
    if (!settings.allowCombineDiscountAndReward && membershipDiscount > 0) {
      throw new Error(
        'Store policy does not allow combining membership tier discount with reward vouchers on the same bill'
      );
    }
    const baseForReward = Math.max(0, round2(remainingAfterOffer - membershipDiscount));
    if (rewardVoucher.rewardType === 'DISCOUNT_PERCENT') {
      rewardVoucherDiscount = round2((baseForReward * Number(rewardVoucher.discountValue)) / 100);
    } else {
      rewardVoucherDiscount = Math.min(baseForReward, Number(rewardVoucher.discountValue || 0));
    }
  }

  // 4. Loyalty Points direct redemption
  const pointRupeeValue = Number(settings.pointsRedemptionValueRupees ?? 1);
  const maxPointsCash = Math.max(
    0,
    round2(remainingAfterOffer - membershipDiscount - rewardVoucherDiscount)
  );
  const requestedPointsDiscount = round2(Number(pointsToRedeem || 0) * pointRupeeValue);
  const loyaltyPointsDiscount = Math.min(maxPointsCash, requestedPointsDiscount);

  // 5. Authorized Manual Cashier Discount
  const remainingBeforeManual = Math.max(
    0,
    round2(remainingAfterOffer - membershipDiscount - rewardVoucherDiscount - loyaltyPointsDiscount)
  );
  let manualDiscount = 0;
  if (Number(manualDiscountPercent) > 0) {
    manualDiscount = round2((remainingBeforeManual * Number(manualDiscountPercent)) / 100);
  } else if (Number(manualDiscountAmount) > 0) {
    manualDiscount = Math.min(remainingBeforeManual, round2(Number(manualDiscountAmount)));
  }

  const orderLevelDiscountTotal = round2(
    offerDiscount + membershipDiscount + rewardVoucherDiscount + loyaltyPointsDiscount + manualDiscount
  );

  const taxableAmount = Math.max(0, round2(netAfterItemDiscounts - orderLevelDiscountTotal));

  // Prorate order-level discount across items to compute exact per-line GST
  let taxTotal = 0;
  let allocatedOrderDiscount = 0;

  const computedItems = preparedLines.map((line, index) => {
    let lineOrderDiscount = 0;
    if (netAfterItemDiscounts > 0 && orderLevelDiscountTotal > 0) {
      if (index === preparedLines.length - 1) {
        lineOrderDiscount = round2(orderLevelDiscountTotal - allocatedOrderDiscount);
      } else {
        lineOrderDiscount = round2(
          (line.lineAfterItemDiscount / netAfterItemDiscounts) * orderLevelDiscountTotal
        );
        allocatedOrderDiscount = round2(allocatedOrderDiscount + lineOrderDiscount);
      }
    }

    const lineTaxable = Math.max(0, round2(line.lineAfterItemDiscount - lineOrderDiscount));
    const effectiveUnitNet = line.quantity > 0 ? lineTaxable / line.quantity : 0;
    const gstRate = resolveLineGstRate(effectiveUnitNet, line.productGstRate, settings);
    const taxAmount = round2((lineTaxable * gstRate) / 100);
    const lineTotal = round2(lineTaxable + taxAmount);

    taxTotal = round2(taxTotal + taxAmount);

    return {
      ...line,
      totalLineDiscount: round2(line.lineItemDiscount + lineOrderDiscount),
      lineTaxable,
      gstRate,
      taxAmount,
      lineTotal
    };
  });

  const cgstTotal = round2(taxTotal / 2);
  const sgstTotal = round2(taxTotal - cgstTotal);
  const grandTotal = round2(taxableAmount + taxTotal);

  return {
    subtotal,
    itemDiscountTotal,
    offerDiscount,
    membershipDiscount,
    rewardVoucherDiscount,
    loyaltyPointsDiscount,
    manualDiscount,
    totalDiscount: round2(itemDiscountTotal + orderLevelDiscountTotal),
    taxableAmount,
    cgstTotal,
    sgstTotal,
    taxTotal,
    grandTotal,
    items: computedItems
  };
}

module.exports = {
  round2,
  resolveLineGstRate,
  calculatePosTotals
};
