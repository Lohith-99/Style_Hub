const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendCreated, sendPaginated, sendSuccess } = require('../../utils/response');
const { BadRequestError, NotFoundError } = require('../../utils/errors');
const { uploadProductImage } = require('../../services/storage.service');
const { recordAuditLog } = require('../../utils/audit');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

function toSlug(val) {
  return String(val)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const variantInputSchema = z.object({
  id: z.string().uuid().optional(),
  sku: z.string().trim().min(2).max(60),
  barcode: z.string().trim().min(3).max(60),
  size: z.string().trim().min(1).max(20),
  color: z.string().trim().min(1).max(40),
  colorHex: z.string().trim().max(20).optional().nullable(),
  price: z.coerce.number().positive(),
  costPrice: z.coerce.number().min(0).default(0),
  initialStock: z.coerce.number().int().min(0).optional(),
  minStockThreshold: z.coerce.number().int().min(0).default(5),
  isActive: z.boolean().default(true)
});

const imageInputSchema = z.object({
  url: z.string().min(1),
  publicId: z.string().optional().nullable(),
  altText: z.string().optional().nullable(),
  isPrimary: z.boolean().default(false),
  sortOrder: z.coerce.number().int().default(0)
});

const createProductSchema = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z.string().trim().optional(),
  skuPrefix: z.string().trim().min(2).max(40),
  description: z.string().trim().min(5).max(3000),
  categoryId: z.string().uuid(),
  brandId: z.string().uuid(),
  gender: z.enum(['MEN', 'WOMEN', 'KIDS', 'UNISEX']).default('UNISEX'),
  collectionType: z
    .enum(['NEW_ARRIVAL', 'ETHNIC', 'WESTERN', 'FEATURED', 'CASUAL', 'FORMAL', 'ACCESSORIES'])
    .default('CASUAL'),
  basePrice: z.coerce.number().positive(),
  gstRate: z.coerce.number().min(0).max(28).optional().nullable(),
  tags: z.array(z.string().trim()).default([]),
  isFeatured: z.boolean().default(false),
  isNewArrival: z.boolean().default(false),
  isActive: z.boolean().default(true),
  variants: z.array(variantInputSchema).min(1, 'At least one size/color variant is required'),
  images: z.array(imageInputSchema).default([])
});

const updateProductSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().min(5).max(3000).optional(),
  categoryId: z.string().uuid().optional(),
  brandId: z.string().uuid().optional(),
  gender: z.enum(['MEN', 'WOMEN', 'KIDS', 'UNISEX']).optional(),
  collectionType: z
    .enum(['NEW_ARRIVAL', 'ETHNIC', 'WESTERN', 'FEATURED', 'CASUAL', 'FORMAL', 'ACCESSORIES'])
    .optional(),
  basePrice: z.coerce.number().positive().optional(),
  gstRate: z.coerce.number().min(0).max(28).optional().nullable(),
  tags: z.array(z.string().trim()).optional(),
  isFeatured: z.boolean().optional(),
  isNewArrival: z.boolean().optional(),
  isActive: z.boolean().optional(),
  variants: z.array(variantInputSchema).optional(),
  images: z.array(imageInputSchema).optional()
});

function formatProduct(product) {
  const totalStock = (product.variants || []).reduce(
    (sum, v) => sum + (v.inventory ? v.inventory.quantity : 0),
    0
  );
  const availableColors = Array.from(
    new Map(
      (product.variants || [])
        .filter((v) => v.isActive)
        .map((v) => [v.color, { name: v.color, hex: v.colorHex || '#18181B' }])
    ).values()
  );
  const availableSizes = Array.from(
    new Set((product.variants || []).filter((v) => v.isActive).map((v) => v.size))
  );

  return {
    ...product,
    basePrice: Number(product.basePrice),
    gstRate: product.gstRate !== null ? Number(product.gstRate) : null,
    totalStock,
    inStock: totalStock > 0,
    availableColors,
    availableSizes,
    variants: (product.variants || []).map((v) => ({
      ...v,
      price: Number(v.price),
      costPrice: Number(v.costPrice),
      stockQty: v.inventory ? v.inventory.quantity : 0,
      shopFloorQty: v.inventory ? v.inventory.shopFloorQty : 0,
      backroomQty: v.inventory ? v.inventory.backroomQty : 0,
      minStockThreshold: v.inventory ? v.inventory.minStockThreshold : 5
    }))
  };
}

