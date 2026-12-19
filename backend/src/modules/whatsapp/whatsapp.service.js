const prisma = require('../../config/prisma');
const { normalizePhone } = require('../auth/auth.service');
const { getOrCreateStoreSettings } = require('../settings/settings.routes');
const { generateAiReply } = require('../ai/ai.service');
const whatsappClient = require('./whatsapp.client');
const { emitStaffEvent } = require('../../sockets');
const { registerQueueProcessor, enqueueJob } = require('../../services/queue.service');
const { recordAuditLog } = require('../../utils/audit');
const { BadRequestError, ForbiddenError, NotFoundError } = require('../../utils/errors');

const STOP_KEYWORDS = new Set(['STOP', 'UNSUBSCRIBE', 'OPTOUT', 'OPT-OUT', 'CANCEL']);

async function getOrCreateConversation({ phone, customerName = null }) {
  const normalizedPhone = normalizePhone(phone);
  const customer = await prisma.customer.findUnique({ where: { phone: normalizedPhone } });

  let conversation = await prisma.whatsappConversation.findFirst({
    where: {
      phone: normalizedPhone,
      status: { in: ['AI_HANDLING', 'HUMAN_HANDLING'] }
    },
    orderBy: { lastMessageAt: 'desc' }
  });

  if (!conversation) {
    conversation = await prisma.whatsappConversation.create({
      data: {
        phone: normalizedPhone,
        customerId: customer?.id || null,
        customerName: customer?.fullName || customerName || normalizedPhone,
        status: 'AI_HANDLING'
      }
    });
  }

  return { conversation, customer, normalizedPhone };
}

async function processIncomingMessage({ waMessageId, fromPhone, senderName, textBody }) {
  // Idempotent duplicate webhook check
  if (waMessageId) {
    const duplicate = await prisma.whatsappMessage.findUnique({ where: { waMessageId } });
    if (duplicate) {
      return { duplicate: true, message: duplicate };
    }
  }

  const { conversation, customer, normalizedPhone } = await getOrCreateConversation({
    phone: fromPhone,
    customerName: senderName
  });

  // Ensure consent record exists
  await prisma.whatsappConsent.upsert({
    where: { phone: normalizedPhone },
    update: {},
    create: {
      phone: normalizedPhone,
      customerId: customer?.id || null,
      serviceOptIn: true,
      marketingOptIn: false,
      consentSource: 'WHATSAPP_INBOUND',
      serviceConsentAt: new Date()
    }
  });

  const inboundMsg = await prisma.whatsappMessage.create({
    data: {
      conversationId: conversation.id,
      waMessageId: waMessageId || null,
      direction: 'INBOUND',
      senderType: 'CUSTOMER',
      messageType: 'TEXT',
      content: textBody,
      deliveryStatus: 'RECEIVED',
      sentAt: new Date()
    }
  });

  await prisma.whatsappConversation.update({
    where: { id: conversation.id },
    data: {
      lastMessageText: textBody,
      lastMessageAt: new Date(),
      unreadCount: { increment: 1 }
    }
  });

  emitStaffEvent('whatsapp:new-message', {
    conversationId: conversation.id,
    message: inboundMsg
  });

  // STOP keyword handling for instant marketing opt-out
  const trimmedUpper = String(textBody || '').trim().toUpperCase();
  if (STOP_KEYWORDS.has(trimmedUpper)) {
    const now = new Date();
    await prisma.whatsappConsent.update({
      where: { phone: normalizedPhone },
      data: {
        marketingOptIn: false,
        optedOutAt: now,
        stopKeywordReceived: true
      }
    });

    await recordAuditLog({
      action: 'WHATSAPP_MARKETING_OPT_OUT',
      entityType: 'WhatsappConsent',
      entityId: normalizedPhone,
      summary: `Customer ${normalizedPhone} opted out of marketing via STOP keyword`
    });

    const optOutReply =
      'You have been unsubscribed from StyleHub promotional WhatsApp messages. You will still receive essential store service replies if you message us.';
    await sendOutboundMessage({
      conversationId: conversation.id,
      senderType: 'SYSTEM',
      content: optOutReply
    });

    return { duplicate: false, optedOut: true, inboundMsg };
  }

  // If conversation is handled by human staff or chatbot is disabled, pause AI
  const settings = await getOrCreateStoreSettings();
  if (conversation.status !== 'AI_HANDLING' || !settings.whatsappChatbotEnabled) {
    return { duplicate: false, aiPaused: true, inboundMsg };
  }

  // Generate AI reply grounded in live DB tools
  const aiResult = await generateAiReply({
    conversation,
    messageText: textBody
  });

  const outbound = await sendOutboundMessage({
    conversationId: conversation.id,
    senderType: 'AI',
    content: aiResult.reply,
    metadata: { wasMock: aiResult.wasMock }
  });

  return {
    duplicate: false,
    inboundMsg,
    outbound,
    handedOver: aiResult.handedOver,
    wasMock: aiResult.wasMock
  };
}

