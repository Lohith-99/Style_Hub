import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { User, Receipt, MessageSquare, Star, Award, Printer } from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { formatCurrency, formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select, Textarea } from '@/components/ui/FormControls';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';

export function ProfilePage() {
  const { user, refreshProfile } = useAuth();
  const toast = useToast();
  const [customerData, setCustomerData] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [selectedSale, setSelectedSale] = useState(null);

  const [formState, setFormState] = useState({
    fullName: '',
    email: '',
    address: '',
    city: ''
  });

  const [waPrefs, setWaPrefs] = useState({
    serviceOptIn: true,
    marketingOptIn: false
  });

  const [fb, setFb] = useState({
    rating: 5,
    category: 'OVERALL',
    comment: '',
    saleId: ''
  });

  const loadCustomer = useCallback(async () => {
    if (!user?.customer?.id) return;
    const res = await api.get(`/customers/${user.customer.id}`);
    const data = res.data.data;
    setCustomerData(data);
    setFormState({
      fullName: data.fullName || '',
      email: data.email || '',
      address: data.address || '',
      city: data.city || ''
    });
    setWaPrefs({
      serviceOptIn: data.whatsappConsent?.serviceOptIn ?? true,
      marketingOptIn: data.whatsappConsent?.marketingOptIn ?? false
    });
  }, [user?.customer?.id]);

  useEffect(() => {
    loadCustomer();
  }, [loadCustomer]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      setSavingProfile(true);
      await api.put(`/customers/${user.customer.id}`, formState);
      toast.success('Profile updated');
      await refreshProfile();
      await loadCustomer();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleConsentChange = async (field, value) => {
    const next = { ...waPrefs, [field]: value };
    setWaPrefs(next);
    try {
      await api.post('/whatsapp/consent', {
        phone: customerData.phone,
        ...next,
        consentSource: 'CUSTOMER_PROFILE'
      });
      toast.success('WhatsApp preferences updated');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    try {
      await api.post('/feedback', {
        rating: Number(fb.rating),
        category: fb.category,
        comment: fb.comment,
        saleId: fb.saleId || null
      });
      toast.success('Feedback submitted! Thank you.');
      setFb({ rating: 5, category: 'OVERALL', comment: '', saleId: '' });
      await loadCustomer();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  if (!user?.customer) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <Card>
          <CardContent className="p-8 space-y-4">
            <h2 className="font-display text-2xl font-bold">Staff / Owner Account</h2>
            <p className="text-sm text-[#71717A]">
              You are signed in with a store management account ({user?.email}). Visit the Staff Console to manage store operations.
            </p>
            <Link to="/admin">
              <Button variant="gold">Go to Staff Console</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E0D5] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8A6824]">Client Account</p>
          <h1 className="mt-1 font-display text-4xl font-semibold">{customerData?.fullName || user.customer.fullName}</h1>
        </div>
        <Link to="/loyalty">
          <Button variant="gold">
            <Award className="h-4 w-4" />
            {customerData?.membership?.tier?.code || 'SILVER'} • {customerData?.membership?.pointsBalance ?? 0} pts
          </Button>
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Personal Details */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><User className="h-4 w-4 text-[#C5A059]" /> Personal Details</CardTitle>
            <CardDescription>Phone: {customerData?.phone} • Member #: {customerData?.membership?.membershipNumber}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <Label>Full Name</Label>
                <Input
                  value={formState.fullName}
                  onChange={(e) => setFormState((s) => ({ ...s, fullName: e.target.value }))}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Email</Label>
                <Input
                  type="email"
                  value={formState.email}
                  onChange={(e) => setFormState((s) => ({ ...s, email: e.target.value }))}
                  className="mt-1"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Address</Label>
                  <Input
                    value={formState.address}
                    onChange={(e) => setFormState((s) => ({ ...s, address: e.target.value }))}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>City</Label>
                  <Input
                    value={formState.city}
                    onChange={(e) => setFormState((s) => ({ ...s, city: e.target.value }))}
                    className="mt-1"
                  />
                </div>
              </div>
              <Button type="submit" disabled={savingProfile}>
                {savingProfile ? 'Saving...' : 'Save Changes'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* WhatsApp Preferences */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#C5A059]" /> WhatsApp Communication Preferences
            </CardTitle>
            <CardDescription>
              Control service notifications and promotional previews separately.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-start justify-between gap-4 rounded-xl border border-[#E5E0D5] p-4 cursor-pointer">
              <div>
                <p className="text-sm font-semibold">Service &amp; Trial Room Notifications</p>
                <p className="text-xs text-[#71717A]">
                  Trial suite allocations, bill receipts, and answers to your product enquiries.
                </p>
              </div>
              <input
                type="checkbox"
                checked={waPrefs.serviceOptIn}
                onChange={(e) => handleConsentChange('serviceOptIn', e.target.checked)}
                className="mt-1 h-4 w-4"
              />
            </label>

            <label className="flex items-start justify-between gap-4 rounded-xl border border-[#E5E0D5] p-4 cursor-pointer">
              <div>
                <p className="text-sm font-semibold">Marketing &amp; New Arrival Previews</p>
                <p className="text-xs text-[#71717A]">
                  Seasonal lookbooks, birthday bonus reminders, and member-only boutique invitations.
                </p>
              </div>
              <input
                type="checkbox"
                checked={waPrefs.marketingOptIn}
                onChange={(e) => handleConsentChange('marketingOptIn', e.target.checked)}
                className="mt-1 h-4 w-4"
              />
            </label>
          </CardContent>
        </Card>
      </div>

      {/* Physical Purchase History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-[#C5A059]" /> Physical Store Purchase History
          </CardTitle>
          <CardDescription>Bills completed in person at StyleHub counters</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E5E0D5] bg-[#FAF8F5] text-xs uppercase text-[#71717A]">
                <tr>
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Payments</th>
                  <th className="px-4 py-3 text-right">Total Paid</th>
                  <th className="px-4 py-3 text-right">Points Earned</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {(customerData?.sales || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#71717A]">
                      No in-store purchases recorded yet.
                    </td>
                  </tr>
                ) : (
                  customerData.sales.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold">{s.invoiceNumber}</td>
                      <td className="px-4 py-3 text-xs text-[#71717A]">{formatDateTime(s.soldAt)}</td>
                      <td className="px-4 py-3">{s.items?.length || 0} item(s)</td>
                      <td className="px-4 py-3 text-xs">
                        {(s.payments || []).map((p) => `${p.method} (${formatCurrency(p.amount)})`).join(' + ')}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">{formatCurrency(s.grandTotal)}</td>
                      <td className="px-4 py-3 text-right text-emerald-700 font-semibold">+{s.pointsEarned} pts</td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => setSelectedSale(s)}>
                          View Receipt
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Feedback */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Star className="h-4 w-4 text-[#C5A059]" /> Share Store Feedback</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitFeedback} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Rating</Label>
                  <Select value={fb.rating} onChange={(e) => setFb((f) => ({ ...f, rating: e.target.value }))} className="mt-1">
                    {[5, 4, 3, 2, 1].map((r) => (
                      <option key={r} value={r}>{r} Stars</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Category</Label>
                  <Select value={fb.category} onChange={(e) => setFb((f) => ({ ...f, category: e.target.value }))} className="mt-1">
                    <option value="OVERALL">Overall Visit</option>
                    <option value="TRIAL_EXPERIENCE">Trial Suites</option>
                    <option value="STAFF_SERVICE">Staff Service</option>
                    <option value="PRODUCT_QUALITY">Garment Quality</option>
                    <option value="STORE_EXPERIENCE">Boutique Ambience</option>
                  </Select>
                </div>
              </div>
              <div>
                <Label>Your Comment</Label>
                <Textarea
                  required
                  placeholder="Tell us about your fitting or styling experience..."
                  value={fb.comment}
                  onChange={(e) => setFb((f) => ({ ...f, comment: e.target.value }))}
                  className="mt-1"
                />
              </div>
              <Button type="submit">Submit Feedback</Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Your Feedback History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {(customerData?.feedback || []).length === 0 ? (
              <p className="text-sm text-[#71717A]">You haven&apos;t submitted feedback yet.</p>
            ) : (
              customerData.feedback.map((item) => (
                <div key={item.id} className="rounded-xl border border-[#EFECE6] p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline">{item.category}</Badge>
                    <span className="text-xs font-semibold text-[#C5A059]">{'★'.repeat(item.rating)}</span>
                  </div>
                  <p className="text-sm">{item.comment}</p>
                  {item.staffReply && (
                    <p className="rounded-lg bg-[#FAF8F5] px-3 py-2 text-xs text-[#52525B]">
                      <strong>Store Reply:</strong> {item.staffReply}
                    </p>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Invoice Receipt Modal */}
      <Modal
        open={Boolean(selectedSale)}
        onClose={() => setSelectedSale(null)}
        title={`Invoice ${selectedSale?.invoiceNumber || ''}`}
        subtitle={selectedSale ? `Issued ${formatDateTime(selectedSale.soldAt)}` : ''}
      >
        {selectedSale && (
          <div className="space-y-4">
            <div className="space-y-2 border-b border-[#EFECE6] pb-3 text-sm">
              {selectedSale.items?.map((it) => (
                <div key={it.id} className="flex justify-between">
                  <div>
                    <p className="font-medium">{it.productNameSnapshot}</p>
                    <p className="text-xs text-[#71717A]">
                      {it.sizeSnapshot} / {it.colorSnapshot} × {it.quantity} ({it.gstRateSnapshot}% GST)
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">{formatCurrency(it.lineTotal)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-[#71717A]">
                <span>Subtotal</span>
                <span>{formatCurrency(selectedSale.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#71717A]">
                <span>Tax (CGST + SGST)</span>
                <span>{formatCurrency(selectedSale.taxTotal)}</span>
              </div>
              <div className="flex justify-between text-base font-bold pt-2 border-t">
                <span>Grand Total Paid</span>
                <span>{formatCurrency(selectedSale.grandTotal)}</span>
              </div>
            </div>
            <Button variant="outline" onClick={() => window.print()} className="no-print w-full">
              <Printer className="h-4 w-4" /> Print Copy
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
