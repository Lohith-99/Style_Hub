import React, { useCallback, useEffect, useState } from 'react';
import { Search, UserPlus, Eye } from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { useToast } from '@/context/ToastContext';
import { formatCurrency, formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';

export function CustomersAdminPage() {
  const toast = useToast();
  const [customers, setCustomers] = useState([]);
  const [q, setQ] = useState('');
  const [segment, setSegment] = useState('');
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', marketingOptIn: false });

  const loadCustomers = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (segment) params.set('segment', segment);
    const res = await api.get(`/customers?${params.toString()}`);
    setCustomers(res.data.data || []);
  }, [q, segment]);

  useEffect(() => {
    const t = setTimeout(loadCustomers, 200);
    return () => clearTimeout(t);
  }, [loadCustomers]);

  const openDetails = async (id) => {
    const res = await api.get(`/customers/${id}`);
    setSelectedProfile(res.data.data);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/customers', { ...form, enrollLoyalty: true, serviceOptIn: true });
      toast.success('Customer registered & Silver membership issued');
      setCreateOpen(false);
      setForm({ fullName: '', phone: '', email: '', marketingOptIn: false });
      await loadCustomers();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold">Customers &amp; Segmentation</h1>
          <p className="text-sm text-[#71717A]">View profiles, membership tiers, WhatsApp consent &amp; physical purchase history</p>
        </div>
        <Button variant="gold" onClick={() => setCreateOpen(true)}>
          <UserPlus className="h-4 w-4" /> Register Customer
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-60">
          <Search className="absolute left-3 top-3 h-4 w-4 text-[#A1A1AA]" />
          <Input placeholder="Search name, phone, membership #..." value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
        <Select value={segment} onChange={(e) => setSegment(e.target.value)} className="w-44">
          <option value="">All Segments</option>
          <option value="VIP">VIP</option>
          <option value="REGULAR">Regular</option>
          <option value="NEW">New</option>
          <option value="AT_RISK">At Risk</option>
        </Select>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E5E0D5] bg-[#FAF8F5] text-xs uppercase text-[#71717A]">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Segment</th>
                <th className="px-4 py-3">Membership</th>
                <th className="px-4 py-3">Points</th>
                <th className="px-4 py-3">WhatsApp</th>
                <th className="px-4 py-3 text-right">Bills</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6]">
              {customers.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{c.fullName}</p>
                    <p className="text-xs text-[#71717A]">{c.phone} {c.email ? `• ${c.email}` : ''}</p>
                  </td>
                  <td className="px-4 py-3"><Badge variant={c.segment === 'VIP' ? 'gold' : 'secondary'}>{c.segment}</Badge></td>
                  <td className="px-4 py-3 text-xs">
                    {c.membership ? `${c.membership.tier?.code} (${c.membership.membershipNumber})` : 'Not enrolled'}
                  </td>
                  <td className="px-4 py-3 font-bold tabular-nums">{c.membership?.pointsBalance ?? 0}</td>
                  <td className="px-4 py-3">
                    {c.whatsappConsent?.marketingOptIn ? (
                      <Badge variant="success">Mktg Opt-In</Badge>
                    ) : c.whatsappConsent?.stopKeywordReceived ? (
                      <Badge variant="danger">STOP Opt-Out</Badge>
                    ) : (
                      <Badge variant="outline">Service Only</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">{c._count?.sales || 0}</td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="outline" onClick={() => openDetails(c.id)}>
                      <Eye className="h-3.5 w-3.5" /> Profile
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Register Customer">
        <form onSubmit={handleCreate} className="space-y-3">
          <div><Label>Full Name</Label><Input required value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))} className="mt-1" /></div>
          <div><Label>Phone</Label><Input required value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="mt-1" /></div>
          <div><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="mt-1" /></div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={form.marketingOptIn} onChange={(e) => setForm((f) => ({ ...f, marketingOptIn: e.target.checked }))} />
            Marketing Opt-In via WhatsApp
          </label>
          <Button type="submit" variant="gold" className="w-full">Save Customer</Button>
        </form>
      </Modal>

      <Modal open={Boolean(selectedProfile)} onClose={() => setSelectedProfile(null)} title={selectedProfile?.fullName || ''}>
        {selectedProfile && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#FAF8F5] p-4 text-xs">
              <div><p className="text-[#71717A]">Phone</p><p className="font-semibold">{selectedProfile.phone}</p></div>
              <div><p className="text-[#71717A]">Membership</p><p className="font-semibold">{selectedProfile.membership?.tier?.code} • {selectedProfile.membership?.pointsBalance} pts</p></div>
              <div><p className="text-[#71717A]">Lifetime Spend</p><p className="font-semibold">{formatCurrency(selectedProfile.membership?.lifetimeSpend)}</p></div>
              <div><p className="text-[#71717A]">WhatsApp Marketing</p><p className="font-semibold">{selectedProfile.whatsappConsent?.marketingOptIn ? 'Opted In' : 'Not Opted In'}</p></div>
            </div>

            <div>
              <h4 className="font-semibold mb-2">Recent Physical Purchases ({selectedProfile.sales?.length || 0})</h4>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {(selectedProfile.sales || []).map((s) => (
                  <div key={s.id} className="flex justify-between rounded-lg border p-2.5 text-xs">
                    <div>
                      <p className="font-mono font-semibold">{s.invoiceNumber}</p>
                      <p className="text-[#71717A]">{formatDateTime(s.soldAt)}</p>
                    </div>
                    <span className="font-bold">{formatCurrency(s.grandTotal)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