async function processDeliveryStatus({ waMessageId, status, errorTitle = null }) {
  if (!waMessageId) return null;
  const existing = await prisma.whatsappMessage.findUnique({ where: { waMessageId } });
  if (!existing) return null;

  const statusMap = {
    sent: 'SENT',
    delivered: 'DELIVERED',
    read: 'READ',
    failed: 'FAILED'
  };
  const mappedStatus = statusMap[String(status).toLowerCase()];
  if (!mappedStatus) return existing;

  const now = new Date();
  return prisma.whatsappMessage.update({
    where: { id: existing.id },
    data: {
      deliveryStatus: mappedStatus,
      ...(mappedStatus === 'DELIVERED' ? { deliveredAt: now } : {}),
      ...(mappedStatus === 'READ' ? { readAt: now } : {}),
      ...(mappedStatus === 'FAILED' ? { failureReason: errorTitle || 'Delivery failed' } : {})
    }
  });
}

async function sendOutboundMessage({
  conversationId,
  senderType = 'STAFF',
  content,
  templateName = null,
  metadata = null
}) {
  const conversation = await prisma.whatsappConversation.findUnique({
    where: { id: conversationId }
  });
  if (!conversation) throw new NotFoundError('Conversation not found');

  const sendRes = templateName
    ? await whatsappClient.sendTemplateMessage({
        toPhone: conversation.phone,
        templateName
      })
    : await whatsappClient.sendTextMessage({
        toPhone: conversation.phone,
        body: content
      });

  const msg = await prisma.whatsappMessage.create({
    data: {
      conversationId: conversation.id,
      waMessageId: sendRes.waMessageId,
      direction: 'OUTBOUND',
      senderType,
      messageType: templateName ? 'TEMPLATE' : 'TEXT',
      content,
      templateName,
      deliveryStatus: sendRes.deliveryStatus,
      failureReason: sendRes.failureReason || null,
      metadataJson: {
        provider: sendRes.provider,
        mockMode: sendRes.mockMode,
        ...(metadata || {})
      },
      deliveredAt: sendRes.deliveryStatus === 'DELIVERED' ? new Date() : null
    }
  });

  await prisma.whatsappConversation.update({
    where: { id: conversation.id },
    data: {
      lastMessageText: content,
      lastMessageAt: new Date(),
      ...(senderType === 'STAFF' ? { unreadCount: 0 } : {})
    }
  });

  emitStaffEvent('whatsapp:new-message', {
    conversationId: conversation.id,
    message: msg
  });

  return msg;
}

async function resolveCampaignRecipients(segment) {
  const allCustomers = await prisma.customer.findMany({
    include: {
      whatsappConsent: true,
      membership: { include: { tier: true } },
      sales: { orderBy: { soldAt: 'desc' }, take: 1 }
    }
  });

  const now = new Date();
  const currentMonth = now.getMonth();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const segmentMatches = allCustomers.filter((c) => {
    if (segment === 'GOLD_PLATINUM') {
      return c.membership && ['GOLD', 'PLATINUM'].includes(c.membership.tier.code);
    }
    if (segment === 'BIRTHDAY_MONTH') {
      return c.dateOfBirth && new Date(c.dateOfBirth).getMonth() === currentMonth;
    }
    if (segment === 'INACTIVE_30_DAYS') {
      const lastSale = c.sales[0];
      return !lastSale || lastSale.soldAt < thirtyDaysAgo;
    }
    return true; // ALL_OPTED_IN
  });

  const eligible = segmentMatches.filter(
    (c) =>
      c.whatsappConsent &&
      c.whatsappConsent.marketingOptIn === true &&
      c.whatsappConsent.stopKeywordReceived === false
  );

  return {
    totalTargeted: segmentMatches.length,
    consentVerifiedCount: eligible.length,
    suppressedCount: segmentMatches.length - eligible.length,
    recipients: eligible
  };
}

