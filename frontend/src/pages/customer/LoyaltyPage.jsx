import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Award, Gift, RefreshCw, Sparkles, ArrowUpRight, History, CheckCircle2 } from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { formatCurrency, formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Modal';

export function LoyaltyPage() {
  const { isAuthenticated, user } = useAuth();
  const toast = useToast();
  const [tiers, setTiers] = useState([]);
  const [rewards, setRewards] = useState([]);
  const [profile, setProfile] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [redeemingId, setRedeemingId] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, rRes] = await Promise.all([api.get('/loyalty/tiers'), api.get('/loyalty/rewards')]);
      setTiers(tRes.data.data || []);
      setRewards(rRes.data.data || []);

      if (isAuthenticated && user?.customer) {
        const [pRes, txRes] = await Promise.all([
          api.get('/loyalty/profile'),
          api.get('/loyalty/transactions?limit=25')
        ]);
        setProfile(pRes.data.data);
        setTransactions(txRes.data.data || []);
      }
    } catch (_err) {
      // ignore if unauthenticated
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, user?.customer]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRedeem = async (reward) => {
    try {
      setRedeemingId(reward.id);
      const res = await api.post('/loyalty/redeem', {
        rewardId: reward.id,
        idempotencyKey: `web-${reward.id}-${Date.now()}`
      });
      toast.success(`Redeemed! Voucher code: ${res.data.data.voucherCode}`);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not redeem reward'));
    } finally {
      setRedeemingId(null);
    }
  };

  const handleRotateQr = async () => {
    try {
      await api.post('/loyalty/rotate-qr');
      toast.info('Membership QR token refreshed');
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 space-y-6">
        <Skeleton className="h-52 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-10">
      <div className="border-b border-[#E5E0D5] pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8A6824]">
          StyleHub Smart Loyalty
        </p>
        <h1 className="mt-1 font-display text-4xl font-semibold">Membership &amp; Rewards Club</h1>
        <p className="mt-1 text-sm text-[#71717A]">
          Earn points on every physical counter purchase, unlock automatic tier discounts, and redeem exclusive in-store privileges.
        </p>
      </div>

      {/* Authenticated Digital Membership Card */}
      {profile ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-2xl bg-gradient-to-br from-[#18181B] via-[#27272A] to-[#18181B] p-6 text-[#FAF8F5] shadow-xl border border-[#C5A059]/40 flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div>
                <Badge variant="gold">{profile.tier?.code} TIER</Badge>
                <h2 className="mt-3 font-display text-3xl font-bold text-white">{profile.customer?.fullName}</h2>
                <p className="font-mono text-sm text-[#C5A059]">{profile.membershipNumber}</p>
              </div>
              <div className="text-right">
                <p className="text-xs uppercase tracking-widest text-[#A1A1AA]">Available Points</p>
                <p className="text-4xl font-bold tabular-nums text-[#C5A059]">{profile.pointsBalance}</p>
              </div>
            </div>

            <div className="mt-6 space-y-2">
              <div className="flex justify-between text-xs text-[#D4D4D8]">
                <span>Annual Eligible Spend: {formatCurrency(profile.annualEligibleSpend)}</span>
                <span>
                  {profile.nextTier
                    ? `${formatCurrency(profile.nextTier.remainingSpend)} away from ${profile.nextTier.code}`
                    : 'Highest Tier Unlocked'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#C5A059] transition-all"
                  style={{
                    width: profile.nextTier
                      ? `${Math.min(100, (profile.annualEligibleSpend / profile.nextTier.minAnnualSpend) * 100)}%`
                      : '100%'
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-4 pt-2 text-xs text-[#D4D4D8]">
                <span>Counter Discount: <strong className="text-white">{profile.tier?.discountPercent}%</strong></span>
                <span>Earn Rate: <strong className="text-white">{profile.tier?.pointsPer100} pts / ₹100</strong></span>
                <span>Lifetime Spend: <strong className="text-white">{formatCurrency(profile.lifetimeSpend)}</strong></span>
              </div>
            </div>
          </div>

          <Card className="lg:col-span-5">
            <CardContent className="flex flex-col items-center justify-center p-6 text-center">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#8A6824]">
                POS Counter Membership QR
              </p>
              <div className="mt-3 rounded-xl border border-[#E5E0D5] bg-white p-3">
                <QRCodeSVG value={profile.qrToken} size={148} fgColor="#18181B" />
              </div>
              <p className="mt-2 font-mono text-[11px] text-[#71717A]">
                Token: {profile.qrToken.slice(0, 16)}...
              </p>
              <p className="mt-1 text-xs text-[#52525B]">
                Show this QR at the billing desk to apply your tier discount &amp; earn points.
              </p>
              <Button variant="outline" size="sm" className="mt-3" onClick={handleRotateQr}>
                <RefreshCw className="h-3.5 w-3.5" /> Refresh Secure QR
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="border-[#C5A059]/40 bg-[#18181B] text-[#FAF8F5]">
          <CardContent className="flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#C5A059]">
                Join StyleHub Club for Free
              </h2>
              <p className="mt-1 text-sm text-[#D4D4D8]">
                Register to get your instant digital membership QR card, earn points at our physical counter, and unlock Gold &amp; Platinum tier discounts.
              </p>
            </div>
            <div className="flex gap-2">
              <Link to="/register">
                <Button variant="gold">Register Free</Button>
              </Link>
              <Link to="/login">
                <Button variant="outline" className="border-white/25 bg-transparent text-white hover:bg-white/10">
                  Sign In
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Active Vouchers (if customer has redeemed any) */}
      {profile?.redemptions?.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-2xl font-semibold">My Redeemed Vouchers</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {profile.redemptions.map((red) => (
              <Card key={red.id}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-sm">{red.reward?.title}</p>
                    <p className="font-mono text-base font-bold text-[#8A6824]">{red.voucherCode}</p>
                    <p className="text-[11px] text-[#71717A]">{red.pointsSpent} pts spent</p>
                  </div>
                  <Badge variant={red.status === 'APPROVED' ? 'success' : red.status === 'USED' ? 'secondary' : 'danger'}>
                    {red.status}
                  </Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Rewards Catalog */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-semibold">Rewards Catalog</h2>
          <span className="text-xs text-[#71717A]">Redeem vouchers here &amp; present code at POS counter</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {rewards.map((reward) => {
            const canAfford = profile && profile.pointsBalance >= reward.pointsCost;
            return (
              <Card key={reward.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <Badge variant="gold">{reward.pointsCost} pts</Badge>
                    <Badge variant="outline">{reward.minTierCode}+</Badge>
                  </div>
                  <CardTitle className="mt-2 text-base">{reward.title}</CardTitle>
                  <CardDescription>{reward.description}</CardDescription>
                </CardHeader>
                <CardContent>
                  {profile ? (
                    <Button
                      variant={canAfford ? 'default' : 'secondary'}
                      size="sm"
                      className="w-full"
                      disabled={!canAfford || redeemingId === reward.id}
                      onClick={() => handleRedeem(reward)}
                    >
                      <Gift className="h-4 w-4" />
                      {redeemingId === reward.id
                        ? 'Redeeming...'
                        : canAfford
                        ? 'Redeem Reward'
                        : `Need ${reward.pointsCost - profile.pointsBalance} more pts`}
                    </Button>
                  ) : (
                    <Link to="/login">
                      <Button variant="outline" size="sm" className="w-full">Sign in to Redeem</Button>
                    </Link>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Points Ledger History */}
      {profile && (
        <div className="space-y-4">
          <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
            <History className="h-5 w-5 text-[#C5A059]" /> Points Ledger History
          </h2>
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E5E0D5] bg-[#FAF8F5] text-xs uppercase text-[#71717A]">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3 text-right">Points</th>
                    <th className="px-4 py-3 text-right">Balance After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[#71717A]">
                        No loyalty transactions recorded yet. Earn points on your next boutique visit!
                      </td>
                    </tr>
                  ) : (
                    transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="px-4 py-3 text-xs text-[#71717A]">{formatDateTime(tx.createdAt)}</td>
                        <td className="px-4 py-3">
                          <Badge variant={tx.pointsDelta >= 0 ? 'success' : 'warning'}>{tx.type}</Badge>
                        </td>
                        <td className="px-4 py-3">{tx.description}</td>
                        <td className={`px-4 py-3 text-right font-bold tabular-nums ${tx.pointsDelta >= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {tx.pointsDelta >= 0 ? `+${tx.pointsDelta}` : tx.pointsDelta}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{tx.balanceAfter}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Tier Comparison */}
      <div className="space-y-4">
        <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
          <Sparkles className="h-5 w-5 text-[#C5A059]" /> Membership Tier Benefits
        </h2>
        <div className="grid gap-5 md:grid-cols-3">
          {tiers.map((tier) => (
            <Card key={tier.id}>
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <Badge variant="gold">{tier.code}</Badge>
                  <span className="text-xs font-medium text-[#71717A]">
                    {tier.minAnnualSpend === 0 ? 'Free Tier' : `₹${tier.minAnnualSpend.toLocaleString('en-IN')}+ / yr`}
                  </span>
                </div>
                <h3 className="font-display text-2xl font-bold">{tier.name}</h3>
                <p className="text-sm text-[#52525B]">
                  Earn <strong>{tier.pointsPer100} pts</strong> per ₹100 • <strong>{tier.discountPercent}%</strong> store discount
                </p>
                <ul className="space-y-1.5 text-xs text-[#3F3F46]">
                  {(tier.benefits || []).map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