// Public & Authenticated Product Search/Listing
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 24)));
    const {
      q,
      category,
      categoryId,
      brand,
      brandId,
      gender,
      collectionType,
      size,
      color,
      minPrice,
      maxPrice,
      inStock,
      newArrivals,
      featured,
      includeInactive
    } = req.query;

    const where = {};

    if (includeInactive !== 'true') {
      where.isActive = true;
      where.archivedAt = null;
    }

    if (q) {
      const term = String(q).trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { skuPrefix: { contains: term, mode: 'insensitive' } },
        { tags: { has: term.toLowerCase() } },
        { brand: { name: { contains: term, mode: 'insensitive' } } },
        { category: { name: { contains: term, mode: 'insensitive' } } },
        { variants: { some: { sku: { contains: term, mode: 'insensitive' } } } },
        { variants: { some: { barcode: { equals: term } } } }
      ];
    }

    if (categoryId) where.categoryId = String(categoryId);
    if (category) {
      where.category = {
        OR: [
          { slug: { equals: String(category), mode: 'insensitive' } },
          { name: { contains: String(category), mode: 'insensitive' } }
        ]
      };
    }

    if (brandId) where.brandId = String(brandId);
    if (brand) {
      where.brand = {
        OR: [
          { slug: { equals: String(brand), mode: 'insensitive' } },
          { name: { contains: String(brand), mode: 'insensitive' } }
        ]
      };
    }

    if (gender) where.gender = String(gender).toUpperCase();
    if (collectionType) where.collectionType = String(collectionType).toUpperCase();
    if (newArrivals === 'true') where.isNewArrival = true;
    if (featured === 'true') where.isFeatured = true;

    if (minPrice || maxPrice) {
      where.basePrice = {};
      if (minPrice) where.basePrice.gte = Number(minPrice);
      if (maxPrice) where.basePrice.lte = Number(maxPrice);
    }

    const variantFilter = {};
    if (size) variantFilter.size = { equals: String(size), mode: 'insensitive' };
    if (color) variantFilter.color = { contains: String(color), mode: 'insensitive' };
    if (inStock === 'true') {
      variantFilter.inventory = { quantity: { gt: 0 } };
    }

    if (Object.keys(variantFilter).length > 0) {
      where.variants = { some: variantFilter };
    }

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          category: true,
          brand: true,
          images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
          variants: {
            include: { inventory: true },
            orderBy: [{ size: 'asc' }, { color: 'asc' }]
          }
        },
        orderBy: [{ isFeatured: 'desc' }, { isNewArrival: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit
      }),
      prisma.product.count({ where })
    ]);

    return sendPaginated(
      res,
      products.map(formatProduct),
      total,
      page,
      limit
    );
  })
);

// Fast POS Barcode Lookup
router.get(
  '/barcode/:barcode',
  authenticate,
  authorize('ADMIN', 'STAFF'),
  asyncHandler(async (req, res) => {
    const code = String(req.params.barcode).trim();
    const variant = await prisma.productVariant.findFirst({
      where: {
        OR: [{ barcode: code }, { sku: { equals: code, mode: 'insensitive' } }],
        isActive: true
      },
      include: {
        inventory: true,
        product: {
          include: {
            category: true,
            brand: true,
            images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1 }
          }
        }
      }
    });

    if (!variant) {
      throw new NotFoundError(`No variant found matching barcode or SKU "${code}"`);
    }

    return sendSuccess(res, {
      ...variant,
      price: Number(variant.price),
      costPrice: Number(variant.costPrice),
      stockQty: variant.inventory ? variant.inventory.quantity : 0
    });
  })
);

