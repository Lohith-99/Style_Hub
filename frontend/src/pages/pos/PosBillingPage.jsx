import React, { useCallback, useEffect, useState } from 'react';
import {
  Barcode,
  Search,
  UserPlus,
  QrCode,
  Plus,
  Minus,
  Trash2,
  Printer,
  RotateCcw,
  CheckCircle2,
  CreditCard,
  Banknote,
  Smartphone
} from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { useToast } from '@/context/ToastContext';
import { formatCurrency, formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';

export function PosBillingPage() {
  const toast = useToast();
  const [activeView, setActiveView] = useState('BILLING'); // BILLING | HISTORY
  const [barcodeInput, setBarcodeInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [cartItems, setCartItems] = useState([]);

  // Customer & Loyalty state
  const [customerLookup, setCustomerLookup] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [applyMembershipDiscount, setApplyMembershipDiscount] = useState(true);
  const [offerCode, setOfferCode] = useState('');
  const [selectedVoucherId, setSelectedVoucherId] = useState('');
  const [pointsToRedeem, setPointsToRedeem] = useState(0);
  const [manualDiscountPercent, setManualDiscountPercent] = useState(0);

  // Calculation preview
  const [preview, setPreview] = useState(null);

  // Split physical payment lines
  const [payments, setPayments] = useState([{ method: 'CASH', amount: '', tenderedAmount: '', referenceNumber: '' }]);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [checkingOut, setCheckingOut] = useState(false);

  // Modals
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInForm, setWalkInForm] = useState({ fullName: '', phone: '', email: '', marketingOptIn: false });
  const [completedInvoice, setCompletedInvoice] = useState(null);

  // Sales History & Returns
  const [salesHistory, setSalesHistory] = useState([]);
  const [returnModalSale, setReturnModalSale] = useState(null);
  const [returnQtyMap, setReturnQtyMap] = useState({});
  const [returnForm, setReturnForm] = useState({ returnType: 'RETURN', refundMethod: 'CASH', reason: '' });

  // Search catalog variants for quick click-to-add
  useEffect(() => {
    const t = setTimeout(() => {
      api.get(`/products?q=${encodeURIComponent(searchQuery)}&limit=12`).then((res) => {
        setSearchResults(res.data.data || []);
      });
    }, 200);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Live preview recalculation whenever cart/discounts change
  useEffect(() => {
    if (cartItems.length === 0) {
      setPreview(null);
      return;
    }
    api
      .post('/sales/preview', {
        items: cartItems.map((c) => ({
          variantId: c.variantId,
          quantity: c.quantity,
          itemDiscount: c.itemDiscount || 0
        })),
        customerId: selectedCustomer?.id || null,
        offerCode: offerCode || null,
        rewardRedemptionId: selectedVoucherId || null,
        applyMembershipDiscount,
        pointsToRedeem: Number(pointsToRedeem || 0),
        manualDiscountPercent: Number(manualDiscountPercent || 0)
      })
      .then((res) => {
        const prev = res.data.data;
        setPreview(prev);
        // Auto-fill single payment amount when only 1 line exists
        setPayments((curr) =>
          curr.length === 1 ? [{ ...curr[0], amount: String(prev.grandTotal) }] : curr
        );
      })
      .catch((err) => {
        toast.error(getApiErrorMessage(err, 'Pricing rule notice'));
      });
  }, [
    cartItems,
    selectedCustomer,
    offerCode,
    selectedVoucherId,
    applyMembershipDiscount,
    pointsToRedeem,
    manualDiscountPercent,
    toast
  ]);

  const addVariantToBill = (variant, productName) => {
    if (variant.stockQty <= 0) {
      toast.error(`${productName} (${variant.size}/${variant.color}) is out of stock`);
      return;
    }
    setCartItems((prev) => {
      const existing = prev.find((i) => i.variantId === variant.id);
      if (existing) {
        if (existing.quantity >= variant.stockQty) {
          toast.error(`Only ${variant.stockQty} units in stock`);
          return prev;
        }
        return prev.map((i) => (i.variantId === variant.id ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [
        ...prev,
        {
          variantId: variant.id,
          productName,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          unitPrice: variant.price,
          maxStock: variant.stockQty,
          quantity: 1,
          itemDiscount: 0
        }
      ];
    });
  };

  const handleBarcodeSubmit = async (e) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;
    try {
      const res = await api.get(`/products/barcode/${encodeURIComponent(barcodeInput.trim())}`);
      const v = res.data.data;
      addVariantToBill(v, v.product.name);
      setBarcodeInput('');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Barcode not found'));
    }
  };

  const handleCustomerLookup = async (e) => {
    e.preventDefault();
    if (!customerLookup.trim()) return;
    try {
      const res = await api.get(`/customers/lookup?query=${encodeURIComponent(customerLookup.trim())}`);
      setSelectedCustomer(res.data.data);
      setCustomerLookup('');
      toast.success(`Loaded member: ${res.data.data.fullName}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Customer or membership QR not found'));
    }
  };

  const handleRegisterWalkIn = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/customers', {
        ...walkInForm,
        enrollLoyalty: true,
        serviceOptIn: true
      });
      setSelectedCustomer(res.data.data);
      setWalkInOpen(false);
      setWalkInForm({ fullName: '', phone: '', email: '', marketingOptIn: false });
      toast.success('Walk-in customer registered & Silver membership issued!');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleCompleteSale = async () => {
    if (!preview || cartItems.length === 0) return;
    try {
      setCheckingOut(true);
      const formattedPayments = payments.map((p) => ({
        method: p.method,
        amount: Number(p.amount || 0),
        referenceNumber: p.referenceNumber || null,
        tenderedAmount: p.method === 'CASH' && p.tenderedAmount ? Number(p.tenderedAmount) : null
      }));

      const res = await api.post('/sales', {
        idempotencyKey,
        customerId: selectedCustomer?.id || null,
        offerCode: offerCode || null,
        rewardRedemptionId: selectedVoucherId || null,
        applyMembershipDiscount,
        pointsToRedeem: Number(pointsToRedeem || 0),
        manualDiscountPercent: Number(manualDiscountPercent || 0),
        items: cartItems.map((c) => ({
          variantId: c.variantId,
          quantity: c.quantity,
          itemDiscount: Number(c.itemDiscount || 0)
        })),
        payments: formattedPayments
      });

      const sale = res.data.data;
      setCompletedInvoice(sale);
      toast.success(`Invoice ${sale.invoiceNumber} completed!`);

      // Reset bill for next customer
      setCartItems([]);
      setSelectedCustomer(null);
      setOfferCode('');
      setSelectedVoucherId('');
      setPointsToRedeem(0);
      setManualDiscountPercent(0);
      setPayments([{ method: 'CASH', amount: '', tenderedAmount: '', referenceNumber: '' }]);
      setIdempotencyKey(crypto.randomUUID());
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'POS checkout failed'));
    } finally {
      setCheckingOut(false);
    }
  };

  const loadSalesHistory = useCallback(async () => {
    const res = await api.get('/sales?limit=30');
    setSalesHistory(res.data.data || []);
  }, []);

  useEffect(() => {
    if (activeView === 'HISTORY') loadSalesHistory();
  }, [activeView, loadSalesHistory]);

  const openReturnModal = (sale) => {
    setReturnModalSale(sale);
    const map = {};
    (sale.items || []).forEach((it) => {
      map[it.id] = 0;
    });
    setReturnQtyMap(map);
  };

  const handleProcessReturn = async (e) => {
    e.preventDefault();
    const items = Object.entries(returnQtyMap)
      .filter(([, q]) => Number(q) > 0)
      .map(([saleItemId, quantity]) => ({ saleItemId, quantity: Number(quantity), restocked: true }));

    if (items.length === 0) {
      toast.error('Select at least 1 item quantity to return');
      return;
    }

    try {
      const res = await api.post(`/sales/${returnModalSale.id}/returns`, {
        ...returnForm,
        items
      });
      toast.success(`${res.data.data.returnNumber} processed! Points & stock updated.`);
      setReturnModalSale(null);
      loadSalesHistory();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const paymentTotalEntered = payments.reduce((s, p) => s + Number(p.amount || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold">Physical POS Counter Billing</h1>
          <p className="text-xs text-[#71717A]">
            In-Store Cash, UPI, Card &amp; Split Billing • Transactional Stock Lock &amp; Loyalty Issuance
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant={activeView === 'BILLING' ? 'default' : 'outline'}
            onClick={() => setActiveView('BILLING')}
          >
            Active Billing Desk
          </Button>
          <Button
            variant={activeView === 'HISTORY' ? 'default' : 'outline'}
            onClick={() => setActiveView('HISTORY')}
          >
            <RotateCcw className="h-4 w-4" /> Bills &amp; Returns
          </Button>
        </div>
      </div>

      {activeView === 'BILLING' ? (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* LEFT: Barcode Scanner + Product Picker */}
          <div className="lg:col-span-7 space-y-4">
            <Card>
              <CardContent className="p-4 space-y-3">
                <form onSubmit={handleBarcodeSubmit} className="flex gap-2">
                  <div className="relative flex-1">
                    <Barcode className="absolute left-3 top-3 h-4 w-4 text-[#C5A059]" />
                    <Input
                      autoFocus
                      placeholder="Scan barcode or enter SKU (e.g. 890100100001) + Enter"
                      value={barcodeInput}
                      onChange={(e) => setBarcodeInput(e.target.value)}
                      className="pl-9 font-mono"
                    />
                  </div>
                  <Button type="submit">Scan Add</Button>
                </form>

                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-[#A1A1AA]" />
                  <Input
                    placeholder="Search garments by name, category, brand..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-3 sm:grid-cols-2">
              {searchResults.map((p) => (
                <Card key={p.id}>
                  <CardContent className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] uppercase text-[#71717A]">{p.brand?.name}</p>
                        <h4 className="font-semibold text-sm">{p.name}</h4>
                      </div>
                      <span className="font-bold text-sm tabular-nums">{formatCurrency(p.basePrice)}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(p.variants || []).map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          disabled={v.stockQty <= 0}
                          onClick={() => addVariantToBill(v, p.name)}
                          className="rounded-md border border-[#D6D0C4] bg-[#FAF8F5] px-2 py-1 text-xs hover:border-[#C5A059] hover:bg-[#EFECE6] disabled:opacity-40 cursor-pointer"
                        >
                          {v.size} · {v.color} ({v.stockQty})
                        </button>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>

          {/* RIGHT: Bill, Customer QR Lookup, Discounts, Split Payments */}
          <div className="lg:col-span-5 space-y-4">
            {/* Customer / Membership QR Lookup */}
            <Card>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Customer / Membership QR</Label>
                  <button
                    type="button"
                    onClick={() => setWalkInOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#8A6824] hover:underline cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> New Walk-in
                  </button>
                </div>

                <form onSubmit={handleCustomerLookup} className="flex gap-2">
                  <div className="relative flex-1">
                    <QrCode className="absolute left-3 top-3 h-4 w-4 text-[#C5A059]" />
                    <Input
                      placeholder="Phone, SHM... or Scan QR Token"
                      value={customerLookup}
                      onChange={(e) => setCustomerLookup(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <Button type="submit" variant="outline">Find</Button>
                </form>

                {selectedCustomer && (
                  <div className="flex items-center justify-between rounded-xl border border-[#C5A059]/40 bg-[#FAF8F5] p-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm">{selectedCustomer.fullName}</span>
                        {selectedCustomer.membership && (
                          <Badge variant="gold">{selectedCustomer.membership.tier?.code}</Badge>
                        )}
                      </div>
                      <p className="text-xs text-[#71717A]">
                        {selectedCustomer.phone} • Points: {selectedCustomer.membership?.pointsBalance ?? 0}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCustomer(null);
                        setSelectedVoucherId('');
                        setPointsToRedeem(0);
                      }}
                      className="text-xs text-red-700 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Bill Line Items */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Current Counter Bill ({cartItems.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {cartItems.length === 0 ? (
                  <p className="py-6 text-center text-sm text-[#71717A]">
                    Scan a barcode or select variants on the left to begin billing.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {cartItems.map((item) => (
                      <div key={item.variantId} className="flex items-center justify-between gap-2 rounded-lg border border-[#EFECE6] p-2.5 text-sm">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{item.productName}</p>
                          <p className="text-[11px] text-[#71717A]">
                            {item.size} / {item.color} • {formatCurrency(item.unitPrice)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setCartItems((prev) =>
                                prev.map((x) =>
                                  x.variantId === item.variantId
                                    ? { ...x, quantity: Math.max(1, x.quantity - 1) }
                                    : x
                                )
                              )
                            }
                            className="rounded border p-1 hover:bg-[#EFECE6] cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-6 text-center font-semibold tabular-nums">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCartItems((prev) =>
                                prev.map((x) =>
                                  x.variantId === item.variantId
                                    ? { ...x, quantity: Math.min(x.maxStock, x.quantity + 1) }
                                    : x
                                )
                              )
                            }
                            className="rounded border p-1 hover:bg-[#EFECE6] cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCartItems((prev) => prev.filter((x) => x.variantId !== item.variantId))
                            }
                            className="ml-1 text-red-600 hover:text-red-800 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Discounts & Loyalty Redemption */}
                {cartItems.length > 0 && (
                  <div className="space-y-2.5 border-t border-[#EFECE6] pt-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label>Offer Code</Label>
                        <Input
                          placeholder="e.g. FESTIVE10"
                          value={offerCode}
                          onChange={(e) => setOfferCode(e.target.value.toUpperCase())}
                          className="mt-1 h-8 text-xs"
                        />
                      </div>
                      <div>
                        <Label>Manual Discount %</Label>
                        <Input
                          type="number"
                          min="0"
                          max="50"
                          value={manualDiscountPercent}
                          onChange={(e) => setManualDiscountPercent(e.target.value)}
                          className="mt-1 h-8 text-xs"
                        />
                      </div>
                    </div>

                    {selectedCustomer?.membership && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label>Redeem Points (Max {selectedCustomer.membership.pointsBalance})</Label>
                          <Input
                            type="number"
                            min="0"
                            max={selectedCustomer.membership.pointsBalance}
                            value={pointsToRedeem}
                            onChange={(e) => setPointsToRedeem(e.target.value)}
                            className="mt-1 h-8 text-xs"
                          />
                        </div>
                        <div>
                          <Label>Reward Voucher</Label>
                          <Select
                            value={selectedVoucherId}
                            onChange={(e) => setSelectedVoucherId(e.target.value)}
                            className="mt-1 h-8 text-xs"
                          >
                            <option value="">None</option>
                            {(selectedCustomer.membership.redemptions || []).map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.voucherCode} ({r.reward?.title})
                              </option>
                            ))}
                          </Select>
                        </div>
                      </div>
                    )}

                    {selectedCustomer?.membership?.tier?.discountPercent > 0 && (
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={applyMembershipDiscount}
                          onChange={(e) => setApplyMembershipDiscount(e.target.checked)}
                        />
                        <span>Apply {selectedCustomer.membership.tier.code} Tier Discount ({selectedCustomer.membership.tier.discountPercent}%)</span>
                      </label>
                    )}
                  </div>
                )}

                {/* Tax & Total Breakdown */}
                {preview && (
                  <div className="space-y-1.5 border-t border-[#EFECE6] pt-3 text-sm">
                    <div className="flex justify-between text-[#71717A]">
                      <span>Subtotal</span>
                      <span className="tabular-nums">{formatCurrency(preview.subtotal)}</span>
                    </div>
                    {preview.totalDiscount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Total Discounts</span>
                        <span className="tabular-nums">-{formatCurrency(preview.totalDiscount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-[#71717A]">
                      <span>Taxable Value</span>
                      <span className="tabular-nums">{formatCurrency(preview.taxableAmount)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-[#71717A]">
                      <span>GST (CGST {formatCurrency(preview.cgstTotal)} + SGST {formatCurrency(preview.sgstTotal)})</span>
                      <span className="tabular-nums">{formatCurrency(preview.taxTotal)}</span>
                    </div>
                    <div className="flex justify-between border-t border-[#E5E0D5] pt-2 text-lg font-bold">
                      <span>Grand Total</span>
                      <span className="tabular-nums">{formatCurrency(preview.grandTotal)}</span>
                    </div>
                  </div>
                )}

                {/* Physical Split Payment Builder */}
                {preview && (
                  <div className="space-y-2.5 border-t border-[#EFECE6] pt-3">
                    <div className="flex items-center justify-between">
                      <Label>In-Store Physical Payments</Label>
                      <button
                        type="button"
                        onClick={() =>
                          setPayments((p) => [...p, { method: 'UPI', amount: '', tenderedAmount: '', referenceNumber: '' }])
                        }
                        className="text-xs font-semibold text-[#8A6824] hover:underline cursor-pointer"
                      >
                        + Split Payment
                      </button>
                    </div>

                    {payments.map((pay, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-4">
                          <Select
                            value={pay.method}
                            onChange={(e) =>
                              setPayments((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, method: e.target.value } : x))
                              )
                            }
                            className="h-9 text-xs"
                          >
                            <option value="CASH">Cash</option>
                            <option value="UPI">UPI</option>
                            <option value="CARD">Card</option>
                          </Select>
                        </div>
                        <div className="col-span-4">
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="Amount ₹"
                            value={pay.amount}
                            onChange={(e) =>
                              setPayments((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x))
                              )
                            }
                            className="h-9 text-xs"
                          />
                        </div>
                        <div className="col-span-3">
                          {pay.method === 'CASH' ? (
                            <Input
                              type="number"
                              step="0.01"
                              placeholder="Tendered"
                              value={pay.tenderedAmount}
                              onChange={(e) =>
                                setPayments((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, tenderedAmount: e.target.value } : x))
                                )
                              }
                              className="h-9 text-xs"
                            />
                          ) : (
                            <Input
                              placeholder="Ref #"
                              value={pay.referenceNumber}
                              onChange={(e) =>
                                setPayments((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, referenceNumber: e.target.value } : x))
                                )
                              }
                              className="h-9 text-xs"
                            />
                          )}
                        </div>
                        <div className="col-span-1 text-right">
                          {payments.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setPayments((p) => p.filter((_, i) => i !== idx))}
                              className="text-red-600 cursor-pointer"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                    <div className="flex items-center justify-between text-xs text-[#71717A]">
                      <span>Paid Total: {formatCurrency(paymentTotalEntered)}</span>
                      <span>
                        Remaining: {formatCurrency(Math.max(0, preview.grandTotal - paymentTotalEntered))}
                      </span>
                    </div>

                    <Button
                      variant="gold"
                      size="lg"
                      className="w-full"
                      disabled={checkingOut || Math.abs(paymentTotalEntered - preview.grandTotal) > 0.05}
                      onClick={handleCompleteSale}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {checkingOut ? 'Processing Bill...' : `Complete Physical Sale (${formatCurrency(preview.grandTotal)})`}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        /* Previous Bills & Returns View */
        <Card>
          <CardHeader>
            <CardTitle>Completed Physical Bills &amp; Returns</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E5E0D5] bg-[#FAF8F5] text-xs uppercase text-[#71717A]">
                  <tr>
                    <th className="px-4 py-3">Invoice #</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Payments</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {salesHistory.map((sale) => (
                    <tr key={sale.id}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold">{sale.invoiceNumber}</td>
                      <td className="px-4 py-3 text-xs text-[#71717A]">{formatDateTime(sale.soldAt)}</td>
                      <td className="px-4 py-3">{sale.customer?.fullName || 'Walk-in Guest'}</td>
                      <td className="px-4 py-3 text-xs">
                        {(sale.payments || []).map((p) => `${p.method} ${formatCurrency(p.amount)}`).join(' + ')}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={sale.status === 'COMPLETED' ? 'success' : 'warning'}>
                          {sale.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">{formatCurrency(sale.grandTotal)}</td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <Button size="sm" variant="outline" onClick={() => setCompletedInvoice(sale)}>
                          <Printer className="h-3.5 w-3.5" /> Invoice
                        </Button>
                        {sale.status !== 'FULLY_RETURNED' && (
                          <Button size="sm" variant="secondary" onClick={() => openReturnModal(sale)}>
                            Return / Exchange
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Walk-In Customer Registration Modal */}
      <Modal open={walkInOpen} onClose={() => setWalkInOpen(false)} title="Register Walk-In Customer">
        <form onSubmit={handleRegisterWalkIn} className="space-y-4">
          <div>
            <Label>Full Name</Label>
            <Input
              required
              value={walkInForm.fullName}
              onChange={(e) => setWalkInForm((f) => ({ ...f, fullName: e.target.value }))}
              className="mt-1"
            />
          </div>
          <div>
            <Label>Mobile Number</Label>
            <Input
              required
              placeholder="+91 9876543210"
              value={walkInForm.phone}
              onChange={(e) => setWalkInForm((f) => ({ ...f, phone: e.target.value }))}
              className="mt-1"
            />
          </div>
          <div>
            <Label>Email (Optional)</Label>
            <Input
              type="email"
              value={walkInForm.email}
              onChange={(e) => setWalkInForm((f) => ({ ...f, email: e.target.value }))}
              className="mt-1"
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={walkInForm.marketingOptIn}
              onChange={(e) => setWalkInForm((f) => ({ ...f, marketingOptIn: e.target.checked }))}
            />
            <span>Customer consents to WhatsApp promotional updates</span>
          </label>
          <Button type="submit" variant="gold" className="w-full">Register &amp; Link to Bill</Button>
        </form>
      </Modal>

      {/* Printable Invoice Modal */}
      <Modal
        open={Boolean(completedInvoice)}
        onClose={() => setCompletedInvoice(null)}
        title={`Tax Invoice — ${completedInvoice?.invoiceNumber || ''}`}
      >
        {completedInvoice && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#FAF8F5] p-4 text-xs space-y-1">
              <p className="font-display text-xl font-bold text-[#18181B]">StyleHub Flagship Boutique</p>
              <p>Date: {formatDateTime(completedInvoice.soldAt)}</p>
              <p>Customer: {completedInvoice.customer?.fullName || completedInvoice.invoice?.customerNameSnapshot || 'Walk-in'}</p>
              {completedInvoice.pointsEarned > 0 && (
                <p className="font-semibold text-emerald-700">+{completedInvoice.pointsEarned} Loyalty Points Awarded</p>
              )}
            </div>

            <table className="w-full text-sm">
              <thead className="border-b text-xs text-[#71717A]">
                <tr>
                  <th className="py-2 text-left">Item</th>
                  <th className="py-2 text-center">Qty</th>
                  <th className="py-2 text-right">GST</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {completedInvoice.items?.map((it) => (
                  <tr key={it.id}>
                    <td className="py-2">
                      <p className="font-medium">{it.productNameSnapshot}</p>
                      <p className="text-[11px] text-[#71717A]">{it.sizeSnapshot}/{it.colorSnapshot} • {it.variantSkuSnapshot}</p>
                    </td>
                    <td className="py-2 text-center">{it.quantity}</td>
                    <td className="py-2 text-right text-xs">{it.gstRateSnapshot}%</td>
                    <td className="py-2 text-right font-semibold tabular-nums">{formatCurrency(it.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatCurrency(completedInvoice.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>CGST + SGST</span>
                <span>{formatCurrency(completedInvoice.taxTotal)}</span>
              </div>
              <div className="flex justify-between text-lg font-bold">
                <span>Grand Total Paid</span>
                <span>{formatCurrency(completedInvoice.grandTotal)}</span>
              </div>
              <div className="pt-2 text-xs text-[#71717A]">
                Payments:{' '}
                {(completedInvoice.payments || [])
                  .map((p) => `${p.method} ${formatCurrency(p.amount)}${p.changeGiven ? ` (Change ${formatCurrency(p.changeGiven)})` : ''}`)
                  .join(' | ')}
              </div>
            </div>

            <Button onClick={() => window.print()} className="no-print w-full">
              <Printer className="h-4 w-4" /> Print Store Invoice
            </Button>
          </div>
        )}
      </Modal>

      {/* Return / Exchange Modal */}
      <Modal
        open={Boolean(returnModalSale)}
        onClose={() => setReturnModalSale(null)}
        title={`Process Return / Exchange — ${returnModalSale?.invoiceNumber || ''}`}
      >
        {returnModalSale && (
          <form onSubmit={handleProcessReturn} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Type</Label>
                <Select
                  value={returnForm.returnType}
                  onChange={(e) => setReturnForm((f) => ({ ...f, returnType: e.target.value }))}
                  className="mt-1"
                >
                  <option value="RETURN">Return &amp; Refund</option>
                  <option value="EXCHANGE">In-Store Exchange</option>
                </Select>
              </div>
              <div>
                <Label>Refund Mode</Label>
                <Select
                  value={returnForm.refundMethod}
                  onChange={(e) => setReturnForm((f) => ({ ...f, refundMethod: e.target.value }))}
                  className="mt-1"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card Reversal</option>
                  <option value="STORE_EXCHANGE">Store Exchange</option>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Select Quantities to Return</Label>
              {returnModalSale.items?.map((it) => {
                const maxReturnable = it.quantity - it.returnedQty;
                return (
                  <div key={it.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                    <div>
                      <p className="font-medium">{it.productNameSnapshot}</p>
                      <p className="text-xs text-[#71717A]">
                        {it.sizeSnapshot}/{it.colorSnapshot} • Returnable: {maxReturnable}
                      </p>
                    </div>
                    <Input
                      type="number"
                      min="0"
                      max={maxReturnable}
                      value={returnQtyMap[it.id] || 0}
                      onChange={(e) =>
                        setReturnQtyMap((prev) => ({ ...prev, [it.id]: Number(e.target.value) }))
                      }
                      className="w-20"
                    />
                  </div>
                );
              })}
            </div>

            <div>
              <Label>Reason</Label>
              <Input
                placeholder="Size mismatch, color preference..."
                value={returnForm.reason}
                onChange={(e) => setReturnForm((f) => ({ ...f, reason: e.target.value }))}
                className="mt-1"
              />
            </div>

            <Button type="submit" variant="destructive" className="w-full">
              Confirm Return &amp; Restock Inventory
            </Button>
          </form>
        )}
      </Modal>
    </div>
  );
}
