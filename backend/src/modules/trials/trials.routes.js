const express = require('express');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize, optionalAuth } = require('../../middleware/auth');
const { sendCreated, sendSuccess } = require('../../utils/response');
const { BadRequestError, NotFoundError } = require('../../utils/errors');
const { generateCode, generateSecureToken } = require('../../utils/crypto');
const { emitTrialEvent, emitStaffEvent } = require('../../sockets');

const router = express.Router();

const storeSessionSchema = z.object({
  storeQrToken: z.string().trim().min(4),
  guestName: z.string().trim().max(100).optional(),
  guestPhone: z.string().trim().max(20).optional()
});

const addTrialItemSchema = z.object({
  sessionToken: z.string().optional(),
  productId: z.string().uuid(),
  variantId: z.string().uuid(),
  notes: z.string().max(240).optional().nullable()
});

const submitTrialSchema = z.object({
  sessionToken: z.string().optional(),
  customerName: z.string().trim().min(2).max(120).optional(),
  customerPhone: z.string().trim().min(8).max(20).optional(),
  notes: z.string().max(300).optional().nullable()
});

const assignTrialSchema = z.object({
  trialRoomId: z.string().uuid(),
  assignedStaffId: z.string().uuid().optional(),
  notes: z.string().max(300).optional()
});

const createRoomSchema = z.object({
  roomNumber: z.string().trim().min(1).max(20),
  name: z.string().trim().min(2).max(80),
  floorSection: z.string().trim().default('Ground Floor')
});

async function resolveOwner({ user, sessionToken }) {
  if (user?.customer) {
    return { customerId: user.customer.id, storeSessionId: null, sessionToken: null };
  }
  if (sessionToken) {
    const session = await prisma.storeSession.findUnique({ where: { sessionToken } });
    if (session && session.expiresAt > new Date()) {
      return { customerId: session.customerId, storeSessionId: session.id, sessionToken };
    }
  }
  return null;
}

async function getOrCreateActiveTrialList(owner) {
  let list = await prisma.trialList.findFirst({
    where: {
      status: 'ACTIVE',
      ...(owner.customerId ? { customerId: owner.customerId } : { storeSessionId: owner.storeSessionId })
    },
    include: {
      items: {
        include: {
          product: { include: { images: { orderBy: { isPrimary: 'desc' }, take: 1 }, brand: true } },
          variant: { include: { inventory: true } }
        },
        orderBy: { createdAt: 'desc' }
      }
    }
  });

  if (!list) {
    list = await prisma.trialList.create({
      data: {
        customerId: owner.customerId || null,
        storeSessionId: owner.storeSessionId || null,
        status: 'ACTIVE'
      },
      include: {
        items: {
          include: {
            product: { include: { images: true, brand: true } },
            variant: { include: { inventory: true } }
          }
        }
      }
    });
  }

  return list;
}

// Create short-lived Store QR Session when customer scans physical shop QR
router.post(
  '/store-session',
  optionalAuth,
  validate(storeSessionSchema),
  asyncHandler(async (req, res) => {
    const settings = await prisma.storeSetting.findFirst();
    if (!settings || settings.storeQrToken !== req.body.storeQrToken) {
      throw new BadRequestError('Invalid or expired store QR code');
    }

    const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000); // 6-hour in-store visit session
    const session = await prisma.storeSession.create({
      data: {
        sessionToken: generateSecureToken(24),
        customerId: req.user?.customer?.id || null,
        guestName: req.body.guestName || req.user?.customer?.fullName || null,
        guestPhone: req.body.guestPhone || req.user?.customer?.phone || null,
        entrySource: 'STORE_QR',
        expiresAt
      }
    });

    return sendCreated(res, session, 'In-store QR browsing session created');
  })
);

// Get current active trial list + customer's submitted trial bookings
router.get(
  '/my-list',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const sessionToken = req.headers['x-store-session'] || req.query.sessionToken;
    const owner = await resolveOwner({ user: req.user, sessionToken });

    if (!owner) {
      return sendSuccess(res, { activeList: { items: [] }, bookings: [] });
    }

    const activeList = await getOrCreateActiveTrialList(owner);
    const bookings = await prisma.trialBooking.findMany({
      where: owner.customerId
        ? { customerId: owner.customerId }
        : { trialList: { storeSessionId: owner.storeSessionId } },
      include: {
        trialRoom: true,
        assignedStaff: { select: { id: true, fullName: true } },
        trialList: {
          include: {
            items: {
              include: {
                product: { include: { images: { take: 1 } } },
                variant: true
              }
            }
          }
        }
      },
      orderBy: { requestedAt: 'desc' },
      take: 15
    });

    return sendSuccess(res, { activeList, bookings });
  })
);