// Single Product Details
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const product = await prisma.product.findFirst({
      where: {
        OR: [{ id: req.params.id }, { slug: req.params.id }]
      },
      include: {
        category: true,
        brand: true,
        images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
        variants: {
          include: { inventory: true },
          orderBy: [{ size: 'asc' }, { color: 'asc' }]
        }
      }
    });

    if (!product) throw new NotFoundError('Product not found');
    return sendSuccess(res, formatProduct(product));
  })
);

// Upload Product Image (Cloudinary or local fallback)
router.post(
  '/upload-image',
  authenticate,
  authorize('ADMIN'),
  upload.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new BadRequestError('Image file is required');
    }
    const uploaded = await uploadProductImage(req.file);
    return sendCreated(res, uploaded, 'Image uploaded');
  })
);

// Create Product (Admin only)
router.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate(createProductSchema),
  asyncHandler(async (req, res) => {
    const slugBase = req.body.slug ? toSlug(req.body.slug) : toSlug(req.body.name);
    const slug = `${slugBase}-${Date.now().toString(36)}`;

    const created = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          name: req.body.name,
          slug,
          skuPrefix: req.body.skuPrefix.toUpperCase(),
          description: req.body.description,
          categoryId: req.body.categoryId,
          brandId: req.body.brandId,
          gender: req.body.gender,
          collectionType: req.body.collectionType,
          basePrice: req.body.basePrice,
          gstRate: req.body.gstRate ?? null,
          tags: req.body.tags.map((t) => t.toLowerCase()),
          isFeatured: req.body.isFeatured,
          isNewArrival: req.body.isNewArrival,
          isActive: req.body.isActive
        }
      });

      if (req.body.images.length > 0) {
        await tx.productImage.createMany({
          data: req.body.images.map((img, idx) => ({
            productId: product.id,
            url: img.url,
            publicId: img.publicId || null,
            altText: img.altText || product.name,
            isPrimary: idx === 0 ? true : Boolean(img.isPrimary),
            sortOrder: img.sortOrder ?? idx
          }))
        });
      }

      for (const v of req.body.variants) {
        const variant = await tx.productVariant.create({
          data: {
            productId: product.id,
            sku: v.sku.toUpperCase(),
            barcode: v.barcode,
            size: v.size.toUpperCase(),
            color: v.color,
            colorHex: v.colorHex || '#18181B',
            price: v.price,
            costPrice: v.costPrice,
            isActive: v.isActive
          }
        });

        const initialQty = v.initialStock ?? 0;
        await tx.inventory.create({
          data: {
            variantId: variant.id,
            quantity: initialQty,
            shopFloorQty: initialQty,
            backroomQty: 0,
            minStockThreshold: v.minStockThreshold ?? 5
          }
        });

        if (initialQty > 0) {
          await tx.stockMovement.create({
            data: {
              variantId: variant.id,
              type: 'STOCK_IN',
              quantityDelta: initialQty,
              previousQty: 0,
              newQty: initialQty,
              reason: 'Initial opening stock on product creation',
              referenceType: 'PRODUCT_CREATE',
              referenceId: product.id,
              performedById: req.user.id
            }
          });
        }
      }

      await recordAuditLog(
        {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'PRODUCT_CREATED',
          entityType: 'Product',
          entityId: product.id,
          summary: `Created product "${product.name}" with ${req.body.variants.length} variant(s)`,
          ipAddress: req.ip
        },
        tx
      );

      return tx.product.findUnique({
        where: { id: product.id },
        include: {
          category: true,
          brand: true,
          images: true,
          variants: { include: { inventory: true } }
        }
      });
    });

    return sendCreated(res, formatProduct(created), 'Product created successfully');
  })
);

