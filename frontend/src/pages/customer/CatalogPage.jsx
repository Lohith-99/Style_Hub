import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, Shirt, CheckCircle2, XCircle } from 'lucide-react';
import api from '@/services/api';
import { formatCurrency } from '@/utils/format';
import { Input, Select } from '@/components/ui/FormControls';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState, Skeleton } from '@/components/ui/Modal';

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState({
    q: searchParams.get('q') || '',
    category: searchParams.get('category') || '',
    gender: searchParams.get('gender') || '',
    collectionType: searchParams.get('collectionType') || '',
    brand: searchParams.get('brand') || '',
    size: searchParams.get('size') || '',
    color: searchParams.get('color') || '',
    minPrice: searchParams.get('minPrice') || '',
    maxPrice: searchParams.get('maxPrice') || '',
    inStock: searchParams.get('inStock') === 'true',
    newArrivals: searchParams.get('newArrivals') === 'true'
  });

  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      gender: searchParams.get('gender') || '',
      collectionType: searchParams.get('collectionType') || '',
      newArrivals: searchParams.get('newArrivals') === 'true'
    }));
  }, [searchParams]);

  useEffect(() => {
    Promise.all([api.get('/categories'), api.get('/brands')]).then(([c, b]) => {
      setCategories(c.data.data || []);
      setBrands(b.data.data || []);
    });
  }, []);

  useEffect(() => {
    const fetchProducts = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (filters.q) params.set('q', filters.q);
        if (filters.category) params.set('category', filters.category);
        if (filters.gender) params.set('gender', filters.gender);
        if (filters.collectionType) params.set('collectionType', filters.collectionType);
        if (filters.brand) params.set('brand', filters.brand);
        if (filters.size) params.set('size', filters.size);
        if (filters.color) params.set('color', filters.color);
        if (filters.minPrice) params.set('minPrice', filters.minPrice);
        if (filters.maxPrice) params.set('maxPrice', filters.maxPrice);
        if (filters.inStock) params.set('inStock', 'true');
        if (filters.newArrivals) params.set('newArrivals', 'true');
        params.set('limit', '48');

        const res = await api.get(`/products?${params.toString()}`);
        setProducts(res.data.data || []);
      } finally {
        setLoading(false);
      }
    };

    const timer = setTimeout(fetchProducts, 200);
    return () => clearTimeout(timer);
  }, [filters]);

  const clearFilters = () => {
    setFilters({
      q: '',
      category: '',
      gender: '',
      collectionType: '',
      brand: '',
      size: '',
      color: '',
      minPrice: '',
      maxPrice: '',
      inStock: false,
      newArrivals: false
    });
    setSearchParams({});
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col justify-between gap-4 border-b border-[#E5E0D5] pb-6 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8A6824]">
            Live Physical Store Inventory
          </p>
          <h1 className="mt-1 font-display text-4xl font-semibold text-[#18181B]">
            Boutique Catalog
          </h1>
          <p className="mt-1 text-sm text-[#71717A]">
            Check real-time sizes, colours &amp; shelf stock, then add pieces to your in-store Trial List.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="absolute left-3 top-3 h-4 w-4 text-[#A1A1AA]" />
          <Input
            placeholder="Search shirts, black jeans, SKU..."
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
            className="pl-9"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="mb-8 rounded-2xl border border-[#E5E0D5] bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#52525B]">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#C5A059]" /> Refine Collection
          </span>
          <button
            type="button"
            onClick={clearFilters}
            className="text-xs font-medium text-[#8A6824] hover:underline cursor-pointer"
          >
            Reset Filters
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6">
          <Select
            value={filters.category}
            onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>{c.name}</option>
            ))}
          </Select>

          <Select
            value={filters.gender}
            onChange={(e) => setFilters((f) => ({ ...f, gender: e.target.value }))}
          >
            <option value="">All Genders</option>
            <option value="MEN">Men</option>
            <option value="WOMEN">Women</option>
            <option value="KIDS">Kids</option>
            <option value="UNISEX">Unisex</option>
          </Select>

          <Select
            value={filters.brand}
            onChange={(e) => setFilters((f) => ({ ...f, brand: e.target.value }))}
          >
            <option value="">All Brands</option>
            {brands.map((b) => (
              <option key={b.id} value={b.slug}>{b.name}</option>
            ))}
          </Select>

          <Select
            value={filters.size}
            onChange={(e) => setFilters((f) => ({ ...f, size: e.target.value }))}
          >
            <option value="">All Sizes</option>
            {['S', 'M', 'L', 'XL', '32', '34', 'FREE'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </Select>

          <Input
            placeholder="Colour (e.g. Black)"
            value={filters.color}
            onChange={(e) => setFilters((f) => ({ ...f, color: e.target.value }))}
          />

          <div className="flex gap-2">
            <Input
              type="number"
              placeholder="Min ₹"
              value={filters.minPrice}
              onChange={(e) => setFilters((f) => ({ ...f, minPrice: e.target.value }))}
            />
            <Input
              type="number"
              placeholder="Max ₹"
              value={filters.maxPrice}
              onChange={(e) => setFilters((f) => ({ ...f, maxPrice: e.target.value }))}
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-5 text-sm">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={filters.inStock}
              onChange={(e) => setFilters((f) => ({ ...f, inStock: e.target.checked }))}
            />
            <span>In-Store Stock Available Only</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={filters.newArrivals}
              onChange={(e) => setFilters((f) => ({ ...f, newArrivals: e.target.checked }))}
            />
            <span>New Arrivals Only</span>
          </label>
        </div>
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <Skeleton key={i} className="h-96 w-full" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <EmptyState
          icon={Shirt}
          title="No garments match those filters"
          description="Try broadening your size, colour, or price filters to explore our full showroom rack."
          action={<Button onClick={clearFilters}>Show All Garments</Button>}
        />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {products.map((p) => (
            <Link
              key={p.id}
              to={`/products/${p.id}`}
              className="group flex flex-col overflow-hidden rounded-2xl border border-[#E5E0D5] bg-white transition hover:-translate-y-0.5 hover:shadow-lg"
            >
              <div className="relative aspect-[4/5] overflow-hidden bg-[#EFECE6]">
                <img
                  src={p.images?.[0]?.url || 'https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?auto=format&fit=crop&w=800&q=80'}
                  alt={p.name}
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
                <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                  {p.isNewArrival && <Badge variant="gold">New</Badge>}
                  {p.inStock ? (
                    <Badge variant="success" className="gap-1">
                      <CheckCircle2 className="h-3 w-3" /> In Store ({p.totalStock})
                    </Badge>
                  ) : (
                    <Badge variant="danger" className="gap-1">
                      <XCircle className="h-3 w-3" /> Out of Stock
                    </Badge>
                  )}
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-[#71717A]">
                    {p.brand?.name} • {p.category?.name}
                  </p>
                  <h3 className="mt-1 font-semibold text-[#18181B] group-hover:text-[#8A6824]">
                    {p.name}
                  </h3>
                  <p className="mt-1 text-xs text-[#71717A]">SKU: {p.skuPrefix}</p>
                </div>

                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-base font-bold tabular-nums">{formatCurrency(p.basePrice)}</span>
                    <div className="flex items-center gap-1">
                      {(p.availableColors || []).slice(0, 4).map((c) => (
                        <span
                          key={c.name}
                          title={c.name}
                          className="h-3.5 w-3.5 rounded-full border border-black/15"
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(p.availableSizes || []).map((s) => (
                      <span
                        key={s}
                        className="rounded border border-[#E5E0D5] bg-[#FAF8F5] px-1.5 py-0.5 text-[10px] font-medium text-[#52525B]"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
