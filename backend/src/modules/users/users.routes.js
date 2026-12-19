const express = require('express');
const argon2 = require('argon2');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendSuccess, sendPaginated } = require('../../utils/response');
const { BadRequestError } = require('../../utils/errors');
const { recordAuditLog } = require('../../utils/audit');

const router = express.Router();

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128)
});

router.post(
  '/change-password',
  authenticate,
  validate(changePasswordSchema),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    const valid = await argon2.verify(user.passwordHash, req.body.currentPassword);
    if (!valid) {
      throw new BadRequestError('Current password is incorrect');
    }

    const passwordHash = await argon2.hash(req.body.newPassword, { type: argon2.argon2id });
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash }
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorRole: req.user.role,
      action: 'PASSWORD_CHANGED',
      entityType: 'User',
      entityId: user.id,
      summary: 'User updated account password',
      ipAddress: req.ip
    });

    return sendSuccess(res, null, 'Password updated successfully');
  })
);

router.get(
  '/audit-logs',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const entityType = req.query.entityType || undefined;

    const where = entityType ? { entityType } : {};

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: {
          actor: { select: { id: true, email: true, role: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit
      }),
      prisma.auditLog.count({ where })
    ]);

    return sendPaginated(res, items, total, page, limit);
  })
);

module.exports = router;
