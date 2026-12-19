const prisma = require('../../config/prisma');
const { emitStaffEvent } = require('../../sockets');
const { getOrCreateStoreSettings } = require('../settings/settings.routes');

async function search_products({ query, category, size, colour } = {}) {
  const where = {
    isActive: true,
    archivedAt: null
  };

  if (query) {
    const q = String(query).trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { tags: { has: q.toLowerCase() } },
      { category: { name: { contains: q, mode: 'insensitive' } } },
      { brand: { name: { contains: q, mode: 'insensitive' } } }
    ];
  }

  if (category) {
    where.category = {
      name: { contains: String(category).trim(), mode: 'insensitive' }
    };
  }

  const variantWhere = { isActive: true };
  if (size) variantWhere.size = { equals: String(size).trim(), mode: 'insensitive' };
  if (colour) variantWhere.color = { contains: String(colour).trim(), mode: 'insensitive' };

  if (size || colour) {
    where.variants = { some: variantWhere };
  }

  const products = await prisma.product.findMany({
    where,
    include: {
      category: { select: { name: true } },
      brand: { select: { name: true } },
      variants: {
        where: { isActive: true },
        include: { inventory: true }
      }
    },
    take: 5,
    orderBy: [{ isNewArrival: 'desc' }, { isFeatured: 'desc' }]
  });

  return products.map((p) => ({
    productId: p.id,
    name: p.name,
    brand: p.brand.name,
    category: p.category.name,
    gender: p.gender,
    basePrice: Number(p.basePrice),
    isNewArrival: p.isNewArrival,
    variants: p.variants.map((v) => ({
      variantId: v.id,
      sku: v.sku,
      size: v.size,
      color: v.color,
      price: Number(v.price),
      stockQty: v.inventory ? v.inventory.quantity : 0
    }))
  }));
}

async function get_product_details({ product_id }) {
  if (!product_id) return { error: 'product_id is required' };
  const product = await prisma.product.findUnique({
    where: { id: String(product_id) },
    include: {
      category: { select: { name: true } },
      brand: { select: { name: true } },
      variants: {
        where: { isActive: true },
        include: { inventory: true }
      }
    }
  });

  if (!product || !product.isActive) return { error: 'Product not found' };

  return {
    productId: product.id,
    name: product.name,
    brand: product.brand.name,
    category: product.category.name,
    description: product.description,
    gender: product.gender,
    basePrice: Number(product.basePrice),
    tags: product.tags,
    variants: product.variants.map((v) => ({
      variantId: v.id,
      sku: v.sku,
      size: v.size,
      color: v.color,
      price: Number(v.price),
      inStock: (v.inventory?.quantity || 0) > 0,
      stockQty: v.inventory?.quantity || 0
    }))
  };
}

async function check_stock({ variant_id }) {
  if (!variant_id) return { error: 'variant_id is required' };
  const variant = await prisma.productVariant.findUnique({
    where: { id: String(variant_id) },
    include: {
      inventory: true,
      product: { select: { name: true, isActive: true } }
    }
  });

  if (!variant || !variant.isActive || !variant.product.isActive) {
    return { error: 'Variant not found' };
  }

  const qty = variant.inventory?.quantity || 0;
  return {
    variantId: variant.id,
    productName: variant.product.name,
    sku: variant.sku,
    size: variant.size,
    color: variant.color,
    price: Number(variant.price),
    inStock: qty > 0,
    availableQty: qty
  };
}

async function get_store_information() {
  const settings = await getOrCreateStoreSettings();
  const now = new Date();
  const activeOffers = await prisma.offer.findMany({
    where: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } },
    select: { title: true, code: true, description: true, discountType: true, discountValue: true }
  });
  const tiers = await prisma.membershipTier.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
    select: { code: true, name: true, minAnnualSpend: true, pointsPer100: true, discountPercent: true, benefits: true }
  });

  return {
    storeName: settings.storeName,
    tagline: settings.tagline,
    phone: settings.phone,
    email: settings.email,
    address: `${settings.addressLine1}${settings.addressLine2 ? ', ' + settings.addressLine2 : ''}, ${settings.city}, ${settings.state} - ${settings.postalCode}`,
    openingHours: settings.openingHours,
    inStoreOnlyPolicy: 'All purchases and payments happen physically at the StyleHub store counter. Visit us to try outfits in our trial rooms.',
    activeOffers: activeOffers.map((o) => ({
      ...o,
      discountValue: Number(o.discountValue)
    })),
    membershipTiers: tiers.map((t) => ({
      ...t,
      minAnnualSpend: Number(t.minAnnualSpend),
      discountPercent: Number(t.discountPercent)
    }))
  };
}

