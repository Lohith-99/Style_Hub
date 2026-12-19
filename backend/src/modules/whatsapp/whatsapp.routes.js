const express = require('express');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const env = require('../../config/env');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize, optionalAuth, requireStaffPermission } = require('../../middleware/auth');
const { sendCreated, sendSuccess } = require('../../utils/response');
const { ForbiddenError, NotFoundError } = require('../../utils/errors');
const whatsappClient = require('./whatsapp.client');
const whatsappService = require('./whatsapp.service');
const { recordAuditLog } = require('../../utils/audit');

const router = express.Router();

// ============================================================
// META WHATSAPP BUSINESS CLOUD API WEBHOOKS
// ============================================================

router.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === env.whatsapp.verifyToken) {
    return res.status(200).send(String(challenge || ''));
  }
  return res.status(403).json({ success: false, message: 'Webhook verification failed' });
});

router.post(
  '/webhook',
  asyncHandler(async (req, res) => {
    const signature = req.headers['x-hub-signature-256'];
    const sigCheck = whatsappClient.verifyMetaSignature(req.rawBody || JSON.stringify(req.body), signature);
    if (!sigCheck.valid) {
      throw new ForbiddenError(`Invalid Meta webhook signature: ${sigCheck.reason}`);
    }

    const processed = await whatsappService.enqueueWebhookPayload(req.body);
    return sendSuccess(res, {
      received: true,
      processedCount: processed.length,
      signatureVerification: sigCheck.skipped ? 'dev_mock_skipped' : 'verified'
    });
  })
);

// ============================================================
// DEV SIMULATOR ENDPOINT (Clear dev mock testing for inbox/AI)
// ============================================================

