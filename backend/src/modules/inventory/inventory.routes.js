const express = require('express');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendCreated, sendPaginated, sendSuccess } = require('../../utils/response');
const { BadRequestError, NotFoundError } = require('../../utils/errors');
const { generateCode } = require('../../utils/crypto');
const { recordAuditLog } = require('../../utils/audit');

const router = express.Router();

const supplierSchema = z.object({
  name: z.string().trim().min(2).max(120),
  contactPerson: z.string().trim().max(100).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal('')),
  gstin: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  isActive: z.boolean().default(true)
});

const receiptSchema = z.object({
  supplierId: z.string().uuid(),
  notes: z.string().max(400).optional().nullable(),
  items: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        quantity: z.coerce.number().int().positive(),
        unitCost: z.coerce.number().min(0)
      })
    )
    .min(1)
});

const adjustmentSchema = z.object({
  variantId: z.string().uuid(),
  quantityDelta: z.coerce.number().int().refine((v) => v !== 0, 'Adjustment delta cannot be 0'),
  reason: z.string().trim().min(3).max(300),
  location: z.enum(['SHOP_FLOOR', 'BACKROOM']).default('SHOP_FLOOR')
});

const transferSchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.coerce.number().int().positive(),
  direction: z.enum(['BACKROOM_TO_FLOOR', 'FLOOR_TO_BACKROOM']),
  notes: z.string().max(300).optional()
});

router.use(authenticate);

// Get current inventory & valuation
router.get(
  '/',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (req, res) => {
    const status = req.query.status; // LOW_STOCK | OUT_OF_STOCK | IN_STOCK
    const q = req.query.q ? String(req.query.q).trim() : '';

    const where = {};
    if (q) {
      where.variant = {
        OR: [
          { sku: { contains: q, mode: 'insensitive' } },
          { barcode: { contains: q, mode: 'insensitive' } },
          { color: { contains: q, mode: 'insensitive' } },
          { product: { name: { contains: q, mode: 'insensitive' } } }
        ]
      };
    }

    const records = await prisma.inventory.findMany({
      where,
      include: {
        variant: {
          include: {
            product: {
              include: { category: true, brand: true }
            }
          }
        }
      },
      orderBy: { quantity: 'asc' }
    });

    const formatted = records
      .map((inv) => {
        const costPrice = Number(inv.variant.costPrice);
        const retailPrice = Number(inv.variant.price);
        const stockState =
          inv.quantity === 0
            ? 'OUT_OF_STOCK'
            : inv.quantity <= inv.minStockThreshold
            ? 'LOW_STOCK'
            : 'IN_STOCK';
        return {
          ...inv,
          stockState,
          costValuation: Number((inv.quantity * costPrice).toFixed(2)),
          retailValuation: Number((inv.quantity * retailPrice).toFixed(2)),
          variant: {
            ...inv.variant,
            price: retailPrice,
            costPrice
          }
        };
      })
      .filter((item) => (!status ? true : item.stockState === status));

    const summary = formatted.reduce(
      (acc, item) => {
        acc.totalUnits += item.quantity;
        acc.totalCostValuation += item.costValuation;
        acc.totalRetailValuation += item.retailValuation;
        if (item.stockState === 'LOW_STOCK') acc.lowStockCount += 1;
        if (item.stockState === 'OUT_OF_STOCK') acc.outOfStockCount += 1;
        return acc;
      },
      {
        totalVariants: formatted.length,
        totalUnits: 0,
        totalCostValuation: 0,
        totalRetailValuation: 0,
        lowStockCount: 0,
        outOfStockCount: 0
      }
    );

    summary.totalCostValuation = Number(summary.totalCostValuation.toFixed(2));
    summary.totalRetailValuation = Number(summary.totalRetailValuation.toFixed(2));

    return sendSuccess(res, { items: formatted, summary });
  })
);

// Suppliers CRUD
router.get(
  '/suppliers',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (_req, res) => {
    const suppliers = await prisma.supplier.findMany({
      include: { _count: { select: { stockReceipts: true } } },
      orderBy: { name: 'asc' }
    });
    return sendSuccess(res, suppliers);
  })
);