async function get_membership_information({ verified_customer_id }, context) {
  if (!verified_customer_id || context?.verifiedCustomerId !== verified_customer_id) {
    return {
      verificationRequired: true,
      message: 'Customer verification is required before sharing membership details. Please share your StyleHub Membership Number (e.g. SHM...) to verify.'
    };
  }

  const membership = await prisma.membership.findUnique({
    where: { customerId: verified_customer_id },
    include: {
      tier: true,
      customer: { select: { fullName: true } }
    }
  });

  if (!membership) {
    return { enrolled: false, message: 'No active StyleHub membership found yet. Register for free at the store counter or portal.' };
  }

  return {
    customerName: membership.customer.fullName,
    membershipNumber: membership.membershipNumber,
    tier: membership.tier.code,
    tierName: membership.tier.name,
    discountPercent: Number(membership.tier.discountPercent),
    pointsPer100: membership.tier.pointsPer100,
    annualEligibleSpend: Number(membership.annualEligibleSpend),
    benefits: membership.tier.benefits
  };
}

async function get_loyalty_balance({ verified_customer_id }, context) {
  if (!verified_customer_id || context?.verifiedCustomerId !== verified_customer_id) {
    return {
      verificationRequired: true,
      message: 'Customer verification is required before viewing loyalty points balance. Please provide your Membership Number (e.g. SHM...) to verify.'
    };
  }

  const membership = await prisma.membership.findUnique({
    where: { customerId: verified_customer_id },
    include: {
      tier: true,
      customer: { select: { fullName: true } },
      redemptions: {
        where: { status: 'APPROVED' },
        include: { reward: { select: { title: true } } }
      }
    }
  });

  if (!membership) {
    return { enrolled: false, pointsBalance: 0 };
  }

  return {
    customerName: membership.customer.fullName,
    membershipNumber: membership.membershipNumber,
    tier: membership.tier.code,
    pointsBalance: membership.pointsBalance,
    activeVouchers: membership.redemptions.map((r) => ({
      voucherCode: r.voucherCode,
      rewardTitle: r.reward.title
    }))
  };
}

async function request_human_support({ conversation_id, reason = 'Customer requested human assistance' }) {
  if (!conversation_id) return { error: 'conversation_id is required' };

  const updated = await prisma.whatsappConversation.update({
    where: { id: String(conversation_id) },
    data: {
      status: 'HUMAN_HANDLING',
      handoverReason: reason,
      unreadCount: { increment: 1 }
    },
    include: {
      customer: { select: { id: true, fullName: true, phone: true } }
    }
  });

  emitStaffEvent('whatsapp:handover', {
    conversationId: updated.id,
    phone: updated.phone,
    customerName: updated.customerName || updated.customer?.fullName,
    reason
  });

  return {
    handedOver: true,
    conversationId: updated.id,
    status: updated.status,
    message: 'Conversation transferred to StyleHub store staff.'
  };
}

const TOOL_REGISTRY = {
  search_products,
  get_product_details,
  check_stock,
  get_store_information,
  get_membership_information,
  get_loyalty_balance,
  request_human_support
};

const GEMINI_FUNCTION_DECLARATIONS = [
  {
    name: 'search_products',
    description: 'Search StyleHub physical store clothing catalog by keyword, category, size, or colour.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Keyword like shirt, black jeans, kurta, dress' },
        category: { type: 'STRING', description: 'Category name such as Men, Women, Kids, Ethnic, Western, Accessories' },
        size: { type: 'STRING', description: 'Size such as S, M, L, XL, 32, Free' },
        colour: { type: 'STRING', description: 'Colour such as Black, White, Navy, Gold' }
      }
    }
  },
  {
    name: 'get_product_details',
    description: 'Get full product details and variant availability for a specific product_id.',
    parameters: {
      type: 'OBJECT',
      properties: {
        product_id: { type: 'STRING', description: 'UUID of the product' }
      },
      required: ['product_id']
    }
  },
  {
    name: 'check_stock',
    description: 'Check live physical store inventory quantity for a specific variant_id.',
    parameters: {
      type: 'OBJECT',
      properties: {
        variant_id: { type: 'STRING', description: 'UUID of the product variant' }
      },
      required: ['variant_id']
    }
  },
  {
    name: 'get_store_information',
    description: 'Get StyleHub store address, opening hours, contact phone, active offers, and membership tiers.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'get_membership_information',
    description: 'Get verified customer membership tier, discount %, and benefits.',
    parameters: {
      type: 'OBJECT',
      properties: {
        verified_customer_id: { type: 'STRING', description: 'Verified customer UUID' }
      },
      required: ['verified_customer_id']
    }
  },
  {
    name: 'get_loyalty_balance',
    description: 'Get verified customer loyalty points balance and active vouchers.',
    parameters: {
      type: 'OBJECT',
      properties: {
        verified_customer_id: { type: 'STRING', description: 'Verified customer UUID' }
      },
      required: ['verified_customer_id']
    }
  },
  {
    name: 'request_human_support',
    description: 'Hand over the conversation to a human store staff member and pause AI replies.',
    parameters: {
      type: 'OBJECT',
      properties: {
        conversation_id: { type: 'STRING', description: 'Conversation UUID' },
        reason: { type: 'STRING', description: 'Reason for requesting staff' }
      },
      required: ['conversation_id']
    }
  }
];

module.exports = {
  TOOL_REGISTRY,
  GEMINI_FUNCTION_DECLARATIONS,
  search_products,
  get_product_details,
  check_stock,
  get_store_information,
  get_membership_information,
  get_loyalty_balance,
  request_human_support
};
