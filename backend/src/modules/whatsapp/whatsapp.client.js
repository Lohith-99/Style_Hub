const env = require('../../config/env');
const { hmacSha256Hex, timingSafeEqualStr, generateSecureToken } = require('../../utils/crypto');
const logger = require('../../utils/logger');

function verifyMetaSignature(rawBody, signatureHeader, appSecret = env.whatsapp.appSecret) {
  if (!appSecret) {
    return { valid: true, skipped: true, reason: 'META_APP_SECRET not configured (dev mode)' };
  }
  if (!signatureHeader || !String(signatureHeader).startsWith('sha256=')) {
    return { valid: false, skipped: false, reason: 'Missing or malformed X-Hub-Signature-256 header' };
  }
  const receivedHex = String(signatureHeader).slice('sha256='.length);
  const expectedHex = hmacSha256Hex(appSecret, rawBody || '');
  const valid = timingSafeEqualStr(receivedHex, expectedHex);
  return {
    valid,
    skipped: false,
    reason: valid ? 'Verified' : 'Signature mismatch'
  };
}

async function sendTextMessage({ toPhone, body }) {
  if (!env.whatsapp.isConfigured) {
    const mockId = `wamid.mock_${generateSecureToken(8)}`;
    logger.info('WhatsApp MOCK_MODE outbound text message', { toPhone, mockId });
    return {
      waMessageId: mockId,
      deliveryStatus: 'SENT',
      mockMode: true,
      provider: 'whatsapp_dev_mock'
    };
  }

  const endpoint = `https://graph.facebook.com/${env.whatsapp.apiVersion}/${env.whatsapp.phoneNumberId}/messages`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.whatsapp.accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toPhone.replace(/^\+/, ''),
      type: 'text',
      text: { preview_url: false, body }
    })
  });

  const data = await resp.json();
  if (!resp.ok) {
    return {
      waMessageId: null,
      deliveryStatus: 'FAILED',
      failureReason: data?.error?.message || `Meta API HTTP ${resp.status}`,
      mockMode: false,
      provider: 'meta_cloud_api'
    };
  }

  return {
    waMessageId: data?.messages?.[0]?.id || `wamid.${generateSecureToken(8)}`,
    deliveryStatus: 'SENT',
    mockMode: false,
    provider: 'meta_cloud_api'
  };
}

async function sendTemplateMessage({ toPhone, templateName, languageCode = 'en_US', components = [] }) {
  if (!env.whatsapp.isConfigured) {
    const mockId = `wamid.mock_tpl_${generateSecureToken(8)}`;
    logger.info('WhatsApp MOCK_MODE outbound template message', { toPhone, templateName, mockId });
    return {
      waMessageId: mockId,
      deliveryStatus: 'DELIVERED',
      mockMode: true,
      provider: 'whatsapp_dev_mock'
    };
  }

  const endpoint = `https://graph.facebook.com/${env.whatsapp.apiVersion}/${env.whatsapp.phoneNumberId}/messages`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.whatsapp.accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toPhone.replace(/^\+/, ''),
      type: 'template',
      template: {
        name: templateName,
        language: { code: languageCode },
        ...(components.length > 0 ? { components } : {})
      }
    })
  });

  const data = await resp.json();
  if (!resp.ok) {
    return {
      waMessageId: null,
      deliveryStatus: 'FAILED',
      failureReason: data?.error?.message || `Meta API HTTP ${resp.status}`,
      mockMode: false,
      provider: 'meta_cloud_api'
    };
  }

  return {
    waMessageId: data?.messages?.[0]?.id || `wamid.${generateSecureToken(8)}`,
    deliveryStatus: 'SENT',
    mockMode: false,
    provider: 'meta_cloud_api'
  };
}

module.exports = {
  verifyMetaSignature,
  sendTextMessage,
  sendTemplateMessage
};