router.post(
  '/suppliers',
  authorize('ADMIN'),
  validate(supplierSchema),
  asyncHandler(async (req, res) => {
    const supplier = await prisma.supplier.create({
      data: {
        ...req.body,
        email: req.body.email || null
      }
    });
    return sendCreated(res, supplier, 'Supplier created');
  })
);

router.put(
  '/suppliers/:id',
  authorize('ADMIN'),
  validate(supplierSchema.partial()),
  asyncHandler(async (req, res) => {
    const supplier = await prisma.supplier.update({
      where: { id: req.params.id },
      data: {
        ...req.body,
        ...(req.body.email === '' ? { email: null } : {})
      }
    });
    return sendSuccess(res, supplier, 'Supplier updated');
  })
);

// Stock Receipts
router.get(
  '/receipts',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (_req, res) => {
    const receipts = await prisma.stockReceipt.findMany({
      include: {
        supplier: true,
        receivedBy: { select: { id: true, email: true } },
        items: {
          include: {
            variant: { include: { product: { select: { id: true, name: true } } } }
          }
        }
      },
      orderBy: { receivedAt: 'desc' },
      take: 50
    });
    return sendSuccess(res, receipts);
  })
);

router.post(
  '/receipts',
  authorize('ADMIN'),
  validate(receiptSchema),
  asyncHandler(async (req, res) => {
    const receipt = await prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({ where: { id: req.body.supplierId } });
      if (!supplier) throw new NotFoundError('Supplier not found');

      let totalCost = 0;
      const itemsToCreate = [];

      for (const item of req.body.items) {
        const rows = await tx.$queryRaw`
          SELECT id, quantity, backroom_qty FROM inventory WHERE variant_id = ${item.variantId}::uuid FOR UPDATE
        `;
        if (!rows || rows.length === 0) {
          throw new NotFoundError(`Inventory record missing for variant ${item.variantId}`);
        }

        const current = rows[0];
        const newQty = Number(current.quantity) + item.quantity;
        const newBackroom = Number(current.backroom_qty) + item.quantity;

        await tx.inventory.update({
          where: { variantId: item.variantId },
          data: {
            quantity: newQty,
            backroomQty: newBackroom
          }
        });

        await tx.productVariant.update({
          where: { id: item.variantId },
          data: { costPrice: item.unitCost }
        });

        const lineCost = Number((item.quantity * item.unitCost).toFixed(2));
        totalCost += lineCost;

        itemsToCreate.push({
          variantId: item.variantId,
          quantity: item.quantity,
          unitCost: item.unitCost,
          totalCost: lineCost
        });

        await tx.stockMovement.create({
          data: {
            variantId: item.variantId,
            type: 'STOCK_IN',
            quantityDelta: item.quantity,
            previousQty: Number(current.quantity),
            newQty,
            reason: `Stock receipt from ${supplier.name}`,
            referenceType: 'STOCK_RECEIPT',
            performedById: req.user.id
          }
        });
      }

      const createdReceipt = await tx.stockReceipt.create({
        data: {
          receiptNumber: generateCode('REC'),
          supplierId: supplier.id,
          receivedById: req.user.id,
          totalCost: Number(totalCost.toFixed(2)),
          notes: req.body.notes || null,
          items: { create: itemsToCreate }
        },
        include: {
          supplier: true,
          items: { include: { variant: { include: { product: true } } } }
        }
      });

      await recordAuditLog(
        {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'STOCK_RECEIPT_CREATED',
          entityType: 'StockReceipt',
          entityId: createdReceipt.id,
          summary: `Recorded receipt ${createdReceipt.receiptNumber} (${itemsToCreate.length} lines, ₹${totalCost.toFixed(2)})`,
          ipAddress: req.ip
        },
        tx
      );

      return createdReceipt;
    });

    return sendCreated(res, receipt, 'Stock receipt recorded');
  })
);

