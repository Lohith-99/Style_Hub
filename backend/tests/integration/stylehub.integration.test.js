const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { execSync } = require('node:child_process');
const request = require('supertest');
const EmbeddedPostgres = require('embedded-postgres').default || require('embedded-postgres');

const TEST_PORT = 5439;
const TEST_DB_NAME = 'stylehub_test';
const TEST_DB_URL = `postgresql://stylehub:stylehub_test_pw@127.0.0.1:${TEST_PORT}/${TEST_DB_NAME}?schema=public`;

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = TEST_DB_URL;
process.env.DIRECT_URL = TEST_DB_URL;
process.env.WA_VERIFY_TOKEN = 'test_verify_token';
process.env.META_APP_SECRET = 'test_meta_secret';
process.env.GEMINI_API_KEY = '';
process.env.WA_ACCESS_TOKEN = '';
process.env.WA_PHONE_NUMBER_ID = '';

const pgDataDir = path.resolve(__dirname, '../../.pgdata-test');
let pgInstance = null;
let app = null;
let prisma = null;

test.before(async () => {
  try {
    if (fs.existsSync(pgDataDir)) {
      try {
        fs.rmSync(pgDataDir, { recursive: true, force: true });
      } catch (_e) {}
    }

    pgInstance = new EmbeddedPostgres({
      databaseDir: pgDataDir,
      user: 'stylehub',
      password: 'stylehub_test_pw',
      port: TEST_PORT,
      persistent: false,
      initdbFlags: ['--encoding=UTF8'],
      onLog: () => {}
    });

    await pgInstance.initialise();
    await pgInstance.start();
    await pgInstance.createDatabase(TEST_DB_NAME);

    const backendRoot = path.resolve(__dirname, '../..');
    try {
      execSync('npx prisma migrate deploy', {
        cwd: backendRoot,
        env: { ...process.env, DATABASE_URL: TEST_DB_URL, DIRECT_URL: TEST_DB_URL },
        stdio: 'pipe'
      });
    } catch (err) {
      console.error('prisma migrate deploy failed:', err.stdout?.toString(), err.stderr?.toString());
      throw err;
    }

    prisma = require('../../src/config/prisma');

    try {
      execSync('node prisma/seed.js', {
        cwd: backendRoot,
        env: { ...process.env, DATABASE_URL: TEST_DB_URL, DIRECT_URL: TEST_DB_URL },
        stdio: 'pipe'
      });
    } catch (err) {
      console.error('seed failed:', err.stdout?.toString(), err.stderr?.toString());
      throw err;
    }

    app = require('../../src/app');
    const { registerWhatsappQueues } = require('../../src/modules/whatsapp/whatsapp.service');
    registerWhatsappQueues();
  } catch (err) {
    console.error('TEST SETUP FAILED:', err);
    throw err;
  }
});

test.after(async () => {
  try {
    if (prisma) await Promise.race([prisma.$disconnect(), new Promise((r) => setTimeout(r, 2000))]);
    if (pgInstance) await Promise.race([pgInstance.stop(), new Promise((r) => setTimeout(r, 3000))]);
  } catch (e) {
    console.error('Teardown warning:', e.message);
  }
});

