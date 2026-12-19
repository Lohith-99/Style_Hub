import React, { useCallback, useEffect, useState } from 'react';
import { PackagePlus, Sliders, ArrowLeftRight, Building2 } from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { formatCurrency, formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';

export function InventoryPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('STOCK'); // STOCK | MOVEMENTS | SUPPLIERS
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [movements, setMovements] = useState([]);
  const [suppliers, setSuppliers] = useState([]);

  // Modals
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustForm, setAdjustForm] = useState({ quantityDelta: 1, reason: '', location: 'SHOP_FLOOR' });
  const [transferTarget, setTransferTarget] = useState(null);
  const [transferForm, setTransferForm] = useState({ quantity: 1, direction: 'BACKROOM_TO_FLOOR' });
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptForm, setReceiptForm] = useState({ supplierId: '', notes: '', variantId: '', quantity: 5, unitCost: 1000 });
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [supplierForm, setSupplierForm] = useState({ name: '', contactPerson: '', phone: '', email: '', gstin: '' });

  const loadData = useCallback(async () => {
    const [invRes, movRes, supRes] = await Promise.all([
      api.get(`/inventory${statusFilter ? `?status=${statusFilter}` : ''}`),
      api.get('/inventory/movements?limit=40'),
      api.get('/inventory/suppliers')
    ]);
    setItems(invRes.data.data?.items || []);
    setSummary(invRes.data.data?.summary || null);
    setMovements(movRes.data.data || []);
    setSuppliers(supRes.data.data || []);
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAdjust = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory/adjustments', {
        variantId: adjustTarget.variantId,
        quantityDelta: Number(adjustForm.quantityDelta),
        reason: adjustForm.reason,
        location: adjustForm.location
      });
      toast.success('Stock adjusted');
      setAdjustTarget(null);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory/transfers', {
        variantId: transferTarget.variantId,
        quantity: Number(transferForm.quantity),
        direction: transferForm.direction
      });
      toast.success('Internal stock transfer recorded');
      setTransferTarget(null);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleRecordReceipt = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory/receipts', {
        supplierId: receiptForm.supplierId || suppliers[0]?.id,
        notes: receiptForm.notes,
        items: [
          {
            variantId: receiptForm.variantId || items[0]?.variantId,
            quantity: Number(receiptForm.quantity),
            unitCost: Number(receiptForm.unitCost)
          }
        ]
      });
      toast.success('Supplier stock receipt recorded!');
      setReceiptOpen(false);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleCreateSupplier = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory/suppliers', supplierForm);
      toast.success('Supplier added');
      setSupplierOpen(false);
      setSupplierForm({ name: '', contactPerson: '', phone: '', email: '', gstin: '' });
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold">Inventory &amp; Stock Control</h1>
          <p className="text-sm text-[#71717A]">Variant-wise stock, shop floor vs backroom allocation, receipts &amp; valuation</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <>
              <Button variant="gold" onClick={() => setReceiptOpen(true)}>
                <PackagePlus className="h-4 w-4" /> Receive Supplier Stock
              </Button>
              <Button variant="outline" onClick={() => setSupplierOpen(true)}>
                <Building2 className="h-4 w-4" /> Add Supplier
              </Button>
            </>
          )}
        </div>
      </div>

      {summary && (
        <div className="grid gap-4 sm:grid-cols-4">
          <Card><CardContent className="p-4"><p className="text-xs text-[#71717A]">TOTAL UNITS</p><p className="mt-1 text-2xl font-bold tabular-nums">{summary.totalUnits}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-xs text-[#71717A]">COST VALUATION</p><p className="mt-1 text-2xl font-bold tabular-nums">{formatCurrency(summary.totalCostValuation)}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-xs text-[#71717A]">RETAIL VALUATION</p><p className="mt-1 text-2xl font-bold tabular-nums">{formatCurrency(summary.totalRetailValuation)}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-xs text-[#71717A]">ALERTS</p><p className="mt-1 text-2xl font-bold text-amber-700">{summary.lowStockCount} Low / {summary.outOfStockCount} Out</p></CardContent></Card>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button variant={tab === 'STOCK' ? 'default' : 'outline'} size="sm" onClick={() => setTab('STOCK')}>Current Stock</Button>
          <Button variant={tab === 'MOVEMENTS' ? 'default' : 'outline'} size="sm" onClick={() => setTab('MOVEMENTS')}>Movement Ledger</Button>
          <Button variant={tab === 'SUPPLIERS' ? 'default' : 'outline'} size="sm" onClick={() => setTab('SUPPLIERS')}>Suppliers ({suppliers.length})</Button>
        </div>
        {tab === 'STOCK' && (
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-48 h-9 text-xs">
            <option value="">All Stock States</option>
            <option value="IN_STOCK">Healthy Stock</option>
            <option value="LOW_STOCK">Low Stock Alerts</option>
            <option value="OUT_OF_STOCK">Out of Stock</option>
          </Select>
        )}
      </div>

      {tab === 'STOCK' && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E5E0D5] bg-[#FAF8F5] text-xs uppercase text-[#71717A]">
                <tr>
                  <th className="px-4 py-3">Garment / SKU</th>
                  <th className="px-4 py-3">Variant</th>
                  <th className="px-4 py-3 text-center">Floor / Back</th>
                  <th className="px-4 py-3 text-center">Total Qty</th>
                  <th className="px-4 py-3 text-right">Valuation</th>
                  <th className="px-4 py-3">State</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {items.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{inv.variant.product.name}</p>
                      <p className="font-mono text-xs text-[#71717A]">{inv.variant.sku}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">{inv.variant.size} / {inv.variant.color}</td>
                    <td className="px-4 py-3 text-center text-xs tabular-nums">{inv.shopFloorQty} / {inv.backroomQty}</td>
                    <td className="px-4 py-3 text-center font-bold tabular-nums">{inv.quantity}</td>
                    <td className="px-4 py-3 text-right text-xs tabular-nums">{formatCurrency(inv.retailValuation)}</td>
                    <td className="px-4 py-3">
                      <Badge variant={inv.stockState === 'OUT_OF_STOCK' ? 'danger' : inv.stockState === 'LOW_STOCK' ? 'warning' : 'success'}>
                        {inv.stockState}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <Button size="sm" variant="outline" onClick={() => setTransferTarget(inv)} title="Transfer Floor/Backroom">
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                      </Button>
                      {isAdmin && (
                        <Button size="sm" variant="secondary" onClick={() => setAdjustTarget(inv)} title="Adjust Stock">
                          <Sliders className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'MOVEMENTS' && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E5E0D5] bg-[#FAF8F5] text-xs uppercase text-[#71717A]">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Product / SKU</th>
                  <th className="px-4 py-3 text-right">Delta</th>
                  <th className="px-4 py-3 text-right">New Qty</th>
                  <th className="px-4 py-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2.5 text-xs text-[#71717A]">{formatDateTime(m.createdAt)}</td>
                    <td className="px-4 py-2.5"><Badge variant="outline">{m.type}</Badge></td>
                    <td className="px-4 py-2.5 text-xs">
                      <strong>{m.variant?.product?.name}</strong> ({m.variant?.sku})
                    </td>
                    <td className={`px-4 py-2.5 text-right font-bold tabular-nums ${m.quantityDelta >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                      {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{m.newQty}</td>
                    <td className="px-4 py-2.5 text-xs text-[#52525B]">{m.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'SUPPLIERS' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {suppliers.map((sup) => (
            <Card key={sup.id}>
              <CardHeader><CardTitle className="text-base">{sup.name}</CardTitle></CardHeader>
              <CardContent className="text-xs text-[#52525B] space-y-1">
                <p>Contact: {sup.contactPerson || '—'}</p>
                <p>Phone: {sup.phone || '—'}</p>
                <p>GSTIN: {sup.gstin || '—'}</p>
                <p>Receipts Logged: <strong>{sup._count?.stockReceipts || 0}</strong></p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Adjust Stock Modal */}
      <Modal open={Boolean(adjustTarget)} onClose={() => setAdjustTarget(null)} title="Adjust Variant Stock">
        {adjustTarget && (
          <form onSubmit={handleAdjust} className="space-y-4">
            <p className="text-sm font-medium">
              {adjustTarget.variant.product.name} ({adjustTarget.variant.sku}) — Current: {adjustTarget.quantity}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Quantity Delta (+/-)</Label>
                <Input type="number" required value={adjustForm.quantityDelta} onChange={(e) => setAdjustForm((f) => ({ ...f, quantityDelta: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label>Zone</Label>
                <Select value={adjustForm.location} onChange={(e) => setAdjustForm((f) => ({ ...f, location: e.target.value }))} className="mt-1">
                  <option value="SHOP_FLOOR">Shop Floor</option>
                  <option value="BACKROOM">Backroom</option>
                </Select>
              </div>
            </div>
            <div>
              <Label>Audit Reason</Label>
              <Input required placeholder="Cycle count correction, damaged..." value={adjustForm.reason} onChange={(e) => setAdjustForm((f) => ({ ...f, reason: e.target.value }))} className="mt-1" />
            </div>
            <Button type="submit" variant="gold" className="w-full">Apply Adjustment</Button>
          </form>
        )}
      </Modal>

      {/* Transfer Modal */}
      <Modal open={Boolean(transferTarget)} onClose={() => setTransferTarget(null)} title="Internal Rack Transfer">
        {transferTarget && (
          <form onSubmit={handleTransfer} className="space-y-4">
            <p className="text-sm">Floor: {transferTarget.shopFloorQty} • Backroom: {transferTarget.backroomQty}</p>
            <div>
              <Label>Direction</Label>
              <Select value={transferForm.direction} onChange={(e) => setTransferForm((f) => ({ ...f, direction: e.target.value }))} className="mt-1">
                <option value="BACKROOM_TO_FLOOR">Backroom → Shop Floor Display</option>
                <option value="FLOOR_TO_BACKROOM">Shop Floor → Backroom Storage</option>
              </Select>
            </div>
            <div>
              <Label>Units</Label>
              <Input type="number" min="1" required value={transferForm.quantity} onChange={(e) => setTransferForm((f) => ({ ...f, quantity: e.target.value }))} className="mt-1" />
            </div>
            <Button type="submit" className="w-full">Record Transfer</Button>
          </form>
        )}
      </Modal>

      {/* Stock Receipt Modal */}
      <Modal open={receiptOpen} onClose={() => setReceiptOpen(false)} title="Record Supplier Stock Receipt">
        <form onSubmit={handleRecordReceipt} className="space-y-4">
          <div>
            <Label>Supplier</Label>
            <Select value={receiptForm.supplierId || suppliers[0]?.id || ''} onChange={(e) => setReceiptForm((f) => ({ ...f, supplierId: e.target.value }))} className="mt-1">
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
          <div>
            <Label>Variant Received</Label>
            <Select value={receiptForm.variantId || items[0]?.variantId || ''} onChange={(e) => setReceiptForm((f) => ({ ...f, variantId: e.target.value }))} className="mt-1">
              {items.map((i) => (
                <option key={i.variantId} value={i.variantId}>
                  {i.variant.product.name} ({i.variant.size}/{i.variant.color})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Quantity Received</Label>
              <Input type="number" min="1" required value={receiptForm.quantity} onChange={(e) => setReceiptForm((f) => ({ ...f, quantity: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label>Unit Cost (₹)</Label>
              <Input type="number" min="0" required value={receiptForm.unitCost} onChange={(e) => setReceiptForm((f) => ({ ...f, unitCost: e.target.value }))} className="mt-1" />
            </div>
          </div>
          <div>
            <Label>Notes</Label>
            <Input value={receiptForm.notes} onChange={(e) => setReceiptForm((f) => ({ ...f, notes: e.target.value }))} className="mt-1" />
          </div>
          <Button type="submit" variant="gold" className="w-full">Receive &amp; Update Stock</Button>
        </form>
      </Modal>

      {/* Supplier Modal */}
      <Modal open={supplierOpen} onClose={() => setSupplierOpen(false)} title="Add Supplier">
        <form onSubmit={handleCreateSupplier} className="space-y-3">
          <div><Label>Company Name</Label><Input required value={supplierForm.name} onChange={(e) => setSupplierForm((s) => ({ ...s, name: e.target.value }))} className="mt-1" /></div>
          <div><Label>Contact Person</Label><Input value={supplierForm.contactPerson} onChange={(e) => setSupplierForm((s) => ({ ...s, contactPerson: e.target.value }))} className="mt-1" /></div>
          <div><Label>Phone</Label><Input value={supplierForm.phone} onChange={(e) => setSupplierForm((s) => ({ ...s, phone: e.target.value }))} className="mt-1" /></div>
          <div><Label>GSTIN</Label><Input value={supplierForm.gstin} onChange={(e) => setSupplierForm((s) => ({ ...s, gstin: e.target.value }))} className="mt-1" /></div>
          <Button type="submit" variant="gold" className="w-full">Create Supplier</Button>
        </form>
      </Modal>
    </div>
  );
}
