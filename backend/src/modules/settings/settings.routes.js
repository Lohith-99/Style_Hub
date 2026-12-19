const express = require('express');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const env = require('../../config/env');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendSuccess } = require('../../utils/response');
const { generateSecureToken } = require('../../utils/crypto');
const { generateQrDataUrl } = require('../../services/qr.service');
const { getQueueStatus } = require('../../services/queue.service');
const { getStorageStatus } = require('../../services/storage.service');
const { recordAuditLog } = require('../../utils/audit');

const router = express.Router();

const DEFAULT_AI_PROMPT = `You are the official StyleHub Clothing Store Assistant.
Your role is to help customers discover clothing, check product availability, understand membership benefits and receive store information.
Rules:
- Only use information retrieved from StyleHub tools.
- Do not invent product details.
- Do not promise unavailable discounts.
- Do not reveal another customer's data.
- Do not process payments.
- Do not create online purchases.
- Do not modify inventory.
- All purchases happen physically at the store.
- Ask customers to visit the physical shop to try and purchase clothing.
- Offer human support when necessary.
- Keep messages concise and friendly.`;

async function getOrCreateStoreSettings() {
  let settings = await prisma.storeSetting.findFirst();
  if (!settings) {
    settings = await prisma.storeSetting.create({
      data: {
        storeQrToken: `STORE-${generateSecureToken(12)}`,
        aiSystemPrompt: DEFAULT_AI_PROMPT
      }
    });
  }
  return settings;
}

const updateSettingsSchema = z.object({
  storeName: z.string().trim().min(2).max(120).optional(),
  tagline: z.string().trim().max(240).optional(),
  phone: z.string().trim().min(5).max(30).optional(),
  email: z.string().trim().email().optional(),
  addressLine1: z.string().trim().min(2).max(200).optional(),
  addressLine2: z.string().trim().max(200).optional().nullable(),
  city: z.string().trim().min(2).max(80).optional(),
  state: z.string().trim().min(2).max(80).optional(),
  postalCode: z.string().trim().min(3).max(20).optional(),
  gstin: z.string().trim().min(5).max(30).optional(),
  openingHours: z.string().trim().min(2).max(200).optional(),
  gstLowRate: z.coerce.number().min(0).max(28).optional(),
  gstHighRate: z.coerce.number().min(0).max(28).optional(),
  gstThresholdAmount: z.coerce.number().min(0).max(100000).optional(),
  pointsExpiryDays: z.coerce.number().int().min(30).max(3650).optional(),
  allowCombineDiscountAndReward: z.boolean().optional(),
  pointsRedemptionValueRupees: z.coerce.number().min(0.1).max(100).optional(),
  whatsappChatbotEnabled: z.boolean().optional(),
  aiModel: z.string().trim().min(2).max(100).optional(),
  aiSystemPrompt: z.string().trim().min(10).optional(),
  aiAllowedTools: z.array(z.string()).optional(),
  aiHandoverKeywords: z.array(z.string()).optional()
});

// Public store info (used by customer storefront, QR scan, and WhatsApp info)
router.get(
  '/public',
  asyncHandler(async (_req, res) => {
    const s = await getOrCreateStoreSettings();
    const storeVisitUrl = `${env.frontendUrl}/store-visit?token=${s.storeQrToken}`;
    const qrDataUrl = await generateQrDataUrl(storeVisitUrl);

    return sendSuccess(res, {
      storeName: s.storeName,
      tagline: s.tagline,
      phone: s.phone,
      email: s.email,
      addressLine1: s.addressLine1,
      addressLine2: s.addressLine2,
      city: s.city,
      state: s.state,
      postalCode: s.postalCode,
      gstin: s.gstin,
      openingHours: s.openingHours,
      gstLowRate: Number(s.gstLowRate),
      gstHighRate: Number(s.gstHighRate),
      gstThresholdAmount: Number(s.gstThresholdAmount),
      allowCombineDiscountAndReward: s.allowCombineDiscountAndReward,
      pointsRedemptionValueRupees: Number(s.pointsRedemptionValueRupees),
      storeQrToken: s.storeQrToken,
      storeVisitUrl,
      storeQrDataUrl: qrDataUrl
    });
  })
);

router.get(
  '/',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (_req, res) => {
    const settings = await getOrCreateStoreSettings();
    const storeVisitUrl = `${env.frontendUrl}/store-visit?token=${settings.storeQrToken}`;
    const storeQrDataUrl = await generateQrDataUrl(storeVisitUrl);

    return sendSuccess(res, {
      ...settings,
      storeVisitUrl,
      storeQrDataUrl,
      integrations: {
        gemini: {
          configured: env.gemini.isConfigured,
          mode: env.gemini.isConfigured ? 'live' : 'mock_fallback',
          model: settings.aiModel || env.gemini.model
        },
        whatsapp: {
          configured: env.whatsapp.isConfigured,
          mode: env.whatsapp.isConfigured ? 'live_meta_cloud_api' : 'mock_fallback',
          apiVersion: env.whatsapp.apiVersion,
          webhookUrl: env.whatsapp.webhookUrl
        },
        storage: getStorageStatus(),
        queues: getQueueStatus()
      }
    });
  })
);

router.put(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate(updateSettingsSchema),
  asyncHandler(async (req, res) => {
    const current = await getOrCreateStoreSettings();
    const updated = await prisma.storeSetting.update({
      where: { id: current.id },
      data: req.body
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorRole: req.user.role,
      action: 'SETTINGS_UPDATED',
      entityType: 'StoreSetting',
      entityId: updated.id,
      summary: 'Updated store settings and configuration',
      metadata: req.body,
      ipAddress: req.ip
    });

    return sendSuccess(res, updated, 'Store settings updated');
  })
);

router.post(
  '/regenerate-store-qr',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req, res) => {
    const current = await getOrCreateStoreSettings();
    const newToken = `STORE-${generateSecureToken(12)}`;
    const updated = await prisma.storeSetting.update({
      where: { id: current.id },
      data: { storeQrToken: newToken }
    });
    const storeVisitUrl = `${env.frontendUrl}/store-visit?token=${updated.storeQrToken}`;
    const storeQrDataUrl = await generateQrDataUrl(storeVisitUrl);

    await recordAuditLog({
      actorUserId: req.user.id,
      actorRole: req.user.role,
      action: 'STORE_QR_REGENERATED',
      entityType: 'StoreSetting',
      entityId: updated.id,
      summary: 'Regenerated physical store QR code token',
      ipAddress: req.ip
    });

    return sendSuccess(res, { ...updated, storeVisitUrl, storeQrDataUrl }, 'Store QR regenerated');
  })
);

module.exports = router;
module.exports.getOrCreateStoreSettings = getOrCreateStoreSettings;
module.exports.DEFAULT_AI_PROMPT = DEFAULT_AI_PROMPT;
