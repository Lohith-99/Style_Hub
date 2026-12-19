import React, { useEffect, useState } from 'react';
import { QrCode, RefreshCw, Printer, CheckCircle2, AlertCircle, Copy } from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/FormControls';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';

export function SettingsPage() {
  const toast = useToast();
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);

  const loadSettings = async () => {
    const res = await api.get('/settings');
    setSettings(res.data.data);
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      await api.put('/settings', {
        storeName: settings.storeName,
        tagline: settings.tagline,
        phone: settings.phone,
        email: settings.email,
        addressLine1: settings.addressLine1,
        city: settings.city,
        state: settings.state,
        postalCode: settings.postalCode,
        gstin: settings.gstin,
        openingHours: settings.openingHours,
        gstLowRate: Number(settings.gstLowRate),
        gstHighRate: Number(settings.gstHighRate),
        gstThresholdAmount: Number(settings.gstThresholdAmount),
        pointsExpiryDays: Number(settings.pointsExpiryDays),
        pointsRedemptionValueRupees: Number(settings.pointsRedemptionValueRupees),
        allowCombineDiscountAndReward: Boolean(settings.allowCombineDiscountAndReward)
      });
      toast.success('Store settings saved');
      await loadSettings();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateQr = async () => {
    try {
      const res = await api.post('/settings/regenerate-store-qr');
      setSettings((prev) => ({ ...prev, ...res.data.data }));
      toast.success('Store QR code regenerated!');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  if (!settings) return null;

  const integrations = settings.integrations || {};

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">Store Settings, Tax Rules &amp; QR Poster</h1>
        <p className="text-sm text-[#71717A]">Configure boutique details, GST brackets, loyalty rules &amp; cloud integrations</p>
      </div>

      {/* Cloud Integrations Health Panel */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#71717A]">GEMINI AI</span>
              {integrations.gemini?.configured ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertCircle className="h-4 w-4 text-amber-600" />}
            </div>
            <p className="text-sm font-bold">{integrations.gemini?.configured ? 'Live API Active' : 'Dev Mock Fallback'}</p>
            <p className="text-xs text-[#71717A]">Model: {integrations.gemini?.model}</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#71717A]">META WHATSAPP</span>
              {integrations.whatsapp?.configured ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertCircle className="h-4 w-4 text-amber-600" />}
            </div>
            <p className="text-sm font-bold">{integrations.whatsapp?.configured ? 'Live Cloud API' : 'Dev Mock Mode'}</p>
            <p className="text-xs text-[#71717A]">Graph {integrations.whatsapp?.apiVersion}</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#71717A]">CLOUDINARY</span>
              {integrations.storage?.configured ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertCircle className="h-4 w-4 text-amber-600" />}
            </div>
            <p className="text-sm font-bold">{integrations.storage?.configured ? 'Cloudinary Live' : 'Local /uploads'}</p>
            <p className="text-xs text-[#71717A]">Product image CDN</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#71717A]">BACKGROUND QUEUE</span>
              <Badge variant={integrations.queues?.redisConnected ? 'success' : 'secondary'}>
                {integrations.queues?.redisConnected ? 'BullMQ Redis' : 'In-Process'}
              </Badge>
            </div>
            <p className="text-sm font-bold">{integrations.queues?.redisConnected ? 'Redis Connected' : 'Fallback Mode'}</p>
            <p className="text-xs text-[#71717A]">Campaign &amp; webhook jobs</p>
          </CardContent>
        </Card>
      </div>

      {/* Meta Webhook URL Info */}
      {integrations.whatsapp?.webhookUrl && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="text-xs font-semibold uppercase text-[#8A6824]">Meta WhatsApp Webhook Callback URL</p>
              <p className="font-mono text-xs sm:text-sm text-[#18181B]">{integrations.whatsapp.webhookUrl}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                navigator.clipboard.writeText(integrations.whatsapp.webhookUrl);
                toast.success('Webhook URL copied');
              }}
            >
              <Copy className="h-3.5 w-3.5" /> Copy URL
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>Store Identity, GST &amp; Loyalty Policy</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div><Label>Store Name</Label><Input value={settings.storeName} onChange={(e) => setSettings((s) => ({ ...s, storeName: e.target.value }))} className="mt-1" /></div>
                <div><Label>GSTIN</Label><Input value={settings.gstin} onChange={(e) => setSettings((s) => ({ ...s, gstin: e.target.value }))} className="mt-1" /></div>
              </div>
              <div><Label>Tagline</Label><Input value={settings.tagline} onChange={(e) => setSettings((s) => ({ ...s, tagline: e.target.value }))} className="mt-1" /></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><Label>Phone</Label><Input value={settings.phone} onChange={(e) => setSettings((s) => ({ ...s, phone: e.target.value }))} className="mt-1" /></div>
                <div><Label>Opening Hours</Label><Input value={settings.openingHours} onChange={(e) => setSettings((s) => ({ ...s, openingHours: e.target.value }))} className="mt-1" /></div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div><Label>Address</Label><Input value={settings.addressLine1} onChange={(e) => setSettings((s) => ({ ...s, addressLine1: e.target.value }))} className="mt-1" /></div>
                <div><Label>City</Label><Input value={settings.city} onChange={(e) => setSettings((s) => ({ ...s, city: e.target.value }))} className="mt-1" /></div>
                <div><Label>Postal Code</Label><Input value={settings.postalCode} onChange={(e) => setSettings((s) => ({ ...s, postalCode: e.target.value }))} className="mt-1" /></div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3 border-t border-[#EFECE6] pt-4">
                <div><Label>GST Low Rate (%)</Label><Input type="number" step="0.5" value={settings.gstLowRate} onChange={(e) => setSettings((s) => ({ ...s, gstLowRate: e.target.value }))} className="mt-1" /></div>
                <div><Label>GST High Rate (%)</Label><Input type="number" step="0.5" value={settings.gstHighRate} onChange={(e) => setSettings((s) => ({ ...s, gstHighRate: e.target.value }))} className="mt-1" /></div>
                <div><Label>GST Threshold (₹)</Label><Input type="number" value={settings.gstThresholdAmount} onChange={(e) => setSettings((s) => ({ ...s, gstThresholdAmount: e.target.value }))} className="mt-1" /></div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div><Label>Points Expiry (Days)</Label><Input type="number" value={settings.pointsExpiryDays} onChange={(e) => setSettings((s) => ({ ...s, pointsExpiryDays: e.target.value }))} className="mt-1" /></div>
                <div><Label>1 Point Value (₹)</Label><Input type="number" step="0.25" value={settings.pointsRedemptionValueRupees} onChange={(e) => setSettings((s) => ({ ...s, pointsRedemptionValueRupees: e.target.value }))} className="mt-1" /></div>
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.allowCombineDiscountAndReward}
                  onChange={(e) => setSettings((s) => ({ ...s, allowCombineDiscountAndReward: e.target.checked }))}
                />
                Allow combining Membership Tier Discount and Reward Voucher on the same POS bill
              </label>

              <Button type="submit" variant="gold" disabled={saving}>
                {saving ? 'Saving...' : 'Save Store Configuration'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Printable Store QR Poster */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><QrCode className="h-4 w-4 text-[#C5A059]" /> Physical Store QR</CardTitle>
            <CardDescription>Display at store entrance &amp; trial lounges</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center text-center space-y-4">
            {settings.storeQrDataUrl && (
              <div className="rounded-2xl border-2 border-[#18181B] bg-white p-4">
                <img src={settings.storeQrDataUrl} alt="Store QR" className="h-48 w-48" />
                <p className="mt-2 font-display text-lg font-bold">{settings.storeName}</p>
                <p className="text-[11px] text-[#71717A]">Scan to Check Sizes &amp; Request a Trial Room</p>
              </div>
            )}
            <p className="break-all font-mono text-[11px] text-[#71717A]">{settings.storeVisitUrl}</p>
            <div className="no-print flex w-full gap-2">
              <Button variant="outline" className="flex-1" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print Poster
              </Button>
              <Button variant="secondary" onClick={handleRegenerateQr} title="Rotate Store QR Token">
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
