import React, { useCallback, useEffect, useState } from 'react';
import { Award, Gift, Plus, Sliders } from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { formatCurrency, formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';

export function LoyaltyAdminPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [tiers, setTiers] = useState([]);
  const [rewards, setRewards] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [redemptions, setRedemptions] = useState([]);
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustForm, setAdjustForm] = useState({ pointsDelta: 50, reason: '' });
  const [rewardModal, setRewardModal] = useState(false);
  const [rewardForm, setRewardForm] = useState({
    title: '',
    code: '',
    rewardType: 'DISCOUNT_FLAT',
    pointsCost: 200,
    discountValue: 200,
    minTierCode: 'SILVER'
  });

  const loadAll = useCallback(async () => {
    const [tRes, rRes, mRes, redRes] = await Promise.all([
      api.get('/loyalty/tiers'),
      api.get('/loyalty/rewards?includeInactive=true'),
      api.get('/loyalty/memberships'),
      api.get('/loyalty/redemptions')
    ]);
    setTiers(tRes.data.data || []);
    setRewards(rRes.data.data || []);
    setMemberships(mRes.data.data || []);
    setRedemptions(redRes.data.data || []);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleUpdateTier = async (tier) => {
    try {
      await api.put(`/loyalty/tiers/${tier.id}`, {
        minAnnualSpend: Number(tier.minAnnualSpend),
        pointsPer100: Number(tier.pointsPer100),
        discountPercent: Number(tier.discountPercent),
        birthdayBonusPoints: Number(tier.birthdayBonusPoints)
      });
      toast.success(`Tier ${tier.code} saved`);
      await loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleAdjustPoints = async (e) => {
    e.preventDefault();
    try {
      await api.post('/loyalty/adjust', {
        membershipId: adjustTarget.id,
        pointsDelta: Number(adjustForm.pointsDelta),
        reason: adjustForm.reason
      });
      toast.success('Loyalty points adjusted in immutable ledger');
      setAdjustTarget(null);
      await loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleCreateReward = async (e) => {
    e.preventDefault();
    try {
      await api.post('/loyalty/rewards', rewardForm);
      toast.success('Reward added to catalog');
      setRewardModal(false);
      await loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleRedemptionStatus = async (id, status) => {
    try {
      await api.patch(`/loyalty/redemptions/${id}/status`, { status });
      toast.success(`Redemption ${status}`);
      await loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold">Smart Loyalty &amp; Membership Control</h1>
          <p className="text-sm text-[#71717A]">Configure Silver/Gold/Platinum tiers, rewards catalog &amp; audit points ledger</p>
        </div>
        {isAdmin && (
          <Button variant="gold" onClick={() => setRewardModal(true)}>
            <Plus className="h-4 w-4" /> Create Reward
          </Button>
        )}
      </div>

      {/* Configurable Membership Tiers */}
      <div className="grid gap-4 md:grid-cols-3">
        {tiers.map((tier) => (
          <Card key={tier.id}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <Badge variant="gold">{tier.code}</Badge>
                <span className="text-xs font-semibold">{tier.name}</span>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Min Spend (₹)</Label>
                  <Input
                    type="number"
                    disabled={!isAdmin}
                    value={tier.minAnnualSpend}
                    onChange={(e) =>
                      setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, minAnnualSpend: e.target.value } : t)))
                    }
                    className="mt-1 h-8 text-xs"
                  />
                </div>
                <div>
                  <Label>Pts / ₹100</Label>
                  <Input
                    type="number"
                    disabled={!isAdmin}
                    value={tier.pointsPer100}
                    onChange={(e) =>
                      setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, pointsPer100: e.target.value } : t)))
                    }
                    className="mt-1 h-8 text-xs"
                  />
                </div>
                <div>
                  <Label>Discount %</Label>
                  <Input
                    type="number"
                    disabled={!isAdmin}
                    value={tier.discountPercent}
                    onChange={(e) =>
                      setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, discountPercent: e.target.value } : t)))
                    }
                    className="mt-1 h-8 text-xs"
                  />
                </div>
                <div>
                  <Label>Birthday Pts</Label>
                  <Input
                    type="number"
                    disabled={!isAdmin}
                    value={tier.birthdayBonusPoints}
                    onChange={(e) =>
                      setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, birthdayBonusPoints: e.target.value } : t)))
                    }
                    className="mt-1 h-8 text-xs"
                  />
                </div>
              </div>
              {isAdmin && (
                <Button size="sm" variant="outline" className="w-full" onClick={() => handleUpdateTier(tier)}>
                  Save {tier.code} Rules
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Member Directory & Points Adjustments */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#C5A059]" /> Enrolled Loyalty Members
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E5E0D5] bg-[#FAF8F5] text-xs uppercase text-[#71717A]">
                <tr>
                  <th className="px-4 py-3">Member #</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3 text-right">Annual Spend</th>
                  <th className="px-4 py-3 text-right">Points Balance</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Adjust</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {memberships.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{m.membershipNumber}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{m.customer?.fullName}</p>
                      <p className="text-xs text-[#71717A]">{m.customer?.phone}</p>
                    </td>
                    <td className="px-4 py-3"><Badge variant="gold">{m.tier?.code}</Badge></td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(m.annualEligibleSpend)}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">{m.pointsBalance}</td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => setAdjustTarget(m)}>
                          <Sliders className="h-3.5 w-3.5" /> Adjust
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Reward Redemptions */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-[#C5A059]" /> Reward Redemptions &amp; Vouchers ({rewards.length} Rewards Configured)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E5E0D5] bg-[#FAF8F5] text-xs uppercase text-[#71717A]">
                <tr>
                  <th className="px-4 py-3">Voucher</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Reward</th>
                  <th className="px-4 py-3">Redeemed At</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {redemptions.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono font-bold text-[#8A6824]">{r.voucherCode}</td>
                    <td className="px-4 py-3">{r.membership?.customer?.fullName}</td>
                    <td className="px-4 py-3">{r.reward?.title} ({r.pointsSpent} pts)</td>
                    <td className="px-4 py-3 text-xs text-[#71717A]">{formatDateTime(r.redeemedAt)}</td>
                    <td className="px-4 py-3"><Badge variant={r.status === 'APPROVED' ? 'success' : 'secondary'}>{r.status}</Badge></td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {r.status === 'APPROVED' && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => handleRedemptionStatus(r.id, 'USED')}>Mark Used</Button>
                          <Button size="sm" variant="ghost" onClick={() => handleRedemptionStatus(r.id, 'CANCELLED')}>Cancel</Button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Modal open={Boolean(adjustTarget)} onClose={() => setAdjustTarget(null)} title="Adjust Loyalty Points">
        {adjustTarget && (
          <form onSubmit={handleAdjust} className="space-y-4">
            <p className="text-sm">
              Member: <strong>{adjustTarget.customer?.fullName}</strong> (Balance: {adjustTarget.pointsBalance} pts)
            </p>
            <div>
              <Label>Points Delta (+/-)</Label>
              <Input type="number" required value={adjustForm.pointsDelta} onChange={(e) => setAdjustForm((f) => ({ ...f, pointsDelta: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label>Reason</Label>
              <Input required placeholder="Goodwill bonus, correction..." value={adjustForm.reason} onChange={(e) => setAdjustForm((f) => ({ ...f, reason: e.target.value }))} className="mt-1" />
            </div>
            <Button type="submit" variant="gold" className="w-full">Save Ledger Adjustment</Button>
          </form>
        )}
      </Modal>

      <Modal open={rewardModal} onClose={() => setRewardModal(false)} title="Create Loyalty Reward">
        <form onSubmit={handleCreateReward} className="space-y-3">
          <div><Label>Title</Label><Input required value={rewardForm.title} onChange={(e) => setRewardForm((f) => ({ ...f, title: e.target.value }))} className="mt-1" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Code</Label><Input required value={rewardForm.code} onChange={(e) => setRewardForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} className="mt-1" /></div>
            <div>
              <Label>Type</Label>
              <Select value={rewardForm.rewardType} onChange={(e) => setRewardForm((f) => ({ ...f, rewardType: e.target.value }))} className="mt-1">
                <option value="DISCOUNT_FLAT">Flat Discount (₹)</option>
                <option value="DISCOUNT_PERCENT">Percent Discount (%)</option>
                <option value="VOUCHER">Store Voucher</option>
                <option value="FREE_ALTERATION">Free Alteration</option>
                <option value="GIFT">Boutique Gift</option>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Points Cost</Label><Input type="number" required value={rewardForm.pointsCost} onChange={(e) => setRewardForm((f) => ({ ...f, pointsCost: e.target.value }))} className="mt-1" /></div>
            <div><Label>Value</Label><Input type="number" value={rewardForm.discountValue} onChange={(e) => setRewardForm((f) => ({ ...f, discountValue: e.target.value }))} className="mt-1" /></div>
            <div>
              <Label>Min Tier</Label>
              <Select value={rewardForm.minTierCode} onChange={(e) => setRewardForm((f) => ({ ...f, minTierCode: e.target.value }))} className="mt-1">
                <option value="SILVER">Silver</option>
                <option value="GOLD">Gold</option>
                <option value="PLATINUM">Platinum</option>
              </Select>
            </div>
          </div>
          <Button type="submit" variant="gold" className="w-full">Save Reward</Button>
        </form>
      </Modal>
    </div>
  );
}
