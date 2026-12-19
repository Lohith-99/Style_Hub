const test = require('node:test');
const assert = require('node:assert/strict');
const { calculatePosTotals, resolveLineGstRate } = require('../src/modules/sales/pos.calculator');
const { verifyMetaSignature } = require('../src/modules/whatsapp/whatsapp.client');
const { hmacSha256Hex } = require('../src/utils/crypto');

const DEFAULT_SETTINGS = {
  gstLowRate: 5,
  gstHighRate: 12,
  gstThresholdAmount: 1000,
  allowCombineDiscountAndReward: false,
  pointsRedemptionValueRupees: 1
};

test('GST rate resolves 5% for unit price <= 1000 and 12% above 1000', () => {
  assert.equal(resolveLineGstRate(950, null, DEFAULT_SETTINGS), 5);
  assert.equal(resolveLineGstRate(1000, null, DEFAULT_SETTINGS), 5);
  assert.equal(resolveLineGstRate(1001, null, DEFAULT_SETTINGS), 12);
  assert.equal(resolveLineGstRate(2500, 18, DEFAULT_SETTINGS), 18);
});

test('POS calculation computes membership discount, split CGST/SGST and grand total accurately', () => {
  const result = calculatePosTotals({
    items: [
      { variantId: 'v1', quantity: 1, unitPrice: 950, itemDiscount: 0, productGstRate: null },
      { variantId: 'v2', quantity: 1, unitPrice: 2000, itemDiscount: 0, productGstRate: null }
    ],
    settings: DEFAULT_SETTINGS,
    membershipDiscountPercent: 10 // 10% Platinum discount
  });

  // Subtotal = 2950, 10% membership discount = 295 -> taxable = 2655
  assert.equal(result.subtotal, 2950);
  assert.equal(result.membershipDiscount, 295);
  assert.equal(result.taxableAmount, 2655);
  // Item 1 discounted unit = 855 (<=1000 => 5% GST = 42.75)
  // Item 2 discounted unit = 1800 (>1000 => 12% GST = 216.00)
  // Total GST = 258.75 -> CGST 129.38 + SGST 129.37
  assert.equal(result.taxTotal, 258.75);
  assert.equal(result.cgstTotal + result.sgstTotal, result.taxTotal);
  assert.equal(result.grandTotal, 2913.75);
});

test('POS rejects combining membership tier discount with reward voucher when disallowed', () => {
  assert.throws(() => {
    calculatePosTotals({
      items: [{ variantId: 'v1', quantity: 1, unitPrice: 2000 }],
      settings: { ...DEFAULT_SETTINGS, allowCombineDiscountAndReward: false },
      membershipDiscountPercent: 5,
      rewardVoucher: { rewardType: 'DISCOUNT_FLAT', discountValue: 150 }
    });
  }, /does not allow combining membership tier discount/i);
});

test('POS supports offer cap and loyalty points redemption', () => {
  const result = calculatePosTotals({
    items: [{ variantId: 'v1', quantity: 2, unitPrice: 1500 }],
    settings: DEFAULT_SETTINGS,
    offer: {
      discountType: 'PERCENTAGE',
      discountValue: 20,
      minPurchaseAmount: 1000,
      maxDiscountAmount: 400
    },
    pointsToRedeem: 100
  });

  // Subtotal 3000, offer 20% = 600 capped to 400, points = 100 -> taxable 2500
  assert.equal(result.offerDiscount, 400);
  assert.equal(result.loyaltyPointsDiscount, 100);
  assert.equal(result.taxableAmount, 2500);
  // Effective unit price = 1250 (>1000 => 12% GST = 300)
  assert.equal(result.taxTotal, 300);
  assert.equal(result.grandTotal, 2800);
});

test('WhatsApp Meta HMAC-SHA256 webhook signature verification rejects tampered payloads', () => {
  const secret = 'test_meta_app_secret_123';
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  const validSig = `sha256=${hmacSha256Hex(secret, rawBody)}`;

  assert.equal(verifyMetaSignature(rawBody, validSig, secret).valid, true);
  assert.equal(verifyMetaSignature(rawBody + ' ', validSig, secret).valid, false);
  assert.equal(verifyMetaSignature(rawBody, 'sha256=deadbeef', secret).valid, false);
  assert.equal(verifyMetaSignature(rawBody, undefined, secret).valid, false);
});
