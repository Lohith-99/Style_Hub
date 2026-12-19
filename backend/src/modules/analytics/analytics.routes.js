const express = require('express');
const prisma = require('../../config/prisma');
const asyncHandler = require('../../middleware/asyncHandler');
const { authenticate, authorize } = require('../../middleware/auth');
const { sendSuccess } = require('../../utils/response');

const router = express.Router();

router.use(authenticate, authorize('ADMIN', 'STAFF'));

router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const fourteenDaysAgo = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);

    const [
      salesAll,
      salesToday,
      salesMonth,
      customerCount,
      productCount,
      inventoryRows,
      membershipCount,
      loyaltyAgg,
      waTotal,
      waAiOrClosedNoHandover,
      recentSales,
      recentTwoWeeksSales,
      saleItemsWithCategory
    ] = await Promise.all([
      prisma.sale.aggregate({ _sum: { grandTotal: true }, _count: true }),
      prisma.sale.aggregate({
        where: { soldAt: { gte: startOfToday } },
        _sum: { grandTotal: true },
        _count: true
      }),
      prisma.sale.aggregate({
        where: { soldAt: { gte: startOfMonth } },
        _sum: { grandTotal: true },
        _count: true
      }),
      prisma.customer.count(),
      prisma.product.count({ where: { isActive: true, archivedAt: null } }),
      prisma.inventory.findMany({
        include: { variant: { include: { product: { select: { name: true } } } } }
      }),
      prisma.membership.count(),
      prisma.loyaltyTransaction.groupBy({
        by: ['type'],
        _sum: { pointsDelta: true }
      }),
      prisma.whatsappConversation.count(),
      prisma.whatsappConversation.count({ where: { handoverReason: null } }),
      prisma.sale.findMany({
        include: {
          customer: { select: { fullName: true, phone: true } },
          cashier: { select: { fullName: true } },
          payments: true
        },
        orderBy: { soldAt: 'desc' },
        take: 8
      }),
      prisma.sale.findMany({
        where: { soldAt: { gte: fourteenDaysAgo } },
        select: { soldAt: true, grandTotal: true },
        orderBy: { soldAt: 'asc' }
      }),
      prisma.saleItem.findMany({
        include: {
          variant: { include: { product: { include: { category: true } } } }
        }
      })
    ]);

    const lowStockAlerts = inventoryRows
      .filter((r) => r.quantity > 0 && r.quantity <= r.minStockThreshold)
      .slice(0, 10)
      .map((r) => ({
        variantId: r.variantId,
        sku: r.variant.sku,
        productName: r.variant.product.name,
        size: r.variant.size,
        color: r.variant.color,
        quantity: r.quantity,
        minStockThreshold: r.minStockThreshold
      }));

    const outOfStockCount = inventoryRows.filter((r) => r.quantity === 0).length;
    const lowStockCount = inventoryRows.filter(
      (r) => r.quantity > 0 && r.quantity <= r.minStockThreshold
    ).length;

    const pointsIssued = loyaltyAgg
      .filter((g) => ['EARN', 'ADJUST_ADD', 'BIRTHDAY_BONUS'].includes(g.type))
      .reduce((s, g) => s + Number(g._sum.pointsDelta || 0), 0);
    const pointsRedeemed = loyaltyAgg
      .filter((g) => g.type === 'REDEEM')
      .reduce((s, g) => s + Math.abs(Number(g._sum.pointsDelta || 0)), 0);

    // Daily sales trend for Recharts
    const dailyMap = new Map();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      dailyMap.set(key, { date: key.slice(5), revenue: 0, orders: 0 });
    }
    for (const s of recentTwoWeeksSales) {
      const key = s.soldAt.toISOString().slice(0, 10);
      if (dailyMap.has(key)) {
        const entry = dailyMap.get(key);
        entry.revenue = Number((entry.revenue + Number(s.grandTotal)).toFixed(2));
        entry.orders += 1;
      }
    }

    // Category performance for Recharts
    const catMap = new Map();
    for (const item of saleItemsWithCategory) {
      const catName = item.variant?.product?.category?.name || 'Other';
      const cur = catMap.get(catName) || { category: catName, revenue: 0, units: 0 };
      cur.revenue = Number((cur.revenue + Number(item.lineTotal)).toFixed(2));
      cur.units += item.quantity - item.returnedQty;
      catMap.set(catName, cur);
    }

    return sendSuccess(res, {
      kpis: {
        totalSalesCount: salesAll._count,
        totalSalesRevenue: Number(salesAll._sum.grandTotal || 0),
        todayRevenue: Number(salesToday._sum.grandTotal || 0),
        todaySalesCount: salesToday._count,
        monthlyRevenue: Number(salesMonth._sum.grandTotal || 0),
        monthlySalesCount: salesMonth._count,
        customerCount,
        productCount,
        lowStockCount,
        outOfStockCount,
        loyaltyMembersCount: membershipCount,
        pointsIssued,
        pointsRedeemed,
        whatsappConversations: waTotal,
        aiResolutionRate: waTotal > 0 ? Math.round((waAiOrClosedNoHandover / waTotal) * 100) : 100
      },
      salesChart: Array.from(dailyMap.values()),
      categoryPerformance: Array.from(catMap.values()).sort((a, b) => b.revenue - a.revenue),
      recentTransactions: recentSales,
      lowStockAlerts
    });
  })
);