test('StyleHub End-to-End API & Business Logic Suite', async (t) => {
  let adminToken = '';
  let staffToken = '';
  let customerToken = '';
  let customerRefreshToken = '';
  let customerId = '';
  let testProductId = '';
  let testVariantId = '';
  let createdSaleId = '';
  let createdSaleItemId = '';

  await t.test('1. Authentication, Refresh Token Rotation & Reuse Detection', async () => {
    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@stylehub.store', password: 'Admin@123456' });
    assert.equal(adminLogin.status, 200);
    adminToken = adminLogin.body.data.accessToken;

    const staffLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'staff@stylehub.store', password: 'Staff@123456' });
    assert.equal(staffLogin.status, 200);
    staffToken = staffLogin.body.data.accessToken;

    const reg = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Test Boutique Shopper',
      email: 'shopper.e2e@stylehub.store',
      phone: '+919877776666',
      password: 'Password@123',
      marketingOptIn: true
    });
    assert.equal(reg.status, 201);
    customerToken = reg.body.data.accessToken;
    customerRefreshToken = reg.body.data.refreshToken;
    customerId = reg.body.data.user.customer.id;
    assert.ok(reg.body.data.user.customer.membership.qrToken.length >= 24);

    // Rotate refresh token
    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: customerRefreshToken });
    assert.equal(rotated.status, 200);
    const newRefresh = rotated.body.data.refreshToken;
    assert.notEqual(newRefresh, customerRefreshToken);

    // Reuse old revoked refresh token -> must fail with TOKEN_REUSE_DETECTED and revoke family
    const reuse = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: customerRefreshToken });
    assert.equal(reuse.status, 401);
    assert.equal(reuse.body.code, 'TOKEN_REUSE_DETECTED');

    // Re-login shopper cleanly
    const relogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'shopper.e2e@stylehub.store', password: 'Password@123' });
    customerToken = relogin.body.data.accessToken;
  });

  await t.test('2. Role-Based Access Control enforcement', async () => {
    // Customer cannot access POS or Admin endpoints
    const custOnSales = await request(app)
      .get('/api/v1/analytics/dashboard')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(custOnSales.status, 403);

    // Staff cannot update Store Settings (Admin-only)
    const staffOnSettings = await request(app)
      .put('/api/v1/settings')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ storeName: 'Hacked' });
    assert.equal(staffOnSettings.status, 403);
  });

  await t.test('3. Product CRUD, Inventory Receipts & Non-Negative Constraint', async () => {
    const [cats, brands] = await Promise.all([
      request(app).get('/api/v1/categories'),
      request(app).get('/api/v1/brands')
    ]);

    const createProd = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'E2E Tailored Indigo Shirt',
        skuPrefix: 'E2E-IND-01',
        description: 'Fine indigo cotton shirt for automated verification',
        categoryId: cats.body.data[0].id,
        brandId: brands.body.data[0].id,
        gender: 'MEN',
        collectionType: 'NEW_ARRIVAL',
        basePrice: 1500,
        tags: ['shirt', 'indigo'],
        isNewArrival: true,
        variants: [
          {
            sku: 'E2E-IND-01-L-BLU',
            barcode: '890999000111',
            size: 'L',
            color: 'Indigo',
            price: 1500,
            costPrice: 700,
            initialStock: 5
          }
        ]
      });

    assert.equal(createProd.status, 201);
    testProductId = createProd.body.data.id;
    testVariantId = createProd.body.data.variants[0].id;
    assert.equal(createProd.body.data.variants[0].stockQty, 5);

    // Negative adjustment beyond available stock must fail
    const badAdjust = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variantId: testVariantId, quantityDelta: -10, reason: 'Invalid over-deduction test' });
    assert.equal(badAdjust.status, 400);
  });

  await t.test('4. Store QR Session & Trial List do NOT deduct sellable inventory', async () => {
    const pubSettings = await request(app).get('/api/v1/settings/public');
    const storeQrToken = pubSettings.body.data.storeQrToken;

    const sessRes = await request(app)
      .post('/api/v1/trials/store-session')
      .send({ storeQrToken, guestName: 'QR Guest', guestPhone: '+919899990000' });
    assert.equal(sessRes.status, 201);

    const addTrial = await request(app)
      .post('/api/v1/trials/list/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: testProductId, variantId: testVariantId });
    assert.equal(addTrial.status, 201);

    const submitTrial = await request(app)
      .post('/api/v1/trials/submit')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ notes: 'Testing suite allocation' });
    assert.equal(submitTrial.status, 201);
    const bookingId = submitTrial.body.data.id;

    // Verify stock is still 5!
    const prodCheck = await request(app).get(`/api/v1/products/${testProductId}`);
    assert.equal(prodCheck.body.data.variants[0].stockQty, 5);

    // Staff allocates room
    const roomsRes = await request(app)
      .get('/api/v1/trials/rooms')
      .set('Authorization', `Bearer ${staffToken}`);
    const assignRes = await request(app)
      .post(`/api/v1/trials/bookings/${bookingId}/assign`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ trialRoomId: roomsRes.body.data[0].id });
    assert.equal(assignRes.status, 200);
    assert.equal(assignRes.body.data.status, 'ASSIGNED');
  });

  await t.test('5. Physical POS Billing with Split Payments, Idempotency, Loyalty & Returns', async () => {
    const idempKey = 'e2e-pos-sale-key-001';
    // 2 units @ 1500 = 3000 taxable, 12% GST = 360 -> Grand Total = 3360
    const salePayload = {
      idempotencyKey: idempKey,
      customerId,
      items: [{ variantId: testVariantId, quantity: 2 }],
      payments: [
        { method: 'CASH', amount: 1360, tenderedAmount: 1500 },
        { method: 'UPI', amount: 2000, referenceNumber: 'UPI-E2E-123' }
      ]
    };

    const saleRes = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(salePayload);
    assert.equal(saleRes.status, 201);
    createdSaleId = saleRes.body.data.id;
    createdSaleItemId = saleRes.body.data.items[0].id;
    assert.equal(Number(saleRes.body.data.grandTotal), 3360);
    assert.equal(saleRes.body.data.pointsEarned, 30); // SILVER = 1 pt per 100 on 3000 taxable

    // Stock deducted from 5 -> 3
    const prodAfterSale = await request(app).get(`/api/v1/products/${testProductId}`);
    assert.equal(prodAfterSale.body.data.variants[0].stockQty, 3);

    // Duplicate POS request with same idempotencyKey must NOT deduct stock or award points again
    const dupSale = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(salePayload);
    assert.equal(dupSale.status, 200);
    assert.equal(dupSale.body.data.id, createdSaleId);

    const prodAfterDup = await request(app).get(`/api/v1/products/${testProductId}`);
    assert.equal(prodAfterDup.body.data.variants[0].stockQty, 3);

    // Return 1 unit -> stock goes 3 -> 4, proportional 15 points reversed (30 -> 15)
    const retRes = await request(app)
      .post(`/api/v1/sales/${createdSaleId}/returns`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        returnType: 'RETURN',
        refundMethod: 'CASH',
        reason: 'Size too big',
        items: [{ saleItemId: createdSaleItemId, quantity: 1, restocked: true }]
      });
    assert.equal(retRes.status, 201);
    assert.equal(retRes.body.data.pointsReversed, 15);

    const prodAfterReturn = await request(app).get(`/api/v1/products/${testProductId}`);
    assert.equal(prodAfterReturn.body.data.variants[0].stockQty, 4);

    // Prevent negative balance when redeeming reward costing more than remaining 15 pts
    const rewardsRes = await request(app).get('/api/v1/loyalty/rewards');
    const expensiveReward = rewardsRes.body.data.find((r) => r.pointsCost >= 100);
    const badRedeem = await request(app)
      .post('/api/v1/loyalty/redeem')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ rewardId: expensiveReward.id });
    assert.equal(badRedeem.status, 400);
  });

  await t.test('6. WhatsApp Webhook Verification, Idempotency, AI DB Tools, Handover & STOP Opt-Out', async () => {
    const { hmacSha256Hex } = require('../../src/utils/crypto');

    const healthRes = await request(app).get('/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.database, 'connected');

    // GET challenge check
    const verifyOk = await request(app).get(
      '/api/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=test_verify_token&hub.challenge=CHALLENGE_OK'
    );
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.text, 'CHALLENGE_OK');

    const verifyFail = await request(app).get(
      '/api/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=NO'
    );
    assert.equal(verifyFail.status, 403);

    const sendSignedWebhook = async (waMsgId, from, text) => {
      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                value: {
                  contacts: [{ wa_id: from, profile: { name: 'Shopper E2E' } }],
                  messages: [{ id: waMsgId, from, type: 'text', text: { body: text } }]
                }
              }
            ]
          }
        ]
      };
      const raw = JSON.stringify(payload);
      const sig = `sha256=${hmacSha256Hex('test_meta_secret', raw)}`;
      return request(app)
        .post('/api/v1/whatsapp/webhook')
        .set('X-Hub-Signature-256', sig)
        .send(payload);
    };

    // Invalid signature rejected
    const badSigRes = await request(app)
      .post('/api/v1/whatsapp/webhook')
      .set('X-Hub-Signature-256', 'sha256=invalid')
      .send({ entry: [] });
    assert.equal(badSigRes.status, 403);

    // Valid AI product lookup via webhook
    const prodEnquiry = await sendSignedWebhook('wamid.e2e.1', '+919877776666', 'Do you have black jeans?');
    assert.equal(prodEnquiry.status, 200);
    assert.equal(prodEnquiry.body.data.processedCount, 1);

    // Duplicate webhook delivery must be ignored idempotently
    const dupWebhook = await sendSignedWebhook('wamid.e2e.1', '+919877776666', 'Do you have black jeans?');
    assert.equal(dupWebhook.status, 200);

    // Inspect conversation messages -> only 1 inbound + 1 AI outbound
    const convList = await request(app)
      .get('/api/v1/whatsapp/conversations?q=9877776666')
      .set('Authorization', `Bearer ${staffToken}`);
    const convId = convList.body.data[0].id;

    const convDetail = await request(app)
      .get(`/api/v1/whatsapp/conversations/${convId}`)
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(convDetail.body.data.messages.length, 2);
    assert.ok(convDetail.body.data.messages[1].content.includes('Noir Selvedge Tapered Jeans'));

    // Human handover pauses AI
    const handoverMsg = await sendSignedWebhook('wamid.e2e.2', '+919877776666', 'I want to talk to a staff member.');
    assert.equal(handoverMsg.status, 200);

    const convAfterHandover = await request(app)
      .get(`/api/v1/whatsapp/conversations/${convId}`)
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(convAfterHandover.body.data.status, 'HUMAN_HANDLING');

    // Follow-up message while HUMAN_HANDLING does NOT trigger AI reply
    await sendSignedWebhook('wamid.e2e.3', '+919877776666', 'Are you there?');
    const convWhileHuman = await request(app)
      .get(`/api/v1/whatsapp/conversations/${convId}`)
      .set('Authorization', `Bearer ${staffToken}`);
    const lastMsg = convWhileHuman.body.data.messages.at(-1);
    assert.equal(lastMsg.senderType, 'CUSTOMER');

    // STOP keyword opts customer out of marketing & campaign suppresses them
    await sendSignedWebhook('wamid.e2e.4', '+919877776666', 'STOP');
    const consentRow = await prisma.whatsappConsent.findUnique({ where: { phone: '+919877776666' } });
    assert.equal(consentRow.marketingOptIn, false);
    assert.equal(consentRow.stopKeywordReceived, true);

    const campRes = await request(app)
      .post('/api/v1/whatsapp/campaigns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'E2E Consent Check',
        segment: 'ALL_OPTED_IN',
        templateName: 'stylehub_test_tpl',
        messagePreview: 'Exclusive preview',
        sendNow: true
      });
    assert.equal(campRes.status, 201);
    assert.ok(campRes.body.data.suppressedCount >= 1);
  });
});
