const { GoogleGenerativeAI } = require('@google/generative-ai');
const prisma = require('../../config/prisma');
const env = require('../../config/env');
const { getOrCreateStoreSettings } = require('../settings/settings.routes');
const { TOOL_REGISTRY, GEMINI_FUNCTION_DECLARATIONS } = require('./ai.tools');

function detectHandoverIntent(text, keywords = []) {
  const lower = String(text || '').toLowerCase();
  return keywords.some((kw) => lower.includes(String(kw).toLowerCase()));
}

async function tryVerifyCustomerFromMessage(conversation, messageText) {
  if (conversation.verifiedCustomerId) return conversation.verifiedCustomerId;

  const membershipMatch = String(messageText || '').match(/\b(SHM\d{4,12})\b/i);
  if (membershipMatch) {
    const membership = await prisma.membership.findFirst({
      where: { membershipNumber: { equals: membershipMatch[1], mode: 'insensitive' } },
      include: { customer: true }
    });
    if (membership) {
      await prisma.whatsappConversation.update({
        where: { id: conversation.id },
        data: {
          verifiedCustomerId: membership.customerId,
          customerId: conversation.customerId || membership.customerId,
          customerName: conversation.customerName || membership.customer.fullName
        }
      });
      return membership.customerId;
    }
  }

  return null;
}

async function executeToolSafe(toolName, args, context, allowedTools) {
  if (!allowedTools.includes(toolName)) {
    return { error: `Tool "${toolName}" is disabled in AI configuration` };
  }
  const fn = TOOL_REGISTRY[toolName];
  if (!fn) {
    return { error: `Unknown tool "${toolName}"` };
  }
  return fn(args || {}, context);
}

/**
 * Deterministic, database-grounded development fallback responder
 * used ONLY when GEMINI_API_KEY is not configured. Never invents product or loyalty data.
 */
