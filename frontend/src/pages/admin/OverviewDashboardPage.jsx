import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import {
  IndianRupee,
  Users,
  ShoppingBag,
  AlertTriangle,
  Award,
  MessageSquare,
  Sparkles,
  ArrowRight
} from 'lucide-react';
import api from '@/services/api';
import { formatCurrency, formatDateTime } from '@/utils/format';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Modal';

export function OverviewDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/analytics/dashboard')
      .then((res) => setData(res.data.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  const { kpis, salesChart, categoryPerformance, recentTransactions, lowStockAlerts } = data;

  const statCards = [
    {
      label: "Today's Revenue",
      value: formatCurrency(kpis.todayRevenue),
      sub: `${kpis.todaySalesCount} physical bills today`,
      icon: IndianRupee
    },
    {
      label: 'Monthly Revenue',
      value: formatCurrency(kpis.monthlyRevenue),
      sub: `${kpis.monthlySalesCount} bills this month`,
      icon: IndianRupee
    },
    {
      label: 'Total Store Sales',
      value: formatCurrency(kpis.totalSalesRevenue),
      sub: `${kpis.totalSalesCount} cumulative bills`,
      icon: ShoppingBag
    },
    {
      label: 'Customers & Members',
      value: `${kpis.customerCount} / ${kpis.loyaltyMembersCount}`,
      sub: 'Total profiles / Loyalty enrolled',
      icon: Users
    },
    {
      label: 'Active Products',
      value: kpis.productCount,
      sub: `${kpis.lowStockCount} low stock • ${kpis.outOfStockCount} out`,
      icon: AlertTriangle,
      warn: kpis.lowStockCount + kpis.outOfStockCount > 0
    },
    {
      label: 'Loyalty Points',
      value: `${kpis.pointsIssued} / ${kpis.pointsRedeemed}`,
      sub: 'Issued vs Redeemed',
      icon: Award
    },
    {
      label: 'WhatsApp Threads',
      value: kpis.whatsappConversations,
      sub: 'Active & archived chats',
      icon: MessageSquare
    },
    {
      label: 'AI Resolution Rate',
      value: `${kpis.aiResolutionRate}%`,
      sub: 'Resolved without handover',
      icon: Sparkles
    }
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#18181B]">Store Operations Overview</h1>
          <p className="text-sm text-[#71717A]">Real-time physical sales, inventory alerts, loyalty &amp; WhatsApp AI metrics</p>
        </div>
        <div className="flex gap-2">
          <Link to="/admin/pos">
            <Button variant="gold">Launch Physical POS</Button>
          </Link>
          <Link to="/admin/trials">
            <Button variant="outline">Trial Room Queue</Button>
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label}>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                    {card.label}
                  </span>
                  <div className={`rounded-lg p-2 ${card.warn ? 'bg-amber-50 text-amber-700' : 'bg-[#FAF8F5] text-[#C5A059]'}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums text-[#18181B]">{card.value}</p>
                <p className="mt-0.5 text-xs text-[#71717A]">{card.sub}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Interactive Recharts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>14-Day In-Store Revenue Trend</CardTitle>
            <CardDescription>Daily physical counter sales (₹)</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={salesChart}>
                <defs>
                  <linearGradient id="goldArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#C5A059" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#C5A059" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => formatCurrency(v)} />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#18181B"
                  strokeWidth={2}
                  fill="url(#goldArea)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Category Performance</CardTitle>
            <CardDescription>Net sales revenue by apparel department</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" />
                <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => formatCurrency(v)} />
                <Bar dataKey="revenue" fill="#C5A059" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Recent Transactions & Low Stock */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Physical POS Bills</CardTitle>
              <CardDescription>Latest counter checkouts</CardDescription>
            </div>
            <Link to="/admin/pos" className="text-xs font-semibold text-[#8A6824] hover:underline flex items-center gap-1">
              All Bills <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E5E0D5] text-xs uppercase text-[#71717A]">
                  <tr>
                    <th className="py-2 pr-3">Invoice</th>
                    <th className="py-2 pr-3">Customer</th>
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {recentTransactions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs font-semibold">{s.invoiceNumber}</td>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium">{s.customer?.fullName || 'Walk-in'}</p>
                        <p className="text-[11px] text-[#71717A]">{formatDateTime(s.soldAt)}</p>
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        {(s.payments || []).map((p) => p.method).join(' + ')}
                      </td>
                      <td className="py-2.5 text-right font-bold tabular-nums">{formatCurrency(s.grandTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Low Stock Alerts</CardTitle>
              <CardDescription>Variants at or below threshold</CardDescription>
            </div>
            <Link to="/admin/inventory" className="text-xs font-semibold text-[#8A6824] hover:underline">
              Restock →
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {lowStockAlerts.length === 0 ? (
              <p className="text-sm text-[#71717A]">All variants are well stocked.</p>
            ) : (
              lowStockAlerts.map((item) => (
                <div key={item.variantId} className="flex items-center justify-between rounded-lg border border-[#EFECE6] p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{item.productName}</p>
                    <p className="text-xs text-[#71717A]">
                      {item.sku} • {item.size} / {item.color}
                    </p>
                  </div>
                  <Badge variant="warning">{item.quantity} left</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