// Add item to trial list (NEVER deducts or reserves sellable stock)
router.post(
  '/list/items',
  optionalAuth,
  validate(addTrialItemSchema),
  asyncHandler(async (req, res) => {
    const sessionToken = req.headers['x-store-session'] || req.body.sessionToken;
    let owner = await resolveOwner({ user: req.user, sessionToken });

    if (!owner) {
      // Auto-create a short-lived direct in-store browsing session if customer hasn't scanned QR yet
      const session = await prisma.storeSession.create({
        data: {
          sessionToken: generateSecureToken(24),
          entrySource: 'DIRECT',
          expiresAt: new Date(Date.now() + 6 * 60 * 60 * 1000)
        }
      });
      owner = { customerId: null, storeSessionId: session.id, sessionToken: session.sessionToken };
    }

    const variant = await prisma.productVariant.findUnique({
      where: { id: req.body.variantId },
      include: { inventory: true, product: true }
    });
    if (!variant || variant.productId !== req.body.productId) {
      throw new NotFoundError('Selected product variant not found');
    }
    if (!variant.inventory || variant.inventory.quantity <= 0) {
      throw new BadRequestError('This size & colour is currently out of stock for trial');
    }

    const list = await getOrCreateActiveTrialList(owner);

    await prisma.trialListItem.upsert({
      where: {
        trialListId_variantId: {
          trialListId: list.id,
          variantId: variant.id
        }
      },
      update: { notes: req.body.notes || null },
      create: {
        trialListId: list.id,
        productId: variant.productId,
        variantId: variant.id,
        notes: req.body.notes || null
      }
    });

    const updatedList = await getOrCreateActiveTrialList(owner);
    return sendCreated(
      res,
      { trialList: updatedList, sessionToken: owner.sessionToken },
      'Added to your trial list'
    );
  })
);

router.delete(
  '/list/items/:itemId',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const sessionToken = req.headers['x-store-session'] || req.query.sessionToken;
    const owner = await resolveOwner({ user: req.user, sessionToken });
    if (!owner) throw new NotFoundError('Trial list not found');

    const item = await prisma.trialListItem.findUnique({
      where: { id: req.params.itemId },
      include: { trialList: true }
    });
    if (!item) throw new NotFoundError('Trial list item not found');

    const ownsItem =
      (owner.customerId && item.trialList.customerId === owner.customerId) ||
      (owner.storeSessionId && item.trialList.storeSessionId === owner.storeSessionId);
    if (!ownsItem) {
      throw new BadRequestError('Cannot modify another customer trial list');
    }

    await prisma.trialListItem.delete({ where: { id: item.id } });
    const updatedList = await getOrCreateActiveTrialList(owner);
    return sendSuccess(res, updatedList, 'Removed from trial list');
  })
);

// Submit Trial Request -> notifies staff in real-time via Socket.IO; NEVER deducts inventory!
router.post(
  '/submit',
  optionalAuth,
  validate(submitTrialSchema),
  asyncHandler(async (req, res) => {
    const sessionToken = req.headers['x-store-session'] || req.body.sessionToken;
    const owner = await resolveOwner({ user: req.user, sessionToken });
    if (!owner) {
      throw new BadRequestError('Active trial list session not found');
    }

    const activeList = await getOrCreateActiveTrialList(owner);
    if (!activeList.items || activeList.items.length === 0) {
      throw new BadRequestError('Add at least one outfit to your trial list before requesting a trial room');
    }

    const customerName =
      req.body.customerName || req.user?.customer?.fullName || 'Walk-in Guest';
    const customerPhone =
      req.body.customerPhone || req.user?.customer?.phone || 'In-Store Guest';

    const booking = await prisma.$transaction(async (tx) => {
      await tx.trialList.update({
        where: { id: activeList.id },
        data: { status: 'SUBMITTED' }
      });

      return tx.trialBooking.create({
        data: {
          bookingCode: generateCode('TRL'),
          trialListId: activeList.id,
          customerId: owner.customerId || null,
          customerName,
          customerPhone,
          status: 'REQUESTED',
          notes: req.body.notes || null
        },
        include: {
          trialList: {
            include: {
              items: {
                include: {
                  product: { include: { images: { take: 1 }, brand: true } },
                  variant: true
                }
              }
            }
          }
        }
      });
    });

    emitStaffEvent('trial:new-request', booking);
    return sendCreated(res, booking, 'Trial request submitted! A stylist will allocate your trial room shortly.');
  })
);

