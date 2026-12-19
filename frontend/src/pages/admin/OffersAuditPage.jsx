import React, { useCallback, useEffect, useState } from 'react';
import { Tag, Plus, ShieldCheck } from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { useToast } from '@/context/ToastContext';
import { formatDate, formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';

export function OffersAuditPage() {
  const toast = useToast();
  const [offers, setOffers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [offerModal, setOfferModal] = useState(false);
  const [form, setForm] = useState({
    code: '',
    title: '',
    description: '',
    discountType: 'PERCENTAGE',
    discountValue: 10,
    minPurchaseAmount: 1500,
    startsAt: new Date().toISOString().slice(0, 10),
    endsAt: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  });

  const loadAll = useCallback(async () => {
    const [oRes, lRes] = await Promise.all([api.get('/offers'), api.get('/users/audit-logs?limit=40')]);
    setOffers(oRes.data.data || []);
    setLogs(lRes.data.data || []);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateOffer = async (e) => {
    e.preventDefault();
    try {
      await api.post('/offers', {
        ...form,
        discountValue: Number(form.discountValue),
        minPurchaseAmount: Number(form.minPurchaseAmount)
      });
      toast.success('In-store offer created');
      setOfferModal(false);
      await loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold">Discounts, Offers &amp; Audit Logs</h1>
          <p className="text-sm text-[#71717A]">Configure in-store promotions and inspect immutable security audit logs</p>
        </div>
        <Button variant="gold" onClick={() => setOfferModal(true)}>
          <Plus className="h-4 w-4" /> Create In-Store Offer
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Tag className="h-4 w-4 text-[#C5A059]" /> Store Offers</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {offers.map((o) => (
            <div key={o.id} className="rounded-xl border border-[#EFECE6] p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold bg-[#18181B] text-[#C5A059] px-2 py-0.5 rounded">{o.code || 'AUTO'}</span>
                <Badge variant={o.isActive ? 'success' : 'secondary'}>{o.isActive ? 'Active' : 'Inactive'}</Badge>
              </div>
              <h4 className="font-semibold text-sm">{o.title}</h4>
              <p className="text-xs text-[#71717A]">
                {o.discountType === 'PERCENTAGE' ? `${o.discountValue}% off` : `₹${o.discountValue} flat off`} • Min ₹{o.minPurchaseAmount}
              </p>
              <p className="text-[11px] text-[#71717A]">{formatDate(o.startsAt)} — {formatDate(o.endsAt)}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#C5A059]" /> System Audit Trail</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E0D5] bg-[#FAF8F5] uppercase text-[#71717A]">
                <tr>
                  <th className="px-3 py-2.5">Timestamp</th>
                  <th className="px-3 py-2.5">Action</th>
                  <th className="px-3 py-2.5">Actor</th>
                  <th className="px-3 py-2.5">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2.5 text-[#71717A]">{formatDateTime(l.createdAt)}</td>
                    <td className="px-3 py-2.5 font-mono font-semibold">{l.action}</td>
                    <td className="px-3 py-2.5">{l.actor?.email || 'SYSTEM'} ({l.actorRole || 'SYS'})</td>
                    <td className="px-3 py-2.5">{l.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Modal open={offerModal} onClose={() => setOfferModal(false)} title="New In-Store Offer">
        <form onSubmit={handleCreateOffer} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Offer Code</Label><Input required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} className="mt-1" /></div>
            <div>
              <Label>Type</Label>
              <Select value={form.discountType} onChange={(e) => setForm((f) => ({ ...f, discountType: e.target.value }))} className="mt-1">
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FLAT">Flat Amount (₹)</option>
              </Select>
            </div>
          </div>
          <div><Label>Title</Label><Input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className="mt-1" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Discount Value</Label><Input type="number" required value={form.discountValue} onChange={(e) => setForm((f) => ({ ...f, discountValue: e.target.value }))} className="mt-1" /></div>
            <div><Label>Min Purchase (₹)</Label><Input type="number" value={form.minPurchaseAmount} onChange={(e) => setForm((f) => ({ ...f, minPurchaseAmount: e.target.value }))} className="mt-1" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Starts At</Label><Input type="date" required value={form.startsAt} onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))} className="mt-1" /></div>
            <div><Label>Ends At</Label><Input type="date" required value={form.endsAt} onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))} className="mt-1" /></div>
          </div>
          <Button type="submit" variant="gold" className="w-full">Save Offer</Button>
        </form>
      </Modal>
    </div>
  );
}
