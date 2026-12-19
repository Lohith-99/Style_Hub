import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Shirt, CheckCircle2, AlertTriangle, Store, Sparkles } from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { useTrials } from '@/context/TrialContext';
import { formatCurrency } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Textarea } from '@/components/ui/FormControls';
import { Skeleton } from '@/components/ui/Modal';

export function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToTrialList } = useTrials();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [notes, setNotes] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/products/${id}`)
      .then((res) => {
        const prod = res.data.data;
        setProduct(prod);
        const firstInStock = prod.variants?.find((v) => v.stockQty > 0) || prod.variants?.[0];
        if (firstInStock) {
          setSelectedColor(firstInStock.color);
          setSelectedSize(firstInStock.size);
        }
      })
      .catch((err) => setError(getApiErrorMessage(err, 'Product not found')))
      .finally(() => setLoading(false));
  }, [id]);

  const matchingVariant = useMemo(() => {
    if (!product?.variants) return null;
    return (
      product.variants.find((v) => v.color === selectedColor && v.size === selectedSize) ||
      product.variants.find((v) => v.size === selectedSize) ||
      product.variants[0]
    );
  }, [product, selectedColor, selectedSize]);

  const handleAddTrial = async () => {
    if (!matchingVariant) return;
    setAdding(true);
    const ok = await addToTrialList({
      productId: product.id,
      variantId: matchingVariant.id,
      notes: notes || undefined
    });
    setAdding(false);
    if (ok) setNotes('');
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <Skeleton className="h-[480px] w-full" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="text-lg font-semibold">{error || 'Garment unavailable'}</p>
        <Button className="mt-4" onClick={() => navigate('/catalog')}>Back to Catalog</Button>
      </div>
    );
  }

  const images = product.images?.length
    ? product.images
    : [{ url: 'https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?auto=format&fit=crop&w=900&q=80', altText: product.name }];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Link to="/catalog" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-[#52525B] hover:text-[#18181B]">
        <ArrowLeft className="h-4 w-4" /> Back to Boutique Catalog
      </Link>

      <div className="grid gap-10 lg:grid-cols-12">
        {/* Image Gallery */}
        <div className="lg:col-span-6 space-y-3">
          <div className="aspect-[4/5] overflow-hidden rounded-2xl border border-[#E5E0D5] bg-[#EFECE6]">
            <img
              src={images[activeImageIdx]?.url}
              alt={images[activeImageIdx]?.altText || product.name}
              className="h-full w-full object-cover"
            />
          </div>
          {images.length > 1 && (
            <div className="flex gap-3">
              {images.map((img, idx) => (
                <button
                  key={img.id || idx}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`h-20 w-16 overflow-hidden rounded-lg border-2 cursor-pointer ${
                    idx === activeImageIdx ? 'border-[#C5A059]' : 'border-transparent'
                  }`}
                >
                  <img src={img.url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details & Variant Selector */}
        <div className="lg:col-span-6 space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{product.category?.name}</Badge>
              <Badge variant="outline">{product.brand?.name}</Badge>
              {product.isNewArrival && <Badge variant="gold">New Arrival</Badge>}
            </div>
            <h1 className="mt-3 font-display text-4xl font-semibold text-[#18181B]">{product.name}</h1>
            <p className="mt-1 text-xs text-[#71717A]">
              Collection SKU: {matchingVariant?.sku || product.skuPrefix}
            </p>
            <p className="mt-4 text-3xl font-bold tabular-nums text-[#18181B]">
              {formatCurrency(matchingVariant?.price || product.basePrice)}
            </p>
            <p className="text-xs text-[#71717A]">Inclusive of boutique curation; applicable GST calculated at in-store counter</p>
          </div>

          <p className="leading-relaxed text-[#3F3F46]">{product.description}</p>

          {/* Colour Selector */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
              Colour: <span className="text-[#18181B]">{selectedColor}</span>
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(product.availableColors || []).map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => {
                    setSelectedColor(c.name);
                    const v = product.variants.find((x) => x.color === c.name && x.stockQty > 0) || product.variants.find((x) => x.color === c.name);
                    if (v) setSelectedSize(v.size);
                  }}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm cursor-pointer ${
                    selectedColor === c.name
                      ? 'border-[#18181B] bg-[#18181B] text-white'
                      : 'border-[#D6D0C4] bg-white text-[#18181B] hover:bg-[#EFECE6]'
                  }`}
                >
                  <span className="h-3.5 w-3.5 rounded-full border border-white/40" style={{ backgroundColor: c.hex }} />
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          {/* Size Selector */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
              Select Size
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(product.availableSizes || []).map((sz) => {
                const variantForSize = product.variants.find((v) => v.color === selectedColor && v.size === sz);
                const qty = variantForSize ? variantForSize.stockQty : 0;
                return (
                  <button
                    key={sz}
                    type="button"
                    disabled={!variantForSize}
                    onClick={() => setSelectedSize(sz)}
                    className={`min-w-12 rounded-lg border px-3.5 py-2 text-sm font-medium cursor-pointer disabled:opacity-40 ${
                      selectedSize === sz
                        ? 'border-[#C5A059] bg-[#C5A059] text-[#18181B] font-bold'
                        : 'border-[#D6D0C4] bg-white text-[#18181B] hover:bg-[#EFECE6]'
                    }`}
                  >
                    {sz}
                    <span className="ml-1 text-[10px] opacity-75">({qty})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Real Stock Availability Box */}
          <div className="rounded-xl border border-[#E5E0D5] bg-white p-4">
            {matchingVariant && matchingVariant.stockQty > 0 ? (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-700">
                  <CheckCircle2 className="h-5 w-5" />
                  <div>
                    <p className="text-sm font-semibold">
                      Available in Store ({matchingVariant.stockQty} units ready)
                    </p>
                    <p className="text-xs text-[#71717A]">
                      {matchingVariant.shopFloorQty} on display rack • {matchingVariant.backroomQty} in stockroom
                    </p>
                  </div>
                </div>
                {matchingVariant.stockQty <= matchingVariant.minStockThreshold && (
                  <Badge variant="warning">Few Left</Badge>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-red-700">
                <AlertTriangle className="h-5 w-5" />
                <p className="text-sm font-semibold">Currently out of stock in {selectedColor} / {selectedSize}</p>
              </div>
            )}
          </div>

          {/* Trial List Action (NO online cart/checkout) */}
          <div className="space-y-3 rounded-2xl border border-[#C5A059]/40 bg-[#EFECE6]/60 p-5">
            <Textarea
              placeholder="Optional styling note for trial room (e.g. 'Please bring belt to pair')"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-[64px] bg-white"
            />
            <div className="flex flex-wrap gap-3">
              <Button
                variant="gold"
                size="lg"
                className="flex-1"
                disabled={!matchingVariant || matchingVariant.stockQty <= 0 || adding}
                onClick={handleAddTrial}
              >
                <Shirt className="h-4 w-4" />
                {adding ? 'Adding...' : 'Add to In-Store Trial List'}
              </Button>
              <Link to="/trial-list">
                <Button variant="outline" size="lg">
                  View Trial List
                </Button>
              </Link>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-[#52525B]">
              <Store className="h-3.5 w-3.5 text-[#8A6824]" />
              Adding to your trial list does not reserve stock or charge online. Try it in our fitting suites and pay physically at the store counter.
            </p>
          </div>

          {product.tags?.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2">
              <Sparkles className="h-3.5 w-3.5 text-[#C5A059]" />
              {product.tags.map((tag) => (
                <span key={tag} className="rounded-full bg-[#EFECE6] px-2.5 py-0.5 text-xs text-[#52525B]">
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