// ============================================================
// STAFF / ADMIN TRIAL DESK & ROOM MANAGEMENT
// ============================================================

router.get(
  '/rooms',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (_req, res) => {
    const rooms = await prisma.trialRoom.findMany({
      include: {
        bookings: {
          where: { status: { in: ['ASSIGNED', 'IN_TRIAL'] } },
          take: 1,
          orderBy: { assignedAt: 'desc' }
        }
      },
      orderBy: { roomNumber: 'asc' }
    });
    return sendSuccess(res, rooms);
  })
);

router.post(
  '/rooms',
  authenticate,
  authorize('ADMIN'),
  validate(createRoomSchema),
  asyncHandler(async (req, res) => {
    const room = await prisma.trialRoom.create({ data: req.body });
    return sendCreated(res, room, 'Trial room created');
  })
);

router.get(
  '/bookings',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (req, res) => {
    const status = req.query.status || undefined;
    const bookings = await prisma.trialBooking.findMany({
      where: status ? { status: String(status) } : {},
      include: {
        trialRoom: true,
        assignedStaff: { select: { id: true, fullName: true } },
        customer: { select: { id: true, fullName: true, phone: true } },
        trialList: {
          include: {
            storeSession: { select: { sessionToken: true } },
            items: {
              include: {
                product: { include: { images: { take: 1 }, brand: true } },
                variant: { include: { inventory: true } }
              }
            }
          }
        }
      },
      orderBy: { requestedAt: 'desc' },
      take: 60
    });
    return sendSuccess(res, bookings);
  })
);

router.post(
  '/bookings/:id/assign',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate(assignTrialSchema),
  asyncHandler(async (req, res) => {
    const booking = await prisma.trialBooking.findUnique({
      where: { id: req.params.id },
      include: {
        customer: true,
        trialList: { include: { storeSession: true } }
      }
    });
    if (!booking) throw new NotFoundError('Trial booking not found');

    const room = await prisma.trialRoom.findUnique({ where: { id: req.body.trialRoomId } });
    if (!room) throw new NotFoundError('Trial room not found');

    const staffId = req.body.assignedStaffId || req.user.employee?.id || null;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.trialRoom.update({
        where: { id: room.id },
        data: { status: 'OCCUPIED' }
      });

      return tx.trialBooking.update({
        where: { id: booking.id },
        data: {
          trialRoomId: room.id,
          assignedStaffId: staffId,
          status: 'ASSIGNED',
          assignedAt: new Date(),
          notes: req.body.notes ?? booking.notes
        },
        include: {
          trialRoom: true,
          assignedStaff: { select: { id: true, fullName: true } },
          trialList: {
            include: {
              items: {
                include: { product: true, variant: true }
              }
            }
          }
        }
      });
    });

    emitTrialEvent(
      updated.id,
      booking.trialList?.storeSession?.sessionToken,
      booking.customer?.userId,
      'trial:updated',
      updated
    );

    return sendSuccess(res, updated, `Allocated ${room.name}`);
  })
);

router.patch(
  '/bookings/:id/status',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  validate(z.object({ status: z.enum(['IN_TRIAL', 'COMPLETED', 'CANCELLED']) })),
  asyncHandler(async (req, res) => {
    const booking = await prisma.trialBooking.findUnique({
      where: { id: req.params.id },
      include: {
        customer: true,
        trialList: { include: { storeSession: true } }
      }
    });
    if (!booking) throw new NotFoundError('Trial booking not found');

    const updated = await prisma.$transaction(async (tx) => {
      const data = { status: req.body.status };
      if (req.body.status === 'IN_TRIAL') data.startedAt = new Date();
      if (req.body.status === 'COMPLETED' || req.body.status === 'CANCELLED') {
        data.completedAt = new Date();
        if (booking.trialRoomId) {
          await tx.trialRoom.update({
            where: { id: booking.trialRoomId },
            data: { status: 'AVAILABLE' }
          });
        }
      }

      return tx.trialBooking.update({
        where: { id: booking.id },
        data,
        include: {
          trialRoom: true,
          assignedStaff: { select: { id: true, fullName: true } },
          trialList: {
            include: {
              items: { include: { product: true, variant: true } }
            }
          }
        }
      });
    });

    emitTrialEvent(
      updated.id,
      booking.trialList?.storeSession?.sessionToken,
      booking.customer?.userId,
      'trial:updated',
      updated
    );

    return sendSuccess(res, updated, `Trial status updated to ${req.body.status}`);
  })
);

module.exports = router;
