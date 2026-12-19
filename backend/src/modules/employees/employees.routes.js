const express = require('express');
const argon2 = require('argon2');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendCreated, sendSuccess } = require('../../utils/response');
const { ConflictError, NotFoundError } = require('../../utils/errors');
const { generateCode } = require('../../utils/crypto');
const { recordAuditLog } = require('../../utils/audit');

const router = express.Router();

const createEmployeeSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().min(8).max(20).optional().nullable(),
  password: z.string().min(8).max(128),
  role: z.enum(['ADMIN', 'STAFF']).default('STAFF'),
  designation: z.string().trim().min(2).max(100).default('Fashion Advisor & Cashier'),
  canRespondWhatsapp: z.boolean().default(true),
  canProcessReturns: z.boolean().default(true),
  maxDiscountPercent: z.coerce.number().min(0).max(50).default(10)
});

const updateEmployeeSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(8).max(20).optional().nullable(),
  role: z.enum(['ADMIN', 'STAFF']).optional(),
  designation: z.string().trim().min(2).max(100).optional(),
  canRespondWhatsapp: z.boolean().optional(),
  canProcessReturns: z.boolean().optional(),
  maxDiscountPercent: z.coerce.number().min(0).max(50).optional(),
  isActive: z.boolean().optional()
});

router.use(authenticate);

router.get(
  '/',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (_req, res) => {
    const employees = await prisma.employee.findMany({
      include: {
        user: {
          select: { id: true, email: true, role: true, isActive: true, lastLoginAt: true }
        },
        _count: {
          select: { sales: true, assignedTrials: true, assignedConversations: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });
    return sendSuccess(res, employees);
  })
);

router.post(
  '/',
  authorize('ADMIN'),
  validate(createEmployeeSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.user.findUnique({ where: { email: req.body.email } });
    if (existing) {
      throw new ConflictError('An employee or user with this email already exists');
    }

    const passwordHash = await argon2.hash(req.body.password, { type: argon2.argon2id });

    const employee = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: req.body.email,
          phone: req.body.phone || null,
          passwordHash,
          role: req.body.role,
          isActive: true
        }
      });

      const created = await tx.employee.create({
        data: {
          userId: user.id,
          employeeCode: generateCode('EMP'),
          fullName: req.body.fullName,
          phone: req.body.phone || null,
          designation: req.body.designation,
          canRespondWhatsapp: req.body.canRespondWhatsapp,
          canProcessReturns: req.body.canProcessReturns,
          maxDiscountPercent: req.body.maxDiscountPercent,
          isActive: true
        },
        include: {
          user: { select: { id: true, email: true, role: true, isActive: true, lastLoginAt: true } }
        }
      });

      await recordAuditLog(
        {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'EMPLOYEE_CREATED',
          entityType: 'Employee',
          entityId: created.id,
          summary: `Created ${req.body.role} employee ${created.fullName}`,
          ipAddress: req.ip
        },
        tx
      );

      return created;
    });

    return sendCreated(res, employee, 'Employee created successfully');
  })
);

router.put(
  '/:id',
  authorize('ADMIN'),
  validate(updateEmployeeSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.employee.findUnique({
      where: { id: req.params.id },
      include: { user: true }
    });
    if (!existing) throw new NotFoundError('Employee not found');

    const updated = await prisma.$transaction(async (tx) => {
      if (req.body.role !== undefined || req.body.isActive !== undefined) {
        await tx.user.update({
          where: { id: existing.userId },
          data: {
            ...(req.body.role !== undefined ? { role: req.body.role } : {}),
            ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {})
          }
        });
      }

      const emp = await tx.employee.update({
        where: { id: existing.id },
        data: {
          ...(req.body.fullName !== undefined ? { fullName: req.body.fullName } : {}),
          ...(req.body.phone !== undefined ? { phone: req.body.phone } : {}),
          ...(req.body.designation !== undefined ? { designation: req.body.designation } : {}),
          ...(req.body.canRespondWhatsapp !== undefined ? { canRespondWhatsapp: req.body.canRespondWhatsapp } : {}),
          ...(req.body.canProcessReturns !== undefined ? { canProcessReturns: req.body.canProcessReturns } : {}),
          ...(req.body.maxDiscountPercent !== undefined ? { maxDiscountPercent: req.body.maxDiscountPercent } : {}),
          ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {})
        },
        include: {
          user: { select: { id: true, email: true, role: true, isActive: true, lastLoginAt: true } }
        }
      });

      await recordAuditLog(
        {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'EMPLOYEE_UPDATED',
          entityType: 'Employee',
          entityId: emp.id,
          summary: `Updated employee ${emp.fullName}`,
          metadata: req.body,
          ipAddress: req.ip
        },
        tx
      );

      return emp;
    });

    return sendSuccess(res, updated, 'Employee updated');
  })
);

router.get(
  '/:id/activity',
  authorize('ADMIN'),
  asyncHandler(async (req, res) => {
    const existing = await prisma.employee.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('Employee not found');

    const logs = await prisma.auditLog.findMany({
      where: { actorUserId: existing.userId },
      orderBy: { createdAt: 'desc' },
      take: 50
    });

    return sendSuccess(res, logs);
  })
);

module.exports = router;