async function executeCampaignJob({ campaignId }) {
  const campaign = await prisma.whatsappCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return;

  await prisma.whatsappCampaign.update({
    where: { id: campaign.id },
    data: { status: 'SENDING', startedAt: new Date() }
  });

  const { totalTargeted, consentVerifiedCount, suppressedCount, recipients } =
    await resolveCampaignRecipients(campaign.segment);

  let sentCount = 0;
  let deliveredCount = 0;
  let failedCount = 0;

  for (const recipient of recipients) {
    const res = await whatsappClient.sendTemplateMessage({
      toPhone: recipient.phone,
      templateName: campaign.templateName
    });
    if (res.deliveryStatus === 'FAILED') {
      failedCount += 1;
    } else {
      sentCount += 1;
      if (res.deliveryStatus === 'DELIVERED') deliveredCount += 1;
    }
  }

  await prisma.whatsappCampaign.update({
    where: { id: campaign.id },
    data: {
      status: 'COMPLETED',
      totalTargeted,
      consentVerifiedCount,
      suppressedCount,
      sentCount,
      deliveredCount,
      failedCount,
      completedAt: new Date()
    }
  });
}

function registerWhatsappQueues() {
  registerQueueProcessor('whatsapp-incoming', async (data) => {
    await processIncomingMessage(data);
  });

  registerQueueProcessor('whatsapp-campaigns', async (data) => {
    await executeCampaignJob(data);
  });
}

async function enqueueWebhookPayload(body) {
  const entries = Array.isArray(body?.entry) ? body.entry : [];
  const results = [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const val = change?.value || {};
      const contacts = val.contacts || [];
      const contactNameMap = new Map(
        contacts.map((c) => [c.wa_id, c.profile?.name || c.wa_id])
      );

      if (Array.isArray(val.messages)) {
        for (const msg of val.messages) {
          const textBody =
            msg.text?.body ||
            msg.button?.text ||
            msg.interactive?.button_reply?.title ||
            '[Non-text message]';
          const payload = {
            waMessageId: msg.id,
            fromPhone: msg.from,
            senderName: contactNameMap.get(msg.from) || msg.from,
            textBody
          };
          const out = await processIncomingMessage(payload);
          results.push(out);
        }
      }

      if (Array.isArray(val.statuses)) {
        for (const st of val.statuses) {
          const out = await processDeliveryStatus({
            waMessageId: st.id,
            status: st.status,
            errorTitle: st.errors?.[0]?.title
          });
          results.push(out);
        }
      }
    }
  }

  return results;
}

async function triggerCampaignSend(campaignId) {
  return enqueueJob('whatsapp-campaigns', 'send-campaign', { campaignId });
}

async function updateConsent({ customerId = null, phone, serviceOptIn, marketingOptIn, consentSource = 'PORTAL' }) {
  const normalizedPhone = normalizePhone(phone);
  const now = new Date();
  return prisma.whatsappConsent.upsert({
    where: { phone: normalizedPhone },
    update: {
      ...(customerId ? { customerId } : {}),
      ...(serviceOptIn !== undefined
        ? { serviceOptIn, serviceConsentAt: serviceOptIn ? now : undefined }
        : {}),
      ...(marketingOptIn !== undefined
        ? {
            marketingOptIn,
            marketingConsentAt: marketingOptIn ? now : undefined,
            optedOutAt: marketingOptIn ? null : now,
            ...(marketingOptIn ? { stopKeywordReceived: false } : {})
          }
        : {}),
      consentSource
    },
    create: {
      customerId,
      phone: normalizedPhone,
      serviceOptIn: serviceOptIn ?? true,
      marketingOptIn: marketingOptIn ?? false,
      consentSource,
      serviceConsentAt: serviceOptIn !== false ? now : null,
      marketingConsentAt: marketingOptIn ? now : null
    }
  });
}

module.exports = {
  processIncomingMessage,
  processDeliveryStatus,
  sendOutboundMessage,
  resolveCampaignRecipients,
  triggerCampaignSend,
  enqueueWebhookPayload,
  updateConsent,
  registerWhatsappQueues,
  STOP_KEYWORDS
};