async function runMockDbGroundedAssistant({ conversation, messageText, settings, verifiedCustomerId }) {
  const lower = String(messageText || '').toLowerCase();
  const allowedTools = settings.aiAllowedTools || [];
  const context = {
    conversationId: conversation.id,
    verifiedCustomerId
  };

  const logTool = async (toolName, toolArgs, toolResult) => {
    await prisma.aiChatHistory.create({
      data: {
        conversationId: conversation.id,
        role: 'TOOL',
        content: `Executed ${toolName}`,
        toolName,
        toolArgsJson: toolArgs,
        toolResultJson: toolResult,
        modelUsed: 'mock-db-grounded-assistant',
        wasMock: true
      }
    });
  };

  // 1. Handover keyword check
  if (detectHandoverIntent(lower, settings.aiHandoverKeywords)) {
    const res = await executeToolSafe(
      'request_human_support',
      { conversation_id: conversation.id, reason: 'Customer asked for human staff support' },
      context,
      allowedTools
    );
    await logTool('request_human_support', { conversation_id: conversation.id }, res);
    return {
      reply:
        'Of course! I have connected you with our StyleHub store team. A fashion advisor will reply shortly to assist you.',
      handedOver: true,
      wasMock: true
    };
  }

  // 2. Loyalty points / membership inquiry
  if (
    lower.includes('loyalty') ||
    lower.includes('point') ||
    lower.includes('membership') ||
    lower.includes('tier')
  ) {
    if (lower.includes('balance') || lower.includes('my point') || lower.includes('how many')) {
      if (!verifiedCustomerId) {
        return {
          reply:
            'To protect your account privacy, please reply with your StyleHub Membership Number (e.g. SHM26XXXXXX) so I can verify your identity and check your loyalty balance.',
          handedOver: false,
          wasMock: true
        };
      }
      const bal = await executeToolSafe(
        'get_loyalty_balance',
        { verified_customer_id: verifiedCustomerId },
        context,
        allowedTools
      );
      await logTool('get_loyalty_balance', { verified_customer_id: verifiedCustomerId }, bal);
      const mem = await executeToolSafe(
        'get_membership_information',
        { verified_customer_id: verifiedCustomerId },
        context,
        allowedTools
      );
      await logTool('get_membership_information', { verified_customer_id: verifiedCustomerId }, mem);

      return {
        reply: `Hi ${bal.customerName}! You are a ${bal.tier} member (${bal.membershipNumber}) with ${bal.pointsBalance} loyalty points and ${mem.discountPercent || 0}% tier discount on eligible in-store bills. Visit StyleHub to redeem them at the counter!`,
        handedOver: false,
        wasMock: true
      };
    }

    const info = await executeToolSafe('get_store_information', {}, context, allowedTools);
    await logTool('get_store_information', {}, info);
    const tierSummary = (info.membershipTiers || [])
      .map((t) => `${t.code}: ${t.pointsPer100} pts/₹100, ${t.discountPercent}% off`)
      .join(' | ');
    return {
      reply: `StyleHub Membership Tiers: ${tierSummary}. All rewards are redeemed in-store at our billing counter!`,
      handedOver: false,
      wasMock: true
    };
  }

  // 3. Store hours, address, or offers
  if (
    lower.includes('where') ||
    lower.includes('address') ||
    lower.includes('location') ||
    lower.includes('open') ||
    lower.includes('hour') ||
    lower.includes('offer') ||
    lower.includes('discount')
  ) {
    const info = await executeToolSafe('get_store_information', {}, context, allowedTools);
    await logTool('get_store_information', {}, info);
    if (lower.includes('offer') || lower.includes('discount')) {
      const offerLines =
        info.activeOffers && info.activeOffers.length > 0
          ? info.activeOffers
              .map(
                (o) =>
                  `• ${o.title}${o.code ? ` (Code: ${o.code})` : ''} — ${
                    o.discountType === 'PERCENTAGE' ? `${o.discountValue}% off` : `₹${o.discountValue} off`
                  }`
              )
              .join('\n')
          : 'No promotional coupon offers active right now, though Gold & Platinum members always get tier discounts in-store!';
      return {
        reply: `Current StyleHub in-store offers:\n${offerLines}\n\nVisit us at ${info.address} to try & shop in person.`,
        handedOver: false,
        wasMock: true
      };
    }
    return {
      reply: `📍 ${info.storeName}\n${info.address}\n🕒 ${info.openingHours}\n📞 ${info.phone}\n\nAll purchases happen physically at the store — drop by to try our latest collection!`,
      handedOver: false,
      wasMock: true
    };
  }

  // 4. Product / Size / Colour / Stock search
  const sizeMatch = messageText.match(/\bsize\s+(XS|S|M|L|XL|XXL|28|30|32|34|36|FREE)\b/i) ||
    messageText.match(/\b(XS|XL|XXL|30|32|34|36)\b/i);
  const colorKeywords = ['black', 'white', 'navy', 'blue', 'gold', 'beige', 'ivory', 'emerald', 'red', 'maroon', 'olive', 'pink'];
  const matchedColor = colorKeywords.find((c) => lower.includes(c));

  const categoryMap = {
    ethnic: 'Ethnic',
    kurta: 'Ethnic',
    saree: 'Ethnic',
    western: 'Western',
    dress: 'Women',
    shirt: 'Men',
    jeans: 'Men',
    kid: 'Kids',
    accessories: 'Accessories'
  };
  let matchedCategory;
  for (const [kw, cat] of Object.entries(categoryMap)) {
    if (lower.includes(kw)) {
      matchedCategory = cat;
      break;
    }
  }

  // Clean search keyword
  const stopWords = new Set(['show', 'me', 'new', 'do', 'you', 'have', 'is', 'size', 'available', 'what', 'the', 'price', 'of', 'this', 'for', 'in', 'any', 'please', 'find', 'looking']);
  const tokens = lower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !stopWords.has(t));
  const queryToken = tokens.find((t) => t !== matchedColor) || (lower.includes('new') ? '' : tokens[0]);

  const products = await executeToolSafe(
    'search_products',
    {
      query: queryToken || undefined,
      category: !queryToken ? matchedCategory : undefined,
      size: sizeMatch ? sizeMatch[1].toUpperCase() : undefined,
      colour: matchedColor
    },
    context,
    allowedTools
  );
  await logTool(
    'search_products',
    { query: queryToken, category: matchedCategory, size: sizeMatch?.[1], colour: matchedColor },
    products
  );

  if (Array.isArray(products) && products.length > 0) {
    const lines = products.slice(0, 4).map((p) => {
      const inStockVariants = p.variants.filter((v) => v.stockQty > 0);
      const sizes = Array.from(new Set(inStockVariants.map((v) => v.size))).join(', ') || 'Out of stock';
      const colors = Array.from(new Set(inStockVariants.map((v) => v.color))).join(', ') || 'N/A';
      return `• ${p.name} (${p.brand}) — ₹${p.basePrice} | Sizes in stock: ${sizes} | Colours: ${colors}`;
    });
    return {
      reply: `Here is what we currently have at StyleHub:\n${lines.join('\n')}\n\nVisit our physical store to try these in our trial rooms and purchase at the counter!`,
      handedOver: false,
      wasMock: true
    };
  }

  return {
    reply:
      "I couldn't find an exact match in our live store inventory for that query. Would you like me to check another colour/size, share our current offers, or connect you with our store staff?",
    handedOver: false,
    wasMock: true
  };
}