router.get(
  '/sales',
  asyncHandler(async (_req, res) => {
    const paymentsByMethod = await prisma.payment.groupBy({
      by: ['method'],
      _sum: { amount: true },
      _count: true
    });

    const recentReturns = await prisma.return.findMany({
      include: { sale: { select: { invoiceNumber: true } } },
      orderBy: { createdAt: 'desc' },
      take: 20
    });

    return sendSuccess(res, {
      paymentsByMethod: paymentsByMethod.map((p) => ({
        method: p.method,
        totalAmount: Number(p._sum.amount || 0),
        count: p._count
      })),
      recentReturns
    });
  })
);

router.get(
  '/inventory',
  asyncHandler(async (_req, res) => {
    const items = await prisma.inventory.findMany({
      include: {
        variant: {
          include: {
            product: { include: { category: true } }
          }
        }
      }
    });

    const byCategory = new Map();
    for (const inv of items) {
      const cat = inv.variant.product.category.name;
      const cur = byCategory.get(cat) || { category: cat, units: 0, retailValue: 0, costValue: 0 };
      cur.units += inv.quantity;
      cur.retailValue = Number((cur.retailValue + inv.quantity * Number(inv.variant.price)).toFixed(2));
      cur.costValue = Number((cur.costValue + inv.quantity * Number(inv.variant.costPrice)).toFixed(2));
      byCategory.set(cat, cur);
    }

    return sendSuccess(res, {
      categoryValuation: Array.from(byCategory.values())
    });
  })
);

router.get(
  '/loyalty',
  asyncHandler(async (_req, res) => {
    const [tiers, memberships, topMembers] = await Promise.all([
      prisma.membershipTier.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.membership.groupBy({ by: ['tierId'], _count: true, _sum: { pointsBalance: true } }),
      prisma.membership.findMany({
        include: {
          customer: { select: { fullName: true, phone: true } },
          tier: { select: { code: true, name: true } }
        },
        orderBy: { lifetimeSpend: 'desc' },
        take: 10
      })
    ]);

    const tierMap = new Map(tiers.map((t) => [t.id, t]));
    const tierDistribution = memberships.map((m) => ({
      tier: tierMap.get(m.tierId)?.code || 'UNKNOWN',
      members: m._count,
      totalPoints: Number(m._sum.pointsBalance || 0)
    }));

    return sendSuccess(res, { tierDistribution, topMembers });
  })
);

module.exports = router;