router.post(
  '/simulate-inbound',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate(
    z.object({
      phone: z.string().trim().min(8),
      senderName: z.string().trim().optional(),
      text: z.string().trim().min(1).max(1000)
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await whatsappService.processIncomingMessage({
      waMessageId: `sim_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      fromPhone: req.body.phone,
      senderName: req.body.senderName || 'Walk-in Enquirer',
      textBody: req.body.text
    });
    return sendCreated(res, result, 'Simulated inbound WhatsApp message processed');
  })
);

// ============================================================
// CONSENT MANAGEMENT (Customer or Staff/Admin)
// ============================================================

router.post(
  '/consent',
  optionalAuth,
  validate(
    z.object({
      phone: z.string().trim().min(8).max(20).optional(),
      serviceOptIn: z.boolean().optional(),
      marketingOptIn: z.boolean().optional(),
      consentSource: z.string().max(60).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const phone = req.body.phone || req.user?.customer?.phone;
    if (!phone) {
      return res.status(400).json({ success: false, message: 'Phone number is required' });
    }

    const consent = await whatsappService.updateConsent({
      customerId: req.user?.customer?.id || null,
      phone,
      serviceOptIn: req.body.serviceOptIn,
      marketingOptIn: req.body.marketingOptIn,
      consentSource: req.body.consentSource || 'CUSTOMER_PORTAL'
    });

    return sendSuccess(res, consent, 'WhatsApp consent preferences updated');
  })
);

// ============================================================
// WHATSAPP CONVERSATIONS, INBOX & CAMPAIGNS (ADMIN / STAFF)
// ============================================================

router.use(authenticate);

router.get(
  '/overview',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (_req, res) => {
    const [
      totalConversations,
      activeConversations,
      aiHandled,
      humanHandled,
      sentCount,
      deliveredCount,
      failedCount,
      closedAiWithoutHandover
    ] = await Promise.all([
      prisma.whatsappConversation.count(),
      prisma.whatsappConversation.count({ where: { status: { in: ['AI_HANDLING', 'HUMAN_HANDLING'] } } }),
      prisma.whatsappConversation.count({ where: { status: 'AI_HANDLING' } }),
      prisma.whatsappConversation.count({ where: { status: 'HUMAN_HANDLING' } }),
      prisma.whatsappMessage.count({ where: { direction: 'OUTBOUND' } }),
      prisma.whatsappMessage.count({ where: { direction: 'OUTBOUND', deliveryStatus: { in: ['DELIVERED', 'READ'] } } }),
      prisma.whatsappMessage.count({ where: { direction: 'OUTBOUND', deliveryStatus: 'FAILED' } }),
      prisma.whatsappConversation.count({ where: { handoverReason: null, status: { in: ['AI_HANDLING', 'CLOSED'] } } })
    ]);

    const aiResolutionRate =
      totalConversations > 0
        ? Math.round((closedAiWithoutHandover / totalConversations) * 100)
        : 100;

    return sendSuccess(res, {
      totalConversations,
      activeConversations,
      aiHandled,
      humanHandled,
      messagesSent: sentCount,
      messagesDelivered: deliveredCount,
      failedMessages: failedCount,
      aiResolutionRate,
      integrationMode: env.whatsapp.isConfigured ? 'live_meta_cloud_api' : 'dev_mock_mode',
      geminiMode: env.gemini.isConfigured ? 'live_gemini_api' : 'dev_mock_db_grounded'
    });
  })
);

router.get(
  '/conversations',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (req, res) => {
    const status = req.query.status || undefined;
    const q = req.query.q ? String(req.query.q).trim() : '';

    const where = {
      ...(status ? { status: String(status) } : {}),
      ...(q
        ? {
            OR: [
              { phone: { contains: q, mode: 'insensitive' } },
              { customerName: { contains: q, mode: 'insensitive' } },
              { lastMessageText: { contains: q, mode: 'insensitive' } }
            ]
          }
        : {})
    };

    const conversations = await prisma.whatsappConversation.findMany({
      where,
      include: {
        customer: {
          select: {
            id: true,
            fullName: true,
            membership: { include: { tier: true } },
            whatsappConsent: true
          }
        },
        assignedEmployee: { select: { id: true, fullName: true } }
      },
      orderBy: { lastMessageAt: 'desc' }
    });

    return sendSuccess(res, conversations);
  })
);

router.get(
  '/conversations/:id',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (req, res) => {
    const conv = await prisma.whatsappConversation.findUnique({
      where: { id: req.params.id },
      include: {
        customer: {
          include: {
            membership: { include: { tier: true } },
            whatsappConsent: true
          }
        },
        assignedEmployee: { select: { id: true, fullName: true } },
        messages: { orderBy: { createdAt: 'asc' } },
        aiHistory: { orderBy: { createdAt: 'asc' } }
      }
    });
    if (!conv) throw new NotFoundError('Conversation not found');

    if (conv.unreadCount > 0) {
      await prisma.whatsappConversation.update({
        where: { id: conv.id },
        data: { unreadCount: 0 }
      });
    }

    return sendSuccess(res, conv);
  })
);

router.post(
  '/conversations/:id/reply',
  authorize('ADMIN', 'STAFF'),
  requireStaffPermission('canRespondWhatsapp'),
  validate(z.object({ content: z.string().trim().min(1).max(2000) })),
  asyncHandler(async (req, res) => {
    const msg = await whatsappService.sendOutboundMessage({
      conversationId: req.params.id,
      senderType: 'STAFF',
      content: req.body.content
    });
    return sendCreated(res, msg, 'Reply sent');
  })
);

router.post(
  '/conversations/:id/assign',
  authorize('ADMIN', 'STAFF'),
  validate(z.object({ employeeId: z.string().uuid() })),
  asyncHandler(async (req, res) => {
    const updated = await prisma.whatsappConversation.update({
      where: { id: req.params.id },
      data: {
        assignedEmployeeId: req.body.employeeId,
        status: 'HUMAN_HANDLING'
      },
      include: { assignedEmployee: { select: { id: true, fullName: true } } }
    });
    return sendSuccess(res, updated, 'Conversation assigned to staff');
  })
);

router.post(
  '/conversations/:id/handover',
  authorize('ADMIN', 'STAFF'),
  validate(z.object({ reason: z.string().max(300).optional() }).optional()),
  asyncHandler(async (req, res) => {
    const updated = await prisma.whatsappConversation.update({
      where: { id: req.params.id },
      data: {
        status: 'HUMAN_HANDLING',
        handoverReason: req.body?.reason || 'Manual staff handover',
        assignedEmployeeId: req.user.employee?.id || null
      }
    });
    return sendSuccess(res, updated, 'Switched to human handling; AI paused');
  })
);

router.post(
  '/conversations/:id/close',
  authorize('ADMIN', 'STAFF'),
  validate(z.object({ resumeAi: z.boolean().default(true) }).optional()),
  asyncHandler(async (req, res) => {
    const resumeAi = req.body?.resumeAi ?? true;
    const updated = await prisma.whatsappConversation.update({
      where: { id: req.params.id },
      data: {
        status: resumeAi ? 'AI_HANDLING' : 'CLOSED',
        closedAt: resumeAi ? null : new Date(),
        unreadCount: 0
      }
    });
    return sendSuccess(
      res,
      updated,
      resumeAi ? 'Staff session closed and AI assistant resumed' : 'Conversation closed'
    );
  })
);

// Campaigns
router.get(
  '/campaigns',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (_req, res) => {
    const campaigns = await prisma.whatsappCampaign.findMany({
      include: { createdBy: { select: { id: true, email: true } } },
      orderBy: { createdAt: 'desc' }
    });
    return sendSuccess(res, campaigns);
  })
);

router.post(
  '/campaigns',
  authorize('ADMIN'),
  validate(
    z.object({
      name: z.string().trim().min(2).max(120),
      segment: z.enum(['ALL_OPTED_IN', 'GOLD_PLATINUM', 'BIRTHDAY_MONTH', 'INACTIVE_30_DAYS']),
      templateName: z.string().trim().min(2).max(100),
      messagePreview: z.string().trim().min(5).max(1000),
      sendNow: z.boolean().default(true),
      scheduledAt: z.string().optional().nullable()
    })
  ),
  asyncHandler(async (req, res) => {
    const audience = await whatsappService.resolveCampaignRecipients(req.body.segment);

    const campaign = await prisma.whatsappCampaign.create({
      data: {
        name: req.body.name,
        segment: req.body.segment,
        templateName: req.body.templateName,
        messagePreview: req.body.messagePreview,
        status: req.body.sendNow ? 'SENDING' : req.body.scheduledAt ? 'SCHEDULED' : 'DRAFT',
        totalTargeted: audience.totalTargeted,
        consentVerifiedCount: audience.consentVerifiedCount,
        suppressedCount: audience.suppressedCount,
        scheduledAt: req.body.scheduledAt ? new Date(req.body.scheduledAt) : null,
        createdById: req.user.id
      }
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorRole: req.user.role,
      action: 'WHATSAPP_CAMPAIGN_CREATED',
      entityType: 'WhatsappCampaign',
      entityId: campaign.id,
      summary: `Created WhatsApp campaign "${campaign.name}" (${audience.consentVerifiedCount} opted-in, ${audience.suppressedCount} suppressed)`,
      ipAddress: req.ip
    });

    if (req.body.sendNow) {
      await whatsappService.triggerCampaignSend(campaign.id);
    }

    const refreshed = await prisma.whatsappCampaign.findUnique({ where: { id: campaign.id } });
    return sendCreated(res, refreshed, 'Campaign created with marketing consent validation');
  })
);

module.exports = router;