async function generateAiReply({ conversation, messageText }) {
  const startMs = Date.now();
  const settings = await getOrCreateStoreSettings();

  const verifiedCustomerId = await tryVerifyCustomerFromMessage(conversation, messageText);

  await prisma.aiChatHistory.create({
    data: {
      conversationId: conversation.id,
      role: 'USER',
      content: messageText,
      modelUsed: env.gemini.isConfigured ? settings.aiModel : 'mock-db-grounded-assistant',
      wasMock: !env.gemini.isConfigured
    }
  });

  // Check explicit handover keyword before calling LLM
  if (detectHandoverIntent(messageText, settings.aiHandoverKeywords)) {
    const handoverRes = await executeToolSafe(
      'request_human_support',
      { conversation_id: conversation.id, reason: 'Handover keyword matched' },
      { conversationId: conversation.id, verifiedCustomerId },
      settings.aiAllowedTools || []
    );
    await prisma.aiChatHistory.create({
      data: {
        conversationId: conversation.id,
        role: 'TOOL',
        content: 'Triggered human handover',
        toolName: 'request_human_support',
        toolArgsJson: { conversation_id: conversation.id },
        toolResultJson: handoverRes,
        wasMock: !env.gemini.isConfigured
      }
    });
    const reply =
      'I am transferring this conversation to our StyleHub store staff right away. Someone from our team will assist you shortly.';
    await prisma.aiChatHistory.create({
      data: {
        conversationId: conversation.id,
        role: 'MODEL',
        content: reply,
        latencyMs: Date.now() - startMs,
        modelUsed: env.gemini.isConfigured ? settings.aiModel : 'mock-db-grounded-assistant',
        wasMock: !env.gemini.isConfigured
      }
    });
    return { reply, handedOver: true, wasMock: !env.gemini.isConfigured };
  }

  // Live Google Gemini API mode with tool calling
  if (env.gemini.isConfigured) {
    try {
      const genAI = new GoogleGenerativeAI(env.gemini.apiKey);
      const allowedDeclarations = GEMINI_FUNCTION_DECLARATIONS.filter((d) =>
        (settings.aiAllowedTools || []).includes(d.name)
      );

      const model = genAI.getGenerativeModel({
        model: settings.aiModel || env.gemini.model,
        systemInstruction: `${settings.aiSystemPrompt}\n\nContext: conversation_id="${conversation.id}", verified_customer_id="${verifiedCustomerId || ''}". Never pass another customer's ID.`,
        tools: allowedDeclarations.length > 0 ? [{ functionDeclarations: allowedDeclarations }] : undefined
      });

      const recentHistory = await prisma.aiChatHistory.findMany({
        where: { conversationId: conversation.id, role: { in: ['USER', 'MODEL'] } },
        orderBy: { createdAt: 'desc' },
        take: 8
      });

      const chatHistory = recentHistory
        .reverse()
        .slice(0, -1)
        .map((h) => ({
          role: h.role === 'USER' ? 'user' : 'model',
          parts: [{ text: h.content }]
        }));

      const chat = model.startChat({ history: chatHistory });
      let response = await chat.sendMessage(messageText);
      let handedOver = false;

      // Handle up to 4 iterative tool call rounds
      for (let step = 0; step < 4; step += 1) {
        const calls = response.response.functionCalls();
        if (!calls || calls.length === 0) break;

        const functionResponses = [];
        for (const call of calls) {
          const toolResult = await executeToolSafe(
            call.name,
            call.args,
            { conversationId: conversation.id, verifiedCustomerId },
            settings.aiAllowedTools || []
          );
          if (call.name === 'request_human_support' && toolResult.handedOver) {
            handedOver = true;
          }
          await prisma.aiChatHistory.create({
            data: {
              conversationId: conversation.id,
              role: 'TOOL',
              content: `Tool ${call.name}`,
              toolName: call.name,
              toolArgsJson: call.args || {},
              toolResultJson: toolResult,
              modelUsed: settings.aiModel,
              wasMock: false
            }
          });
          functionResponses.push({
            functionResponse: {
              name: call.name,
              response: { result: toolResult }
            }
          });
        }
        response = await chat.sendMessage(functionResponses);
      }

      const replyText =
        response.response.text() ||
        'Thank you for messaging StyleHub! Please visit our physical boutique to try and shop our collection.';

      await prisma.aiChatHistory.create({
        data: {
          conversationId: conversation.id,
          role: 'MODEL',
          content: replyText,
          latencyMs: Date.now() - startMs,
          modelUsed: settings.aiModel,
          wasMock: false
        }
      });

      return { reply: replyText, handedOver, wasMock: false };
    } catch (err) {
      // Fall back cleanly if Gemini key quota or network fails
      const fallback = await runMockDbGroundedAssistant({
        conversation,
        messageText,
        settings,
        verifiedCustomerId
      });
      return {
        ...fallback,
        fallbackReason: err.message
      };
    }
  }

  // Clearly labelled dev mock mode (DB-grounded)
  const mockResult = await runMockDbGroundedAssistant({
    conversation,
    messageText,
    settings,
    verifiedCustomerId
  });

  await prisma.aiChatHistory.create({
    data: {
      conversationId: conversation.id,
      role: 'MODEL',
      content: mockResult.reply,
      latencyMs: Date.now() - startMs,
      modelUsed: 'mock-db-grounded-assistant',
      wasMock: true
    }
  });

  return mockResult;
}

module.exports = {
  generateAiReply,
  detectHandoverIntent
};
