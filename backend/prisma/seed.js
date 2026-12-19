require('dotenv').config();
const argon2 = require('argon2');
const prisma = require('../src/config/prisma');
const { generateSecureToken, generateMembershipNumber } = require('../src/utils/crypto');
const { DEFAULT_AI_PROMPT } = require('../src/modules/settings/settings.routes');

async function main() {
  console.log('Seeding StyleHub PostgreSQL database...');

  // 1. Store Settings
  let settings = await prisma.storeSetting.findFirst();
  if (!settings) {
    settings = await prisma.storeSetting.create({
      data: {
        storeName: 'StyleHub Flagship Boutique',
        tagline: 'Curated Fashion. Tried In-Store, Tailored to You.',
        phone: '+91 98765 43210',
        email: 'concierge@stylehub.store',
        addressLine1: '42 Linking Road, Bandra West',
        addressLine2: 'Opposite Heritage Courtyard',
        city: 'Mumbai',
        state: 'Maharashtra',
        postalCode: '400050',
        gstin: '27AABCS1429B1Z5',
        openingHours: 'Mon - Sun: 10:30 AM - 9:30 PM',
        storeQrToken: 'STORE-STYLEHUB-FLAGSHIP-2026',
        gstLowRate: 5.0,
        gstHighRate: 12.0,
        gstThresholdAmount: 1000.0,
        pointsExpiryDays: 365,
        allowCombineDiscountAndReward: false,
        pointsRedemptionValueRupees: 1.0,
        whatsappChatbotEnabled: true,
        aiModel: 'gemini-2.5-flash',
        aiSystemPrompt: DEFAULT_AI_PROMPT
      }
    });
  }

  // 2. Membership Tiers
  const tiersData = [
    {
      code: 'SILVER',
      name: 'Silver Member',
      minAnnualSpend: 0,
      pointsPer100: 1,
      discountPercent: 0,
      birthdayBonusPoints: 100,
      benefits: [
        'Free in-store & portal registration',
        '1 reward point per ₹100 eligible spending',
        'Member-only seasonal preview invitations',
        'Express trial room booking access'
      ],
      sortOrder: 1
    },
    {
      code: 'GOLD',
      name: 'Gold Atelier',
      minAnnualSpend: 10000,
      pointsPer100: 2,
      discountPercent: 5,
      birthdayBonusPoints: 250,
      benefits: [
        '2 reward points per ₹100 eligible spending',
        '5% automatic membership discount on every in-store bill',
        '250 bonus birthday points every year',
        'Complimentary basic garment alteration'
      ],
      sortOrder: 2
    },
    {
      code: 'PLATINUM',
      name: 'Platinum Privé',
      minAnnualSpend: 25000,
      pointsPer100: 3,
      discountPercent: 10,
      birthdayBonusPoints: 500,
      benefits: [
        '3 reward points per ₹100 eligible spending',
        '10% automatic membership discount on every in-store bill',
        '500 bonus birthday points & bespoke styling lounge',
        'Priority VIP Trial Suite reservation'
      ],
      sortOrder: 3
    }
  ];

  const tierMap = {};
  for (const t of tiersData) {
    tierMap[t.code] = await prisma.membershipTier.upsert({
      where: { code: t.code },
      update: t,
      create: t
    });
  }

  // 3. Rewards Catalog
  const rewardsData = [
    {
      title: '₹150 In-Store Styling Voucher',
      description: 'Redeemable at the physical billing counter on purchases above ₹1,000.',
      code: 'STYLE150',
      rewardType: 'DISCOUNT_FLAT',
      pointsCost: 150,
      discountValue: 150,
      minTierCode: 'SILVER',
      minSpendRequired: 1000
    },
    {
      title: 'Complimentary Tailoring & Alteration',
      description: 'Bespoke hem or sleeve adjustment by our in-house master tailor.',
      code: 'TAILORFREE',
      rewardType: 'FREE_ALTERATION',
      pointsCost: 100,
      discountValue: 0,
      minTierCode: 'SILVER',
      minSpendRequired: 0
    },
    {
      title: 'Gold ₹400 Privilege Voucher',
      description: 'Exclusive flat ₹400 savings for Gold & Platinum members.',
      code: 'GOLD400',
      rewardType: 'VOUCHER',
      pointsCost: 350,
      discountValue: 400,
      minTierCode: 'GOLD',
      minSpendRequired: 2000
    },
    {
      title: 'Platinum 15% Bespoke Off',
      description: 'Extra 15% off one single couture or ethnic ensemble in-store.',
      code: 'PLAT15',
      rewardType: 'DISCOUNT_PERCENT',
      pointsCost: 500,
      discountValue: 15,
      minTierCode: 'PLATINUM',
      minSpendRequired: 3000
    }
  ];

  for (const r of rewardsData) {
    await prisma.reward.upsert({
      where: { code: r.code },
      update: r,
      create: r
    });
  }

  // 4. Demo Accounts (Dev credentials documented in README)
  const adminHash = await argon2.hash('Admin@123456', { type: argon2.argon2id });
  const staffHash = await argon2.hash('Staff@123456', { type: argon2.argon2id });
  const customerHash = await argon2.hash('Customer@123456', { type: argon2.argon2id });

  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@stylehub.store' },
    update: {},
    create: {
      email: 'admin@stylehub.store',
      phone: '+919800000001',
      passwordHash: adminHash,
      role: 'ADMIN',
      isActive: true
    }
  });

  const adminEmp = await prisma.employee.upsert({
    where: { userId: adminUser.id },
    update: {},
    create: {
      userId: adminUser.id,
      employeeCode: 'EMP-ADMIN-01',
      fullName: 'Vikramaditya Rao',
      phone: '+919800000001',
      designation: 'Store Owner & Director',
      canRespondWhatsapp: true,
      canProcessReturns: true,
      maxDiscountPercent: 50
    }
  });

  const staffUser = await prisma.user.upsert({
    where: { email: 'staff@stylehub.store' },
    update: {},
    create: {
      email: 'staff@stylehub.store',
      phone: '+919800000002',
      passwordHash: staffHash,
      role: 'STAFF',
      isActive: true
    }
  });

  const staffEmp = await prisma.employee.upsert({
    where: { userId: staffUser.id },
    update: {},
    create: {
      userId: staffUser.id,
      employeeCode: 'EMP-STF-01',
      fullName: 'Kabir Malhotra',
      phone: '+919800000002',
      designation: 'Senior Cashier & Stylist',
      canRespondWhatsapp: true,
      canProcessReturns: true,
      maxDiscountPercent: 10
    }
  });

  const advisorUser = await prisma.user.upsert({
    where: { email: 'ananya@stylehub.store' },
    update: {},
    create: {
      email: 'ananya@stylehub.store',
      phone: '+919800000003',
      passwordHash: staffHash,
      role: 'STAFF',
      isActive: true
    }
  });

  await prisma.employee.upsert({
    where: { userId: advisorUser.id },
    update: {},
    create: {
      userId: advisorUser.id,
      employeeCode: 'EMP-STF-02',
      fullName: 'Ananya Deshmukh',
      phone: '+919800000003',
      designation: 'Trial Lounge Advisor',
      canRespondWhatsapp: true,
      canProcessReturns: false,
      maxDiscountPercent: 5
    }
  });

  // 5. Sample Customers
  const custPrimaryUser = await prisma.user.upsert({
    where: { email: 'customer@stylehub.store' },
    update: {},
    create: {
      email: 'customer@stylehub.store',
      phone: '+919811112222',
      passwordHash: customerHash,
      role: 'CUSTOMER',
      isActive: true
    }
  });

  const cust1 = await prisma.customer.upsert({
    where: { phone: '+919811112222' },
    update: {},
    create: {
      userId: custPrimaryUser.id,
      fullName: 'Aarav Mehta',
      phone: '+919811112222',
      email: 'customer@stylehub.store',
      gender: 'MEN',
      dateOfBirth: new Date('1994-12-18'),
      address: '18 Pali Hill, Bandra West',
      city: 'Mumbai',
      segment: 'VIP'
    }
  });

  const cust2User = await prisma.user.upsert({
    where: { email: 'priya@stylehub.store' },
    update: {},
    create: {
      email: 'priya@stylehub.store',
      phone: '+919822223333',
      passwordHash: customerHash,
      role: 'CUSTOMER',
      isActive: true
    }
  });

  const cust2 = await prisma.customer.upsert({
    where: { phone: '+919822223333' },
    update: {},
    create: {
      userId: cust2User.id,
      fullName: 'Priya Sharma',
      phone: '+919822223333',
      email: 'priya@stylehub.store',
      gender: 'WOMEN',
      dateOfBirth: new Date('1996-12-09'),
      address: '72 Juhu Tara Road',
      city: 'Mumbai',
      segment: 'VIP'
    }
  });

  const cust3 = await prisma.customer.upsert({
    where: { phone: '+919833334444' },
    update: {},
    create: {
      fullName: 'Rohan Kapoor',
      phone: '+919833334444',
      email: 'rohan.kapoor@example.com',
      gender: 'MEN',
      city: 'Mumbai',
      segment: 'REGULAR'
    }
  });

  const cust4 = await prisma.customer.upsert({
    where: { phone: '+919844445555' },
    update: {},
    create: {
      fullName: 'Meera Nair',
      phone: '+919844445555',
      email: 'meera.nair@example.com',
      gender: 'WOMEN',
      city: 'Mumbai',
      segment: 'NEW'
    }
  });

  // Enroll memberships & WhatsApp consents
  const memConfigs = [
    {
      customer: cust1,
      tierCode: 'GOLD',
      membershipNumber: 'SHM26100101',
      annualEligibleSpend: 14200,
      lifetimeSpend: 18900,
      pointsBalance: 320,
      marketingOptIn: true,
      stopKeywordReceived: false
    },
    {
      customer: cust2,
      tierCode: 'PLATINUM',
      membershipNumber: 'SHM26100102',
      annualEligibleSpend: 31500,
      lifetimeSpend: 42000,
      pointsBalance: 780,
      marketingOptIn: true,
      stopKeywordReceived: false
    },
    {
      customer: cust3,
      tierCode: 'SILVER',
      membershipNumber: 'SHM26100103',
      annualEligibleSpend: 3400,
      lifetimeSpend: 3400,
      pointsBalance: 85,
      marketingOptIn: false,
      stopKeywordReceived: false
    },
    {
      customer: cust4,
      tierCode: 'SILVER',
      membershipNumber: 'SHM26100104',
      annualEligibleSpend: 0,
      lifetimeSpend: 0,
      pointsBalance: 0,
      marketingOptIn: false,
      stopKeywordReceived: true
    }
  ];

  const membershipMap = {};
  for (const cfg of memConfigs) {
    let mem = await prisma.membership.findUnique({ where: { customerId: cfg.customer.id } });
    if (!mem) {
      mem = await prisma.membership.create({
        data: {
          customerId: cfg.customer.id,
          tierId: tierMap[cfg.tierCode].id,
          membershipNumber: cfg.membershipNumber,
          qrToken: generateSecureToken(24),
          annualEligibleSpend: cfg.annualEligibleSpend,
          lifetimeSpend: cfg.lifetimeSpend,
          pointsBalance: cfg.pointsBalance
        }
      });

      if (cfg.pointsBalance > 0) {
        await prisma.loyaltyTransaction.create({
          data: {
            membershipId: mem.id,
            type: 'EARN',
            pointsDelta: cfg.pointsBalance,
            balanceAfter: cfg.pointsBalance,
            description: 'Opening membership balance from in-store purchases',
            idempotencyKey: `seed-mem-${cfg.membershipNumber}`
          }
        });
      }
    }
    membershipMap[cfg.customer.id] = mem;

    await prisma.customerPreference.upsert({
      where: { customerId: cfg.customer.id },
      update: {},
      create: {
        customerId: cfg.customer.id,
        preferredSizes: cfg.customer.gender === 'WOMEN' ? ['S', 'M'] : ['M', 'L'],
        preferredColors: ['Black', 'Ivory', 'Navy'],
        preferredCategories: cfg.customer.gender === 'WOMEN' ? ['Ethnic Wear', 'Western Wear'] : ["Men's Clothing"]
      }
    });

    await prisma.whatsappConsent.upsert({
      where: { phone: cfg.customer.phone },
      update: {},
      create: {
        customerId: cfg.customer.id,
        phone: cfg.customer.phone,
        serviceOptIn: true,
        marketingOptIn: cfg.marketingOptIn,
        consentSource: 'SEED_STORE_PROFILE',
        serviceConsentAt: new Date(),
        marketingConsentAt: cfg.marketingOptIn ? new Date() : null,
        stopKeywordReceived: cfg.stopKeywordReceived,
        optedOutAt: cfg.stopKeywordReceived ? new Date() : null
      }
    });
  }

  // 6. Categories & Brands
  const categoriesData = [
    { name: "Men's Clothing", slug: 'mens-clothing', genderScope: 'MEN', displayOrder: 1, description: 'Tailored shirts, structured blazers, linen trousers and selvedge denim.' },
    { name: "Women's Clothing", slug: 'womens-clothing', genderScope: 'WOMEN', displayOrder: 2, description: 'Contemporary silhouettes, fluid dresses, and elevated everyday staples.' },
    { name: "Kids' Clothing", slug: 'kids-clothing', genderScope: 'KIDS', displayOrder: 3, description: 'Breathable organic cotton outfits and festive sets for young trendsetters.' },
    { name: 'Ethnic Wear', slug: 'ethnic-wear', genderScope: 'UNISEX', displayOrder: 4, description: 'Handloom kurtas, Banarasi drapes, and artisanal occasionwear.' },
    { name: 'Western Wear', slug: 'western-wear', genderScope: 'UNISEX', displayOrder: 5, description: 'Sharp tailoring, evening blazers, and smart-casual separates.' },
    { name: 'Accessories', slug: 'accessories', genderScope: 'UNISEX', displayOrder: 6, description: 'Full-grain leather belts, silk stoles, pocket squares, and curated accents.' }
  ];

  const catMap = {};
  for (const c of categoriesData) {
    catMap[c.slug] = await prisma.category.upsert({
      where: { slug: c.slug },
      update: c,
      create: c
    });
  }

  const brandsData = [
    { name: 'Atelier Verve', slug: 'atelier-verve', description: 'Modern European-inspired tailoring for the contemporary wardrobe.' },
    { name: 'Kora Loom', slug: 'kora-loom', description: 'Artisanal Indian textiles and handwoven silk heritage.' },
    { name: 'Urban Loom', slug: 'urban-loom', description: 'Refined everyday denim, linen, and smart-casual essentials.' },
    { name: 'Zaraq Couture', slug: 'zaraq-couture', description: 'Evening silhouettes and festive celebrationwear.' },
    { name: 'Little Thread', slug: 'little-thread', description: 'Soft organic fabrics crafted for kids comfort.' },
    { name: 'Maison Aura', slug: 'maison-aura', description: 'Fine leather goods, silk scarves, and boutique accessories.' }
  ];

  const brandMap = {};
  for (const b of brandsData) {
    brandMap[b.slug] = await prisma.brand.upsert({
      where: { slug: b.slug },
      update: b,
      create: b
    });
  }

  // 7. Products, Variants, Images & Inventory
  const productsSeed = [
    {
      name: 'Savile Linen Mandarin Shirt',
      slug: 'savile-linen-mandarin-shirt',
      skuPrefix: 'SH-MLN-01',
      description: 'Breathable Belgian flax linen shirt with a refined mandarin collar and mother-of-pearl buttons. Ideal for warm evenings and smart-casual dressing.',
      categorySlug: 'mens-clothing',
      brandSlug: 'atelier-verve',
      gender: 'MEN',
      collectionType: 'NEW_ARRIVAL',
      basePrice: 2499,
      tags: ['shirt', 'linen', 'mens', 'summer', 'smart-casual'],
      isFeatured: true,
      isNewArrival: true,
      imageUrl: 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-MLN-01-M-IVR', barcode: '890100100001', size: 'M', color: 'Ivory', colorHex: '#F5F2EB', price: 2499, costPrice: 1250, qty: 14 },
        { sku: 'SH-MLN-01-L-IVR', barcode: '890100100002', size: 'L', color: 'Ivory', colorHex: '#F5F2EB', price: 2499, costPrice: 1250, qty: 9 },
        { sku: 'SH-MLN-01-L-NVY', barcode: '890100100003', size: 'L', color: 'Navy', colorHex: '#1E293B', price: 2499, costPrice: 1250, qty: 4 }
      ]
    },
    {
      name: 'Noir Selvedge Tapered Jeans',
      slug: 'noir-selvedge-tapered-jeans',
      skuPrefix: 'SH-MJN-02',
      description: '12oz stretch Japanese-inspired black denim with subtle tonal stitching and tailored tapered leg.',
      categorySlug: 'mens-clothing',
      brandSlug: 'urban-loom',
      gender: 'MEN',
      collectionType: 'WESTERN',
      basePrice: 3299,
      tags: ['jeans', 'black', 'denim', 'mens', 'tapered'],
      isFeatured: true,
      isNewArrival: false,
      imageUrl: 'https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-MJN-02-32-BLK', barcode: '890100100004', size: '32', color: 'Black', colorHex: '#18181B', price: 3299, costPrice: 1600, qty: 12 },
        { sku: 'SH-MJN-02-34-BLK', barcode: '890100100005', size: '34', color: 'Black', colorHex: '#18181B', price: 3299, costPrice: 1600, qty: 3 },
        { sku: 'SH-MJN-02-L-BLK', barcode: '890100100006', size: 'L', color: 'Black', colorHex: '#18181B', price: 3299, costPrice: 1600, qty: 7 }
      ]
    },
    {
      name: 'Ivory Silk Pleated Midi Dress',
      slug: 'ivory-silk-pleated-midi-dress',
      skuPrefix: 'SH-WDR-03',
      description: 'Fluid mulberry silk-blend midi dress featuring delicate knife pleats, cinched waist tie, and effortless evening drape.',
      categorySlug: 'womens-clothing',
      brandSlug: 'atelier-verve',
      gender: 'WOMEN',
      collectionType: 'NEW_ARRIVAL',
      basePrice: 4899,
      tags: ['dress', 'women', 'silk', 'evening', 'midi'],
      isFeatured: true,
      isNewArrival: true,
      imageUrl: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-WDR-03-S-IVR', barcode: '890100100007', size: 'S', color: 'Ivory', colorHex: '#FAF7F0', price: 4899, costPrice: 2400, qty: 8 },
        { sku: 'SH-WDR-03-M-IVR', barcode: '890100100008', size: 'M', color: 'Ivory', colorHex: '#FAF7F0', price: 4899, costPrice: 2400, qty: 6 },
        { sku: 'SH-WDR-03-M-EMR', barcode: '890100100009', size: 'M', color: 'Emerald', colorHex: '#065F46', price: 4899, costPrice: 2400, qty: 0 }
      ]
    },
    {
      name: 'Banarasi Zari Chanderi Kurta Set',
      slug: 'banarasi-zari-chanderi-kurta-set',
      skuPrefix: 'SH-ETH-04',
      description: 'Handwoven Chanderi silk kurta paired with straight palazzo trousers and an organza zari dupatta. Crafted for festive occasions.',
      categorySlug: 'ethnic-wear',
      brandSlug: 'kora-loom',
      gender: 'WOMEN',
      collectionType: 'ETHNIC',
      basePrice: 6499,
      tags: ['ethnic', 'kurta', 'women', 'festive', 'banarasi'],
      isFeatured: true,
      isNewArrival: true,
      imageUrl: 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-ETH-04-S-GLD', barcode: '890100100010', size: 'S', color: 'Champagne Gold', colorHex: '#C5A059', price: 6499, costPrice: 3200, qty: 5 },
        { sku: 'SH-ETH-04-M-GLD', barcode: '890100100011', size: 'M', color: 'Champagne Gold', colorHex: '#C5A059', price: 6499, costPrice: 3200, qty: 7 },
        { sku: 'SH-ETH-04-L-MRN', barcode: '890100100012', size: 'L', color: 'Maroon', colorHex: '#7F1D1D', price: 6499, costPrice: 3200, qty: 4 }
      ]
    },
    {
      name: 'Royal Raw Silk Bandhgala Kurta',
      slug: 'royal-raw-silk-bandhgala-kurta',
      skuPrefix: 'SH-ETH-05',
      description: 'Structured raw silk mens ethnic kurta with subtle antique gold button placket and churidar trousers.',
      categorySlug: 'ethnic-wear',
      brandSlug: 'zaraq-couture',
      gender: 'MEN',
      collectionType: 'ETHNIC',
      basePrice: 5499,
      tags: ['ethnic', 'kurta', 'men', 'wedding', 'silk'],
      isFeatured: false,
      isNewArrival: true,
      imageUrl: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-ETH-05-M-BLK', barcode: '890100100013', size: 'M', color: 'Black', colorHex: '#18181B', price: 5499, costPrice: 2700, qty: 6 },
        { sku: 'SH-ETH-05-L-BLK', barcode: '890100100014', size: 'L', color: 'Black', colorHex: '#18181B', price: 5499, costPrice: 2700, qty: 8 }
      ]
    },
    {
      name: 'Tailored Wool-Blend Double-Breasted Blazer',
      slug: 'tailored-wool-blend-blazer',
      skuPrefix: 'SH-WST-06',
      description: 'Sharp architectural shoulder line in a breathable Italian wool blend. Designed to layer cleanly over crisp shirts or silk camisoles.',
      categorySlug: 'western-wear',
      brandSlug: 'atelier-verve',
      gender: 'WOMEN',
      collectionType: 'WESTERN',
      basePrice: 5999,
      tags: ['blazer', 'western', 'formal', 'women', 'tailored'],
      isFeatured: true,
      isNewArrival: false,
      imageUrl: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-WST-06-S-BGE', barcode: '890100100015', size: 'S', color: 'Beige', colorHex: '#D6CFC2', price: 5999, costPrice: 2950, qty: 6 },
        { sku: 'SH-WST-06-M-BLK', barcode: '890100100016', size: 'M', color: 'Black', colorHex: '#18181B', price: 5999, costPrice: 2950, qty: 9 }
      ]
    },
    {
      name: 'Oxford Poplin Signature Shirt',
      slug: 'oxford-poplin-signature-shirt',
      skuPrefix: 'SH-MSH-07',
      description: 'Crisp two-ply Egyptian cotton poplin dress shirt with structured spread collar and zero-pucker seams.',
      categorySlug: 'mens-clothing',
      brandSlug: 'atelier-verve',
      gender: 'MEN',
      collectionType: 'NEW_ARRIVAL',
      basePrice: 2199,
      tags: ['shirt', 'formal', 'men', 'cotton', 'new'],
      isFeatured: false,
      isNewArrival: true,
      imageUrl: 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-MSH-07-M-WHT', barcode: '890100100017', size: 'M', color: 'White', colorHex: '#FFFFFF', price: 2199, costPrice: 1050, qty: 18 },
        { sku: 'SH-MSH-07-L-WHT', barcode: '890100100018', size: 'L', color: 'White', colorHex: '#FFFFFF', price: 2199, costPrice: 1050, qty: 14 },
        { sku: 'SH-MSH-07-XL-BLU', barcode: '890100100019', size: 'XL', color: 'Powder Blue', colorHex: '#93C5FD', price: 2199, costPrice: 1050, qty: 2 }
      ]
    },
    {
      name: 'Organic Cotton Pastel Play Set',
      slug: 'organic-cotton-pastel-play-set',
      skuPrefix: 'SH-KID-08',
      description: 'GOTS-certified soft organic muslin shirt and drawstring shorts crafted for all-day kids comfort.',
      categorySlug: 'kids-clothing',
      brandSlug: 'little-thread',
      gender: 'KIDS',
      collectionType: 'CASUAL',
      basePrice: 1299,
      tags: ['kids', 'cotton', 'casual', 'summer'],
      isFeatured: false,
      isNewArrival: true,
      imageUrl: 'https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-KID-08-S-SGE', barcode: '890100100020', size: 'S', color: 'Sage', colorHex: '#9CA38F', price: 1299, costPrice: 620, qty: 15 },
        { sku: 'SH-KID-08-M-SGE', barcode: '890100100021', size: 'M', color: 'Sage', colorHex: '#9CA38F', price: 1299, costPrice: 620, qty: 10 }
      ]
    },
    {
      name: 'Kids Festive Linen Kurta Set',
      slug: 'kids-festive-linen-kurta-set',
      skuPrefix: 'SH-KID-09',
      description: 'Gentle cotton-linen embroidered kurta and pyjama set for family celebrations.',
      categorySlug: 'kids-clothing',
      brandSlug: 'little-thread',
      gender: 'KIDS',
      collectionType: 'ETHNIC',
      basePrice: 1799,
      tags: ['kids', 'ethnic', 'kurta', 'festive'],
      isFeatured: false,
      isNewArrival: false,
      imageUrl: 'https://images.unsplash.com/photo-1503919545889-aef636e10ad4?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-KID-09-S-GLD', barcode: '890100100022', size: 'S', color: 'Gold', colorHex: '#C5A059', price: 1799, costPrice: 880, qty: 8 },
        { sku: 'SH-KID-09-M-GLD', barcode: '890100100023', size: 'M', color: 'Gold', colorHex: '#C5A059', price: 1799, costPrice: 880, qty: 6 }
      ]
    },
    {
      name: 'Full-Grain Italian Leather Dress Belt',
      slug: 'full-grain-leather-dress-belt',
      skuPrefix: 'SH-ACC-10',
      description: 'Reversible black and espresso full-grain calfskin belt with brushed champagne brass buckle.',
      categorySlug: 'accessories',
      brandSlug: 'maison-aura',
      gender: 'UNISEX',
      collectionType: 'ACCESSORIES',
      basePrice: 950,
      tags: ['belt', 'leather', 'accessories', 'black'],
      isFeatured: false,
      isNewArrival: false,
      imageUrl: 'https://images.unsplash.com/photo-1624222247344-550fb60583dc?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-ACC-10-M-BLK', barcode: '890100100024', size: 'M', color: 'Black', colorHex: '#18181B', price: 950, costPrice: 420, qty: 20 },
        { sku: 'SH-ACC-10-L-BLK', barcode: '890100100025', size: 'L', color: 'Black', colorHex: '#18181B', price: 950, costPrice: 420, qty: 16 }
      ]
    },
    {
      name: 'Cashmere-Silk Heritage Stole',
      slug: 'cashmere-silk-heritage-stole',
      skuPrefix: 'SH-ACC-11',
      description: 'Ultra-lightweight cashmere and mulberry silk woven stole finished with hand-knotted tassels.',
      categorySlug: 'accessories',
      brandSlug: 'maison-aura',
      gender: 'WOMEN',
      collectionType: 'ACCESSORIES',
      basePrice: 2899,
      tags: ['stole', 'scarf', 'silk', 'accessories'],
      isFeatured: true,
      isNewArrival: true,
      imageUrl: 'https://images.unsplash.com/photo-1601924994987-69e26d50dc26?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-ACC-11-FREE-BGE', barcode: '890100100026', size: 'FREE', color: 'Beige', colorHex: '#E7E0D3', price: 2899, costPrice: 1400, qty: 11 }
      ]
    },
    {
      name: 'High-Rise Tailored Wide-Leg Trousers',
      slug: 'high-rise-wide-leg-trousers',
      skuPrefix: 'SH-WST-12',
      description: 'Fluid pleated high-waist trousers in breathable crepe suiting for effortless day-to-night styling.',
      categorySlug: 'western-wear',
      brandSlug: 'urban-loom',
      gender: 'WOMEN',
      collectionType: 'WESTERN',
      basePrice: 2799,
      tags: ['trousers', 'women', 'western', 'black'],
      isFeatured: false,
      isNewArrival: false,
      imageUrl: 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=900&q=80',
      variants: [
        { sku: 'SH-WST-12-S-BLK', barcode: '890100100027', size: 'S', color: 'Black', colorHex: '#18181B', price: 2799, costPrice: 1350, qty: 9 },
        { sku: 'SH-WST-12-M-BLK', barcode: '890100100028', size: 'M', color: 'Black', colorHex: '#18181B', price: 2799, costPrice: 1350, qty: 12 }
      ]
    }
  ];

  const variantIdBySku = {};
  for (const p of productsSeed) {
    let prod = await prisma.product.findUnique({ where: { slug: p.slug } });
    if (!prod) {
      prod = await prisma.product.create({
        data: {
          name: p.name,
          slug: p.slug,
          skuPrefix: p.skuPrefix,
          description: p.description,
          categoryId: catMap[p.categorySlug].id,
          brandId: brandMap[p.brandSlug].id,
          gender: p.gender,
          collectionType: p.collectionType,
          basePrice: p.basePrice,
          tags: p.tags,
          isFeatured: p.isFeatured,
          isNewArrival: p.isNewArrival,
          isActive: true,
          images: {
            create: [
              {
                url: p.imageUrl,
                altText: p.name,
                isPrimary: true,
                sortOrder: 0
              }
            ]
          }
        }
      });

      for (const v of p.variants) {
        const createdVar = await prisma.productVariant.create({
          data: {
            productId: prod.id,
            sku: v.sku,
            barcode: v.barcode,
            size: v.size,
            color: v.color,
            colorHex: v.colorHex,
            price: v.price,
            costPrice: v.costPrice
          }
        });
        variantIdBySku[v.sku] = createdVar.id;

        const floor = Math.ceil(v.qty * 0.6);
        const back = v.qty - floor;
        await prisma.inventory.create({
          data: {
            variantId: createdVar.id,
            quantity: v.qty,
            shopFloorQty: floor,
            backroomQty: back,
            minStockThreshold: 5
          }
        });

        if (v.qty > 0) {
          await prisma.stockMovement.create({
            data: {
              variantId: createdVar.id,
              type: 'STOCK_IN',
              quantityDelta: v.qty,
              previousQty: 0,
              newQty: v.qty,
              reason: 'Initial showroom inventory seed',
              referenceType: 'SEED',
              performedById: adminUser.id
            }
          });
        }
      }
    } else {
      const existingVars = await prisma.productVariant.findMany({ where: { productId: prod.id } });
      for (const ev of existingVars) {
        variantIdBySku[ev.sku] = ev.id;
      }
    }
  }

  // 8. Suppliers & Sample Receipt
  let supplier1 = await prisma.supplier.findFirst({ where: { name: 'Verve Textile Mills Pvt Ltd' } });
  if (!supplier1) {
    supplier1 = await prisma.supplier.create({
      data: {
        name: 'Verve Textile Mills Pvt Ltd',
        contactPerson: 'Suresh Jalan',
        phone: '+91 22 4099 8811',
        email: 'supply@vervetextiles.in',
        gstin: '27AAACV8291G1Z2',
        address: 'Lower Parel Industrial Estate, Mumbai'
      }
    });
    await prisma.supplier.create({
      data: {
        name: 'Varanasi Handloom Guild',
        contactPerson: 'Radha Krishna',
        phone: '+91 542 221 9088',
        email: 'orders@varanasiguild.in',
        gstin: '09AABCV3321F1Z8',
        address: 'Chowk Weaver Cluster, Varanasi'
      }
    });
  }

  // 9. Trial Rooms
  const rooms = [
    { roomNumber: 'TR-1', name: 'Suite 1 — Heritage Mirror', floorSection: 'Ground Floor', status: 'AVAILABLE' },
    { roomNumber: 'TR-2', name: 'Suite 2 — Daylight Studio', floorSection: 'Ground Floor', status: 'AVAILABLE' },
    { roomNumber: 'TR-VIP', name: 'VIP Styling Lounge', floorSection: 'Mezzanine Level', status: 'AVAILABLE' }
  ];
  for (const room of rooms) {
    await prisma.trialRoom.upsert({
      where: { roomNumber: room.roomNumber },
      update: {},
      create: room
    });
  }

  // 10. Offers
  const now = new Date();
  const nextMonth = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);
  await prisma.offer.upsert({
    where: { code: 'FESTIVE10' },
    update: {},
    create: {
      code: 'FESTIVE10',
      title: 'Festive Season 10% In-Store Privilege',
      description: 'Valid on physical counter billing for orders ₹2,000 and above.',
      discountType: 'PERCENTAGE',
      discountValue: 10,
      minPurchaseAmount: 2000,
      maxDiscountAmount: 1500,
      startsAt: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
      endsAt: nextMonth,
      isActive: true
    }
  });
  await prisma.offer.upsert({
    where: { code: 'WELCOME250' },
    update: {},
    create: {
      code: 'WELCOME250',
      title: 'Welcome ₹250 Store Credit',
      description: 'Flat ₹250 off in-store billing above ₹2,500.',
      discountType: 'FLAT',
      discountValue: 250,
      minPurchaseAmount: 2500,
      startsAt: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
      endsAt: nextMonth,
      isActive: true
    }
  });

  // 11. Sample Historical POS Sales (so Dashboard charts & Customer purchase history have real data!)
  const existingSalesCount = await prisma.sale.count();
  if (existingSalesCount === 0 && variantIdBySku['SH-MLN-01-L-IVR'] && variantIdBySku['SH-WDR-03-M-IVR']) {
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

    const s1 = await prisma.sale.create({
      data: {
        invoiceNumber: 'INV-SEED-1001',
        customerId: cust1.id,
        cashierId: staffEmp.id,
        idempotencyKey: 'seed-sale-1001',
        status: 'COMPLETED',
        subtotal: 5798,
        membershipDiscount: 289.9,
        taxableAmount: 5508.1,
        cgstTotal: 330.49,
        sgstTotal: 330.48,
        taxTotal: 660.97,
        grandTotal: 6169.07,
        pointsEarned: 110,
        soldAt: threeDaysAgo,
        items: {
          create: [
            {
              variantId: variantIdBySku['SH-MLN-01-L-IVR'],
              productNameSnapshot: 'Savile Linen Mandarin Shirt',
              variantSkuSnapshot: 'SH-MLN-01-L-IVR',
              sizeSnapshot: 'L',
              colorSnapshot: 'Ivory',
              quantity: 1,
              unitPriceSnapshot: 2499,
              discountSnapshot: 124.95,
              gstRateSnapshot: 12,
              taxAmountSnapshot: 284.89,
              lineTotal: 2658.94
            },
            {
              variantId: variantIdBySku['SH-MJN-02-32-BLK'],
              productNameSnapshot: 'Noir Selvedge Tapered Jeans',
              variantSkuSnapshot: 'SH-MJN-02-32-BLK',
              sizeSnapshot: '32',
              colorSnapshot: 'Black',
              quantity: 1,
              unitPriceSnapshot: 3299,
              discountSnapshot: 164.95,
              gstRateSnapshot: 12,
              taxAmountSnapshot: 376.08,
              lineTotal: 3510.13
            }
          ]
        },
        payments: {
          create: [{ method: 'UPI', amount: 6169.07, referenceNumber: 'UPI4099812399', paidAt: threeDaysAgo }]
        }
      }
    });

    await prisma.invoice.create({
      data: {
        saleId: s1.id,
        invoiceNumber: s1.invoiceNumber,
        customerNameSnapshot: cust1.fullName,
        customerPhoneSnapshot: cust1.phone,
        storeGstinSnapshot: settings.gstin,
        subtotal: 5798,
        discountTotal: 289.9,
        taxTotal: 660.97,
        grandTotal: 6169.07,
        issuedAt: threeDaysAgo
      }
    });

    const s2 = await prisma.sale.create({
      data: {
        invoiceNumber: 'INV-SEED-1002',
        customerId: cust2.id,
        cashierId: adminEmp.id,
        idempotencyKey: 'seed-sale-1002',
        status: 'COMPLETED',
        subtotal: 6499,
        membershipDiscount: 649.9,
        taxableAmount: 5849.1,
        cgstTotal: 350.95,
        sgstTotal: 350.94,
        taxTotal: 701.89,
        grandTotal: 6550.99,
        pointsEarned: 175,
        soldAt: yesterday,
        items: {
          create: [
            {
              variantId: variantIdBySku['SH-ETH-04-M-GLD'],
              productNameSnapshot: 'Banarasi Zari Chanderi Kurta Set',
              variantSkuSnapshot: 'SH-ETH-04-M-GLD',
              sizeSnapshot: 'M',
              colorSnapshot: 'Champagne Gold',
              quantity: 1,
              unitPriceSnapshot: 6499,
              discountSnapshot: 649.9,
              gstRateSnapshot: 12,
              taxAmountSnapshot: 701.89,
              lineTotal: 6550.99
            }
          ]
        },
        payments: {
          create: [
            { method: 'CASH', amount: 2550.99, tenderedAmount: 2600, changeGiven: 49.01, paidAt: yesterday },
            { method: 'CARD', amount: 4000, referenceNumber: 'CARD-AUTH-8841', paidAt: yesterday }
          ]
        }
      }
    });

    await prisma.invoice.create({
      data: {
        saleId: s2.id,
        invoiceNumber: s2.invoiceNumber,
        customerNameSnapshot: cust2.fullName,
        customerPhoneSnapshot: cust2.phone,
        storeGstinSnapshot: settings.gstin,
        subtotal: 6499,
        discountTotal: 649.9,
        taxTotal: 701.89,
        grandTotal: 6550.99,
        issuedAt: yesterday
      }
    });

    // Today's sale for Today's Revenue KPI
    const s3 = await prisma.sale.create({
      data: {
        invoiceNumber: 'INV-SEED-1003',
        customerId: cust3.id,
        cashierId: staffEmp.id,
        idempotencyKey: 'seed-sale-1003',
        status: 'COMPLETED',
        subtotal: 2199,
        taxableAmount: 2199,
        cgstTotal: 131.94,
        sgstTotal: 131.94,
        taxTotal: 263.88,
        grandTotal: 2462.88,
        pointsEarned: 21,
        soldAt: now,
        items: {
          create: [
            {
              variantId: variantIdBySku['SH-MSH-07-M-WHT'],
              productNameSnapshot: 'Oxford Poplin Signature Shirt',
              variantSkuSnapshot: 'SH-MSH-07-M-WHT',
              sizeSnapshot: 'M',
              colorSnapshot: 'White',
              quantity: 1,
              unitPriceSnapshot: 2199,
              discountSnapshot: 0,
              gstRateSnapshot: 12,
              taxAmountSnapshot: 263.88,
              lineTotal: 2462.88
            }
          ]
        },
        payments: {
          create: [{ method: 'UPI', amount: 2462.88, referenceNumber: 'UPI99100231', paidAt: now }]
        }
      }
    });

    await prisma.invoice.create({
      data: {
        saleId: s3.id,
        invoiceNumber: s3.invoiceNumber,
        customerNameSnapshot: cust3.fullName,
        customerPhoneSnapshot: cust3.phone,
        storeGstinSnapshot: settings.gstin,
        subtotal: 2199,
        discountTotal: 0,
        taxTotal: 263.88,
        grandTotal: 2462.88,
        issuedAt: now
      }
    });
  }

  // 12. Sample Trial Request
  const existingTrials = await prisma.trialBooking.count();
  if (existingTrials === 0 && variantIdBySku['SH-WDR-03-S-IVR']) {
    const varWdr = await prisma.productVariant.findUnique({ where: { id: variantIdBySku['SH-WDR-03-S-IVR'] } });
    const tList = await prisma.trialList.create({
      data: {
        customerId: cust2.id,
        status: 'SUBMITTED',
        items: {
          create: [{ productId: varWdr.productId, variantId: varWdr.id, notes: 'Would like to check drape' }]
        }
      }
    });
    await prisma.trialBooking.create({
      data: {
        bookingCode: 'TRL-DEMO01',
        trialListId: tList.id,
        customerId: cust2.id,
        customerName: cust2.fullName,
        customerPhone: cust2.phone,
        status: 'REQUESTED',
        notes: 'Arriving in 10 mins at Linking Road boutique'
      }
    });
  }

  // 13. Sample WhatsApp Conversations & Feedback
  const existingConvs = await prisma.whatsappConversation.count();
  if (existingConvs === 0) {
    const conv1 = await prisma.whatsappConversation.create({
      data: {
        customerId: cust1.id,
        phone: cust1.phone,
        customerName: cust1.fullName,
        status: 'AI_HANDLING',
        verifiedCustomerId: cust1.id,
        lastMessageText: 'Yes! Noir Selvedge Tapered Jeans in Black size L has 7 units in stock at ₹3,299.',
        lastMessageAt: now,
        messages: {
          create: [
            {
              waMessageId: 'seed-wa-1',
              direction: 'INBOUND',
              senderType: 'CUSTOMER',
              content: 'Do you have black jeans in size L?',
              deliveryStatus: 'RECEIVED'
            },
            {
              waMessageId: 'seed-wa-2',
              direction: 'OUTBOUND',
              senderType: 'AI',
              content: 'Yes! Noir Selvedge Tapered Jeans in Black size L has 7 units in stock at ₹3,299. Drop by our Bandra boutique to try them in our trial suites!',
              deliveryStatus: 'DELIVERED',
              deliveredAt: now
            }
          ]
        }
      }
    });

    await prisma.aiChatHistory.createMany({
      data: [
        { conversationId: conv1.id, role: 'USER', content: 'Do you have black jeans in size L?', wasMock: true },
        {
          conversationId: conv1.id,
          role: 'TOOL',
          content: 'Executed search_products',
          toolName: 'search_products',
          toolArgsJson: { query: 'jeans', colour: 'black', size: 'L' },
          toolResultJson: { matched: 'Noir Selvedge Tapered Jeans', stockQty: 7 },
          wasMock: true
        },
        {
          conversationId: conv1.id,
          role: 'MODEL',
          content: 'Yes! Noir Selvedge Tapered Jeans in Black size L has 7 units in stock at ₹3,299.',
          wasMock: true
        }
      ]
    });

    await prisma.whatsappConversation.create({
      data: {
        customerId: cust2.id,
        phone: cust2.phone,
        customerName: cust2.fullName,
        status: 'HUMAN_HANDLING',
        assignedEmployeeId: staffEmp.id,
        handoverReason: 'Customer requested bespoke tailoring consultation with staff',
        unreadCount: 1,
        lastMessageText: 'I want to talk to a staff member about blouse alteration.',
        lastMessageAt: now,
        messages: {
          create: [
            {
              waMessageId: 'seed-wa-3',
              direction: 'INBOUND',
              senderType: 'CUSTOMER',
              content: 'I want to talk to a staff member about blouse alteration.',
              deliveryStatus: 'RECEIVED'
            }
          ]
        }
      }
    });
  }

  const existingFeedback = await prisma.feedback.count();
  if (existingFeedback === 0) {
    await prisma.feedback.createMany({
      data: [
        {
          customerId: cust1.id,
          rating: 5,
          category: 'TRIAL_EXPERIENCE',
          comment: 'Used the store QR to queue three shirts for trial—the suite was ready in two minutes!',
          staffReply: 'Thank you Aarav! Always a pleasure hosting you at StyleHub Bandra.'
        },
        {
          customerId: cust2.id,
          rating: 5,
          category: 'PRODUCT_QUALITY',
          comment: 'The Chanderi silk drape is extraordinary and Platinum 10% savings applied effortlessly at billing.',
          staffReply: 'We are thrilled you loved the Kora Loom collection, Priya!'
        }
      ]
    });
  }

  console.log('StyleHub database seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