// Update Product (Admin only)
router.put(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  validate(updateProductSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: { variants: true }
    });
    if (!existing) throw new NotFoundError('Product not found');

    const updated = await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id: existing.id },
        data: {
          ...(req.body.name !== undefined ? { name: req.body.name } : {}),
          ...(req.body.description !== undefined ? { description: req.body.description } : {}),
          ...(req.body.categoryId !== undefined ? { categoryId: req.body.categoryId } : {}),
          ...(req.body.brandId !== undefined ? { brandId: req.body.brandId } : {}),
          ...(req.body.gender !== undefined ? { gender: req.body.gender } : {}),
          ...(req.body.collectionType !== undefined ? { collectionType: req.body.collectionType } : {}),
          ...(req.body.basePrice !== undefined ? { basePrice: req.body.basePrice } : {}),
          ...(req.body.gstRate !== undefined ? { gstRate: req.body.gstRate } : {}),
          ...(req.body.tags !== undefined ? { tags: req.body.tags.map((t) => t.toLowerCase()) } : {}),
          ...(req.body.isFeatured !== undefined ? { isFeatured: req.body.isFeatured } : {}),
          ...(req.body.isNewArrival !== undefined ? { isNewArrival: req.body.isNewArrival } : {}),
          ...(req.body.isActive !== undefined
            ? { isActive: req.body.isActive, archivedAt: req.body.isActive ? null : new Date() }
            : {})
        }
      });

      if (req.body.images !== undefined) {
        await tx.productImage.deleteMany({ where: { productId: existing.id } });
        if (req.body.images.length > 0) {
          await tx.productImage.createMany({
            data: req.body.images.map((img, idx) => ({
              productId: existing.id,
              url: img.url,
              publicId: img.publicId || null,
              altText: img.altText || req.body.name || existing.name,
              isPrimary: idx === 0 ? true : Boolean(img.isPrimary),
              sortOrder: img.sortOrder ?? idx
            }))
          });
        }
      }

      if (req.body.variants !== undefined) {
        for (const v of req.body.variants) {
          if (v.id) {
            await tx.productVariant.update({
              where: { id: v.id },
              data: {
                sku: v.sku.toUpperCase(),
                barcode: v.barcode,
                size: v.size.toUpperCase(),
                color: v.color,
                colorHex: v.colorHex || '#18181B',
                price: v.price,
                costPrice: v.costPrice,
                isActive: v.isActive
              }
            });
            if (v.minStockThreshold !== undefined) {
              await tx.inventory.updateMany({
                where: { variantId: v.id },
                data: { minStockThreshold: v.minStockThreshold }
              });
            }
          } else {
            const newVar = await tx.productVariant.create({
              data: {
                productId: existing.id,
                sku: v.sku.toUpperCase(),
                barcode: v.barcode,
                size: v.size.toUpperCase(),
                color: v.color,
                colorHex: v.colorHex || '#18181B',
                price: v.price,
                costPrice: v.costPrice,
                isActive: v.isActive
              }
            });
            const qty = v.initialStock ?? 0;
            await tx.inventory.create({
              data: {
                variantId: newVar.id,
                quantity: qty,
                shopFloorQty: qty,
                backroomQty: 0,
                minStockThreshold: v.minStockThreshold ?? 5
              }
            });
          }
        }
      }

      await recordAuditLog(
        {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'PRODUCT_UPDATED',
          entityType: 'Product',
          entityId: existing.id,
          summary: `Updated product "${req.body.name || existing.name}"`,
          ipAddress: req.ip
        },
        tx
      );

      return tx.product.findUnique({
        where: { id: existing.id },
        include: {
          category: true,
          brand: true,
          images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
          variants: { include: { inventory: true } }
        }
      });
    });

    return sendSuccess(res, formatProduct(updated), 'Product updated successfully');
  })
);

// Archive / Soft-delete Product (Admin only)
router.delete(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req, res) => {
    const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('Product not found');

    const archived = await prisma.$transaction(async (tx) => {
      const prod = await tx.product.update({
        where: { id: existing.id },
        data: { isActive: false, archivedAt: new Date() }
      });

      await recordAuditLog(
        {
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'PRODUCT_ARCHIVED',
          entityType: 'Product',
          entityId: existing.id,
          summary: `Archived product "${existing.name}"`,
          ipAddress: req.ip
        },
        tx
      );

      return prod;
    });

    return sendSuccess(res, archived, 'Product archived successfully');
  })
);

module.exports = router;
module.exports.formatProduct = formatProduct;