// Stock Adjustments
router.post(
  '/adjustments',
  authorize('ADMIN'),
  validate(adjustmentSchema),
  asyncHandler(async (req, res) => {
    const updated = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT id, quantity, shop_floor_qty, backroom_qty
        FROM inventory
        WHERE variant_id = ${req.body.variantId}::uuid
        FOR UPDATE
      `;
      if (!rows || rows.length === 0) {
        throw new NotFoundError('Inventory record not found');
      }

      const current = rows[0];
      const previousQty = Number(current.quantity);
      const newQty = previousQty + req.body.quantityDelta;
      if (newQty < 0) {
        throw new BadRequestError(`Adjustment would result in negative stock (${newQty})`);
      }

      let shopFloorQty = Number(current.shop_floor_qty);
      let backroomQty = Number(current.backroom_qty);
      if (req.body.location === 'SHOP_FLOOR') {
        shopFloorQty = Math.max(0, shopFloorQty + req.body.quantityDelta);
        if (shopFloorQty + backroomQty !== newQty) {
          backroomQty = Math.max(0, newQty - shopFloorQty);
        }
      } else {
        backroomQty = Math.max(0, backroomQty + req.body.quantityDelta);
        if (shopFloorQty + backroomQty !== newQty) {
          shopFloorQty = Math.max(0, newQty - backroomQty);
        }
      }

      const inv = await tx.inventory.update({
        where: { variantId: req.body.variantId },
        data: { quantity: newQty, shopFloorQty, backroomQty }
      });

      await tx.stockMovement.create({
        data: {
          variantId: req.body.variantId,
          type: 'ADJUSTMENT',
          quantityDelta: req.body.quantityDelta,
          previousQty,
          newQty,
          reason: req.body.reason,
          referenceType: 'MANUAL_ADJUSTMENT',
          performedById: req.user.id
        }
      });

      await recordAuditLog(
        {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'STOCK_ADJUSTED',
          entityType: 'Inventory',
          entityId: inv.id,
          summary: `Adjusted stock by ${req.body.quantityDelta} (${previousQty} -> ${newQty}): ${req.body.reason}`,
          ipAddress: req.ip
        },
        tx
      );

      return inv;
    });

    return sendSuccess(res, updated, 'Stock adjusted successfully');
  })
);

// Internal Stock Transfer (Backroom <-> Shop Floor)
router.post(
  '/transfers',
  authorize('ADMIN', 'STAFF'),
  validate(transferSchema),
  asyncHandler(async (req, res) => {
    const updated = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT id, quantity, shop_floor_qty, backroom_qty
        FROM inventory
        WHERE variant_id = ${req.body.variantId}::uuid
        FOR UPDATE
      `;
      if (!rows || rows.length === 0) throw new NotFoundError('Inventory record not found');

      const cur = rows[0];
      let shopFloorQty = Number(cur.shop_floor_qty);
      let backroomQty = Number(cur.backroom_qty);

      if (req.body.direction === 'BACKROOM_TO_FLOOR') {
        if (backroomQty < req.body.quantity) {
          throw new BadRequestError(`Only ${backroomQty} units available in backroom`);
        }
        backroomQty -= req.body.quantity;
        shopFloorQty += req.body.quantity;
      } else {
        if (shopFloorQty < req.body.quantity) {
          throw new BadRequestError(`Only ${shopFloorQty} units available on shop floor`);
        }
        shopFloorQty -= req.body.quantity;
        backroomQty += req.body.quantity;
      }

      const inv = await tx.inventory.update({
        where: { variantId: req.body.variantId },
        data: { shopFloorQty, backroomQty }
      });

      await tx.stockMovement.create({
        data: {
          variantId: req.body.variantId,
          type: 'TRANSFER',
          quantityDelta: 0,
          previousQty: Number(cur.quantity),
          newQty: Number(cur.quantity),
          reason: `${req.body.direction} (${req.body.quantity} units)${req.body.notes ? ` - ${req.body.notes}` : ''}`,
          referenceType: 'STORE_TRANSFER',
          performedById: req.user.id
        }
      });

      return inv;
    });

    return sendSuccess(res, updated, 'Stock transfer recorded');
  })
);

// Stock Movements History
router.get(
  '/movements',
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 30)));
    const variantId = req.query.variantId || undefined;
    const type = req.query.type || undefined;

    const where = {
      ...(variantId ? { variantId: String(variantId) } : {}),
      ...(type ? { type: String(type) } : {})
    };

    const [items, total] = await Promise.all([
      prisma.stockMovement.findMany({
        where,
        include: {
          variant: { include: { product: { select: { id: true, name: true } } } },
          performedBy: { select: { id: true, email: true, role: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit
      }),
      prisma.stockMovement.count({ where })
    ]);

    return sendPaginated(res, items, total, page, limit);
  })
);

module.exports = router;
