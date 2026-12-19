import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit, Archive, Upload, Trash2 } from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { useToast } from '@/context/ToastContext';
import { formatCurrency } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select, Textarea } from '@/components/ui/FormControls';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';

export function ProductsAdminPage() {
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [uploading, setUploading] = useState(false);

  const emptyForm = {
    name: '',
    skuPrefix: '',
    description: '',
    categoryId: '',
    brandId: '',
    gender: 'UNISEX',
    collectionType: 'CASUAL',
    basePrice: '',
    tagsText: '',
    isFeatured: false,
    isNewArrival: true,
    isActive: true,
    images: [{ url: '', isPrimary: true }],
    variants: [
      { sku: '', barcode: '', size: 'M', color: 'Black', colorHex: '#18181B', price: '', costPrice: '', initialStock: 10 }
    ]
  };
  const [form, setForm] = useState(emptyForm);

  const loadAll = useCallback(async () => {
    const [pRes, cRes, bRes] = await Promise.all([
      api.get('/products?includeInactive=true&limit=100'),
      api.get('/categories?includeInactive=true'),
      api.get('/brands?includeInactive=true')
    ]);
    setProducts(pRes.data.data || []);
    setCategories(cRes.data.data || []);
    setBrands(bRes.data.data || []);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      ...emptyForm,
      categoryId: categories[0]?.id || '',
      brandId: brands[0]?.id || ''
    });
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditingId(p.id);
    setForm({
      name: p.name,
      skuPrefix: p.skuPrefix,
      description: p.description,
      categoryId: p.categoryId,
      brandId: p.brandId,
      gender: p.gender,
      collectionType: p.collectionType,
      basePrice: String(p.basePrice),
      tagsText: (p.tags || []).join(', '),
      isFeatured: p.isFeatured,
      isNewArrival: p.isNewArrival,
      isActive: p.isActive,
      images: p.images?.length ? p.images.map((i) => ({ url: i.url, publicId: i.publicId, isPrimary: i.isPrimary })) : [{ url: '', isPrimary: true }],
      variants: (p.variants || []).map((v) => ({
        id: v.id,
        sku: v.sku,
        barcode: v.barcode,
        size: v.size,
        color: v.color,
        colorHex: v.colorHex || '#18181B',
        price: String(v.price),
        costPrice: String(v.costPrice),
        initialStock: v.stockQty,
        minStockThreshold: v.minStockThreshold
      }))
    });
    setModalOpen(true);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post('/products/upload-image', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const uploaded = res.data.data;
      setForm((prev) => ({
        ...prev,
        images: [
          ...prev.images.filter((i) => i.url),
          { url: uploaded.url, publicId: uploaded.publicId, isPrimary: prev.images.every((i) => !i.url) }
        ]
      }));
      toast.success(`Image uploaded via ${uploaded.provider}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Image upload failed'));
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        name: form.name,
        skuPrefix: form.skuPrefix,
        description: form.description,
        categoryId: form.categoryId,
        brandId: form.brandId,
        gender: form.gender,
        collectionType: form.collectionType,
        basePrice: Number(form.basePrice),
        tags: form.tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        isFeatured: form.isFeatured,
        isNewArrival: form.isNewArrival,
        isActive: form.isActive,
        images: form.images.filter((i) => i.url.trim()),
        variants: form.variants.map((v) => ({
          ...(v.id ? { id: v.id } : {}),
          sku: v.sku,
          barcode: v.barcode,
          size: v.size,
          color: v.color,
          colorHex: v.colorHex,
          price: Number(v.price || form.basePrice),
          costPrice: Number(v.costPrice || 0),
          initialStock: Number(v.initialStock || 0),
          minStockThreshold: Number(v.minStockThreshold ?? 5),
          isActive: true
        }))
      };

      if (editingId) {
        await api.put(`/products/${editingId}`, payload);
        toast.success('Product updated');
      } else {
        await api.post('/products', payload);
        toast.success('Product created with inventory');
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to save product'));
    }
  };

  const handleArchive = async (id) => {
    try {
      await api.delete(`/products/${id}`);
      toast.info('Product archived');
      await loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold">Products &amp; Variants</h1>
          <p className="text-sm text-[#71717A]">Manage catalog SKUs, barcodes, sizes, colours &amp; Cloudinary imagery</p>
        </div>
        <Button variant="gold" onClick={openCreate}>
          <Plus className="h-4 w-4" /> Add New Garment
        </Button>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E5E0D5] bg-[#FAF8F5] text-xs uppercase text-[#71717A]">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Category / Brand</th>
                <th className="px-4 py-3">Variants</th>
                <th className="px-4 py-3">Total Stock</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6]">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={p.images?.[0]?.url || 'https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?auto=format&fit=crop&w=200&q=80'}
                        alt={p.name}
                        className="h-12 w-10 rounded object-cover bg-[#EFECE6]"
                      />
                      <div>
                        <p className="font-semibold">{p.name}</p>
                        <p className="font-mono text-xs text-[#71717A]">{p.skuPrefix}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p className="font-medium">{p.category?.name}</p>
                    <p className="text-[#71717A]">{p.brand?.name} • {p.gender}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">{p.variants?.length || 0} variants</td>
                  <td className="px-4 py-3">
                    <Badge variant={p.totalStock === 0 ? 'danger' : p.totalStock < 10 ? 'warning' : 'success'}>
                      {p.totalStock} units
                    </Badge>
                  </td>
                  <td className="px-4 py-3 font-semibold tabular-nums">{formatCurrency(p.basePrice)}</td>
                  <td className="px-4 py-3">
                    <Badge variant={p.isActive ? 'success' : 'secondary'}>
                      {p.isActive ? 'Active' : 'Archived'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1">
                    <Button size="sm" variant="outline" onClick={() => openEdit(p)}>
                      <Edit className="h-3.5 w-3.5" />
                    </Button>
                    {p.isActive && (
                      <Button size="sm" variant="ghost" onClick={() => handleArchive(p.id)}>
                        <Archive className="h-3.5 w-3.5 text-red-700" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Product' : 'Create Product'}
        maxWidth="max-w-4xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label>Product Name</Label>
              <Input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label>SKU Prefix</Label>
              <Input required value={form.skuPrefix} onChange={(e) => setForm((f) => ({ ...f, skuPrefix: e.target.value }))} className="mt-1" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <Label>Category</Label>
              <Select value={form.categoryId} onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))} className="mt-1">
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div>
              <Label>Brand</Label>
              <Select value={form.brandId} onChange={(e) => setForm((f) => ({ ...f, brandId: e.target.value }))} className="mt-1">
                {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </div>
            <div>
              <Label>Gender</Label>
              <Select value={form.gender} onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))} className="mt-1">
                <option value="MEN">Men</option>
                <option value="WOMEN">Women</option>
                <option value="KIDS">Kids</option>
                <option value="UNISEX">Unisex</option>
              </Select>
            </div>
            <div>
              <Label>Collection</Label>
              <Select value={form.collectionType} onChange={(e) => setForm((f) => ({ ...f, collectionType: e.target.value }))} className="mt-1">
                <option value="NEW_ARRIVAL">New Arrival</option>
                <option value="ETHNIC">Ethnic</option>
                <option value="WESTERN">Western</option>
                <option value="FEATURED">Featured</option>
                <option value="CASUAL">Casual</option>
                <option value="FORMAL">Formal</option>
                <option value="ACCESSORIES">Accessories</option>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Base Price (₹)</Label>
              <Input type="number" required value={form.basePrice} onChange={(e) => setForm((f) => ({ ...f, basePrice: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label>Tags (comma separated)</Label>
              <Input placeholder="shirt, linen, festive" value={form.tagsText} onChange={(e) => setForm((f) => ({ ...f, tagsText: e.target.value }))} className="mt-1" />
            </div>
          </div>

          <div>
            <Label>Description</Label>
            <Textarea required value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} className="mt-1" />
          </div>

          <div className="flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.isNewArrival} onChange={(e) => setForm((f) => ({ ...f, isNewArrival: e.target.checked }))} /> New Arrival</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.isFeatured} onChange={(e) => setForm((f) => ({ ...f, isFeatured: e.target.checked }))} /> Featured</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} /> Active in Store</label>
          </div>

          {/* Images */}
          <div className="space-y-2 rounded-xl border border-[#E5E0D5] p-3">
            <div className="flex items-center justify-between">
              <Label>Product Images (URL or Upload to Cloudinary)</Label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#EFECE6] px-3 py-1 text-xs font-medium hover:bg-[#E4DFD5]">
                <Upload className="h-3.5 w-3.5" />
                {uploading ? 'Uploading...' : 'Upload Image'}
                <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
              </label>
            </div>
            {form.images.map((img, idx) => (
              <div key={idx} className="flex gap-2">
                <Input
                  placeholder="https://..."
                  value={img.url}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      images: f.images.map((x, i) => (i === idx ? { ...x, url: e.target.value } : x))
                    }))
                  }
                />
                {form.images.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setForm((f) => ({ ...f, images: f.images.filter((_, i) => i !== idx) }))}
                  >
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                )}
              </div>
            ))}
          </div>

          {/* Variants */}
          <div className="space-y-2 rounded-xl border border-[#E5E0D5] p-3">
            <div className="flex items-center justify-between">
              <Label>Size &amp; Colour Variants</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    variants: [
                      ...f.variants,
                      { sku: '', barcode: '', size: 'L', color: 'Black', colorHex: '#18181B', price: f.basePrice || '', costPrice: '0', initialStock: 5 }
                    ]
                  }))
                }
              >
                + Add Variant
              </Button>
            </div>
            {form.variants.map((v, idx) => (
              <div key={idx} className="grid grid-cols-7 gap-2 items-center">
                <Input placeholder="SKU" required value={v.sku} onChange={(e) => setForm((f) => ({ ...f, variants: f.variants.map((x, i) => i === idx ? { ...x, sku: e.target.value } : x) }))} />
                <Input placeholder="Barcode" required value={v.barcode} onChange={(e) => setForm((f) => ({ ...f, variants: f.variants.map((x, i) => i === idx ? { ...x, barcode: e.target.value } : x) }))} />
                <Input placeholder="Size" required value={v.size} onChange={(e) => setForm((f) => ({ ...f, variants: f.variants.map((x, i) => i === idx ? { ...x, size: e.target.value } : x) }))} />
                <Input placeholder="Colour" required value={v.color} onChange={(e) => setForm((f) => ({ ...f, variants: f.variants.map((x, i) => i === idx ? { ...x, color: e.target.value } : x) }))} />
                <Input type="number" placeholder="Price" required value={v.price} onChange={(e) => setForm((f) => ({ ...f, variants: f.variants.map((x, i) => i === idx ? { ...x, price: e.target.value } : x) }))} />
                <Input type="number" placeholder="Cost" value={v.costPrice} onChange={(e) => setForm((f) => ({ ...f, variants: f.variants.map((x, i) => i === idx ? { ...x, costPrice: e.target.value } : x) }))} />
                <Input type="number" placeholder="Qty" disabled={Boolean(v.id)} value={v.initialStock} onChange={(e) => setForm((f) => ({ ...f, variants: f.variants.map((x, i) => i === idx ? { ...x, initialStock: e.target.value } : x) }))} />
              </div>
            ))}
          </div>

          <Button type="submit" variant="gold" className="w-full">
            {editingId ? 'Save Product Changes' : 'Create Product'}
          </Button>
        </form>
      </Modal>
    </div>
  );
}
