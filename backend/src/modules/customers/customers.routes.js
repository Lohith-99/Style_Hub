const express = require('express');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendCreated, sendPaginated, sendSuccess } = require('../../utils/response');
const { ConflictError, NotFoundError } = require('../../utils/errors');
const { generateMembershipNumber, generateSecureToken } = require('../../utils/crypto');
const { normalizePhone } = require('../auth/auth.service');
const { recordAuditLog } = require('../../utils/audit');

const router = express.Router();

const createCustomerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(8).max(20),
  email: z.string().trim().email().optional().nullable().or(z.literal('')),
  gender: z.enum(['MEN', 'WOMEN', 'KIDS', 'UNISEX']).optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  address: z.string().max(300).optional().nullable(),
  city: z.string().max(80).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  enrollLoyalty: z.boolean().default(true),
  serviceOptIn: z.boolean().default(true),
  marketingOptIn: z.boolean().default(false)
});

const updateCustomerSchema = createCustomerSchema.partial().extend({
  segment: z.enum(['NEW', 'REGULAR', 'VIP', 'AT_RISK']).optional()
});

router.use(authenticate);

// List customers with search & segment filter
router.get(
  '/',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const q = req.query.q ? String(req.query.q).trim() : '';
    const segment = req.query.segment || undefined;

    const where = {
      ...(segment ? { segment: String(segment) } : {}),
      ...(q
        ? {
            OR: [
              { fullName: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
              { membership: { membershipNumber: { contains: q, mode: 'insensitive' } } },
              { membership: { qrToken: { equals: q } } }
            ]
          }
        : {})
    };

    const [items, total] = await Promise.all([
      prisma.customer.findMany({
        where,
        include: {
          membership: { include: { tier: true } },
          whatsappConsent: true,
          _count: { select: { sales: true, feedback: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit
      }),
      prisma.customer.count({ where })
    ]);

    return sendPaginated(res, items, total, page, limit);
  })
);

// Lookup customer by Membership QR Token or Membership Number or Phone (used in POS Scanner!)
router.get(
  '/lookup',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (req, res) => {
    const tokenOrPhone = String(req.query.query || '').trim();
    if (!tokenOrPhone) throw new NotFoundError('Query parameter required');

    const customer = await prisma.customer.findFirst({
      where: {
        OR: [
          { membership: { qrToken: tokenOrPhone } },
          { membership: { membershipNumber: { equals: tokenOrPhone, mode: 'insensitive' } } },
          { phone: tokenOrPhone },
          { phone: normalizePhone(tokenOrPhone) }
        ]
      },
      include: {
        membership: {
          include: {
            tier: true,
            redemptions: {
              where: { status: 'APPROVED' },
              include: { reward: true }
            }
          }
        },
        whatsappConsent: true
      }
    });

    if (!customer) throw new NotFoundError('No customer or membership found for that QR/phone');
    return sendSuccess(res, customer);
  })
);

// Register Walk-in / POS / Admin Customer
router.post(
  '/',
  authorize('ADMIN', 'STAFF'),
  validate(createCustomerSchema),
  asyncHandler(async (req, res) => {
    const phone = normalizePhone(req.body.phone);
    const existing = await prisma.customer.findUnique({ where: { phone } });
    if (existing) {
      throw new ConflictError('A customer with this phone number already exists');
    }

    const customer = await prisma.$transaction(async (tx) => {
      const created = await tx.customer.create({
        data: {
          fullName: req.body.fullName,
          phone,
          email: req.body.email || null,
          gender: req.body.gender || null,
          dateOfBirth: req.body.dateOfBirth ? new Date(req.body.dateOfBirth) : null,
          address: req.body.address || null,
          city: req.body.city || null,
          notes: req.body.notes || null,
          segment: 'NEW'
        }
      });

      if (req.body.enrollLoyalty) {
        const silver = await tx.membershipTier.findUnique({ where: { code: 'SILVER' } });
        if (silver) {
          await tx.membership.create({
            data: {
              customerId: created.id,
              tierId: silver.id,
              membershipNumber: generateMembershipNumber(),
              qrToken: generateSecureToken(24)
            }
          });
        }
      }

      await tx.customerPreference.create({
        data: { customerId: created.id }
      });

      const now = new Date();
      await tx.whatsappConsent.create({
        data: {
          customerId: created.id,
          phone,
          serviceOptIn: req.body.serviceOptIn,
          marketingOptIn: req.body.marketingOptIn,
          consentSource: 'IN_STORE_POS',
          serviceConsentAt: req.body.serviceOptIn ? now : null,
          marketingConsentAt: req.body.marketingOptIn ? now : null
        }
      });

      await recordAuditLog(
        {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'CUSTOMER_REGISTERED_IN_STORE',
          entityType: 'Customer',
          entityId: created.id,
          summary: `Registered in-store customer ${created.fullName} (${phone})`,
          ipAddress: req.ip
        },
        tx
      );

      return tx.customer.findUnique({
        where: { id: created.id },
        include: {
          membership: { include: { tier: true } },
          whatsappConsent: true
        }
      });
    });

    return sendCreated(res, customer, 'Customer registered successfully');
  })
);

// Customer full profile (Admin/Staff or own Customer)
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (req.user.role === 'CUSTOMER' && req.user.customer?.id !== req.params.id) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const customer = await prisma.customer.findUnique({
      where: { id: req.params.id },
      include: {
        membership: {
          include: {
            tier: true,
            transactions: { orderBy: { createdAt: 'desc' }, take: 30 },
            redemptions: { include: { reward: true }, orderBy: { redeemedAt: 'desc' } }
          }
        },
        preferences: true,
        whatsappConsent: true,
        sales: {
          include: {
            items: true,
            payments: true,
            invoice: true
          },
          orderBy: { soldAt: 'desc' },
          take: 25
        },
        feedback: { orderBy: { createdAt: 'desc' } }
      }
    });

    if (!customer) throw new NotFoundError('Customer not found');
    return sendSuccess(res, customer);
  })
);

router.put(
  '/:id',
  validate(updateCustomerSchema),
  asyncHandler(async (req, res) => {
    const isOwn = req.user.role === 'CUSTOMER' && req.user.customer?.id === req.params.id;
    if (req.user.role === 'CUSTOMER' && !isOwn) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const data = { ...req.body };
    delete data.enrollLoyalty;
    delete data.serviceOptIn;
    delete data.marketingOptIn;
    if (req.user.role === 'CUSTOMER') {
      delete data.segment;
      delete data.notes;
    }
    if (data.phone) data.phone = normalizePhone(data.phone);
    if (data.dateOfBirth) data.dateOfBirth = new Date(data.dateOfBirth);
    if (data.email === '') data.email = null;

    const updated = await prisma.customer.update({
      where: { id: req.params.id },
      data,
      include: {
        membership: { include: { tier: true } },
        whatsappConsent: true,
        preferences: true
      }
    });

    return sendSuccess(res, updated, 'Customer updated');
  })
);

module.exports = router;
