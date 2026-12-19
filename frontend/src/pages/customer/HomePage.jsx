import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Sparkles,
  QrCode,
  ShieldCheck,
  MapPin,
  Clock,
  MessageCircle,
  Star,
  Shirt,
  Award
} from 'lucide-react';
import api from '@/services/api';
import { formatCurrency } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Modal';

export function HomePage() {
  const [newArrivals, setNewArrivals] = useState([]);
  const [featured, setFeatured] = useState([]);
  const [offers, setOffers] = useState([]);
  const [tiers, setTiers] = useState([]);
  const [storeInfo, setStoreInfo] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/products?newArrivals=true&limit=4'),
      api.get('/products?featured=true&limit=4'),
      api.get('/offers?activeOnly=true'),
      api.get('/loyalty/tiers'),
      api.get('/settings/public'),
      api.get('/feedback/public')
    ])
      .then(([newRes, featRes, offerRes, tierRes, storeRes, revRes]) => {
        setNewArrivals(newRes.data.data || []);
        setFeatured(featRes.data.data || []);
        setOffers(offerRes.data.data || []);
        setTiers(tierRes.data.data || []);
        setStoreInfo(storeRes.data.data || null);
        setReviews(revRes.data.data || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const collections = [
    {
      title: "Men's Tailoring",
      subtitle: 'Linen shirts, selvedge denim & structured layers',
      link: '/catalog?gender=MEN',
      img: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?auto=format&fit=crop&w=700&q=80'
    },
    {
      title: "Women's Studio",
      subtitle: 'Mulberry silk dresses & elevated silhouettes',
      link: '/catalog?gender=WOMEN',
      img: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=700&q=80'
    },
    {
      title: 'Ethnic Heritage',
      subtitle: 'Handloom Chanderi & Banarasi occasionwear',
      link: '/catalog?collectionType=ETHNIC',
      img: 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=700&q=80'
    },
    {
      title: 'Western Edit',
      subtitle: 'Sharp blazers & modern evening separates',
      link: '/catalog?collectionType=WESTERN',
      img: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=700&q=80'
    },
    {
      title: "Kids' Atelier",
      subtitle: 'Organic cotton essentials & festive sets',
      link: '/catalog?gender=KIDS',
      img: 'https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?auto=format&fit=crop&w=700&q=80'
    },
    {
      title: 'Fine Accessories',
      subtitle: 'Italian leather belts & cashmere-silk stoles',
      link: '/catalog?collectionType=ACCESSORIES',
      img: 'https://images.unsplash.com/photo-1601924994987-69e26d50dc26?auto=format&fit=crop&w=700&q=80'
    }
  ];

  const renderProductCard = (p) => (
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
          {p.isNewArrival && <Badge variant="gold">New Arrival</Badge>}
          {!p.inStock && <Badge variant="danger">Out of Stock</Badge>}
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#71717A]">
            {p.brand?.name} • {p.category?.name}
          </p>
          <h3 className="mt-1 font-semibold text-[#18181B] group-hover:text-[#8A6824]">{p.name}</h3>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span className="text-base font-bold tabular-nums text-[#18181B]">{formatCurrency(p.basePrice)}</span>
          <span className="text-xs text-[#71717A]">
            {p.availableSizes?.slice(0, 4).join(' · ')}
          </span>
        </div>
      </div>
    </Link>
  );

  return (
    <div>
      {/* Editorial Hero */}
      <section className="relative overflow-hidden bg-[#18181B] text-[#FAF8F5]">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:py-20 lg:px-8">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#C5A059]/40 bg-[#C5A059]/10 px-3.5 py-1 text-xs font-medium text-[#C5A059]">
              <Sparkles className="h-3.5 w-3.5" />
              {storeInfo?.storeName || 'StyleHub Flagship Boutique'} • In-Store Smart Experience
            </div>
            <h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-tight sm:text-6xl">
              Curated Fashion.{' '}
              <span className="italic text-[#C5A059]">Tried In-Store,</span> Tailored to You.
            </h1>
            <p className="max-w-xl text-base text-[#D4D4D8] sm:text-lg">
              Explore live shelf availability across Men&apos;s, Women&apos;s, Kids&apos;, Ethnic, and Western collections. Reserve outfits in your Trial List for our Bandra trial suites, earn loyalty privileges, and purchase seamlessly at the store counter.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link to="/catalog">
                <Button variant="gold" size="lg">
                  Explore Collections <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/trial-list">
                <Button
                  variant="outline"
                  size="lg"
                  className="border-white/25 bg-transparent text-white hover:bg-white/10"
                >
                  <Shirt className="h-4 w-4 text-[#C5A059]" /> Open My Trial List
                </Button>
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-6 pt-4 text-xs text-[#A1A1AA]">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#C5A059]" /> Real-Time Store Stock
              </span>
              <span className="flex items-center gap-1.5">
                <QrCode className="h-4 w-4 text-[#C5A059]" /> Instant Trial Room Queue
              </span>
              <span className="flex items-center gap-1.5">
                <Award className="h-4 w-4 text-[#C5A059]" /> Up to 10% Tier Savings
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#27272A] p-3">
              <img
                src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=900&q=80"
                alt="StyleHub Boutique Showroom"
                className="aspect-[4/3] w-full rounded-xl object-cover"
              />
              <div className="mt-3 flex items-center justify-between rounded-xl bg-[#18181B]/90 p-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#C5A059]">
                    Inside Our Store?
                  </p>
                  <p className="text-sm text-[#EFECE6]">Scan the boutique QR to start a trial session</p>
                </div>
                {storeInfo?.storeQrToken && (
                  <Link to={`/store-visit?token=${storeInfo.storeQrToken}`}>
                    <Button variant="gold" size="sm">
                      <QrCode className="h-4 w-4" /> Check In
                    </Button>
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Active Offers Banner */}
      {offers.length > 0 && (
        <section className="border-b border-[#E5E0D5] bg-[#EFECE6]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant="gold">IN-STORE OFFERS</Badge>
              {offers.map((offer) => (
                <span key={offer.id} className="text-sm text-[#18181B]">
                  <strong>{offer.title}</strong>
                  {offer.code ? (
                    <span className="ml-1.5 rounded bg-[#18181B] px-1.5 py-0.5 font-mono text-xs text-[#C5A059]">
                      {offer.code}
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
            <Link to="/catalog" className="text-xs font-semibold uppercase tracking-wider text-[#18181B] hover:underline">
              Browse Eligible Styles →
            </Link>
          </div>
        </section>
      )}

      {/* Collections Grid */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8A6824]">Curated Wardrobe</p>
            <h2 className="mt-1 font-display text-3xl font-semibold text-[#18181B] sm:text-4xl">
              Shop By Department
            </h2>
          </div>
          <Link to="/catalog" className="text-sm font-medium text-[#18181B] hover:text-[#8A6824]">
            View All →
          </Link>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((col) => (
            <Link
              key={col.title}
              to={col.link}
              className="group relative aspect-[16/10] overflow-hidden rounded-2xl border border-[#E5E0D5]"
            >
              <img
                src={col.img}
                alt={col.title}
                className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="absolute bottom-4 left-5 right-5 text-white">
                <h3 className="font-display text-2xl font-semibold">{col.title}</h3>
                <p className="mt-0.5 text-xs text-white/80">{col.subtitle}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* New Arrivals */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8A6824]">Fresh on the Racks</p>
            <h2 className="mt-1 font-display text-3xl font-semibold text-[#18181B] sm:text-4xl">New Arrivals</h2>
          </div>
          <Link to="/catalog?newArrivals=true" className="text-sm font-medium text-[#18181B] hover:text-[#8A6824]">
            See All New Arrivals →
          </Link>
        </div>

        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-80 w-full" />
            ))}
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">{newArrivals.map(renderProductCard)}</div>
        )}
      </section>

      {/* Featured Collection */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8A6824]">Stylist Picks</p>
            <h2 className="mt-1 font-display text-3xl font-semibold text-[#18181B] sm:text-4xl">Featured Collection</h2>
          </div>
          <Link to="/catalog?featured=true" className="text-sm font-medium text-[#18181B] hover:text-[#8A6824]">
            Browse Featured →
          </Link>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">{featured.map(renderProductCard)}</div>
      </section>

      {/* Membership Benefits */}
      <section className="bg-[#EFECE6]/70 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8A6824]">StyleHub Privé</p>
              <h2 className="mt-1 font-display text-3xl font-semibold text-[#18181B] sm:text-4xl">
                Smart Loyalty &amp; Membership Tiers
              </h2>
            </div>
            <Link to="/loyalty">
              <Button>View Membership &amp; Rewards</Button>
            </Link>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {tiers.map((tier) => (
              <Card
                key={tier.id}
                className={tier.code === 'PLATINUM' ? 'border-[#C5A059] bg-[#18181B] text-[#FAF8F5]' : ''}
              >
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <Badge variant="gold">{tier.code}</Badge>
                    <span className="text-xs opacity-75">
                      {Number(tier.minAnnualSpend) === 0
                        ? 'Free Registration'
                        : `${formatCurrency(tier.minAnnualSpend)}/yr spend`}
                    </span>
                  </div>
                  <h3 className="mt-4 font-display text-2xl font-bold">{tier.name}</h3>
                  <p className="mt-1 text-sm opacity-80">
                    {tier.pointsPer100} pts per ₹100 • {Number(tier.discountPercent)}% counter discount
                  </p>
                  <ul className="mt-4 space-y-2 text-xs opacity-85">
                    {(tier.benefits || []).map((b) => (
                      <li key={b} className="flex items-start gap-2">
                        <span className="text-[#C5A059]">•</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Store Location, Hours, QR & Guest Reviews */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-12">
          <Card className="lg:col-span-6">
            <CardContent className="flex flex-col justify-between gap-6 p-6 sm:flex-row sm:items-center">
              <div className="space-y-3">
                <Badge variant="secondary">FLAGSHIP STORE</Badge>
                <h3 className="font-display text-2xl font-bold">{storeInfo?.storeName || 'StyleHub Boutique'}</h3>
                <p className="flex items-start gap-2 text-sm text-[#52525B]">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#C5A059]" />
                  <span>
                    {storeInfo
                      ? `${storeInfo.addressLine1}, ${storeInfo.addressLine2 || ''}, ${storeInfo.city} - ${storeInfo.postalCode}`
                      : '42 Linking Road, Bandra West, Mumbai 400050'}
                  </span>
                </p>
                <p className="flex items-center gap-2 text-sm text-[#52525B]">
                  <Clock className="h-4 w-4 shrink-0 text-[#C5A059]" />
                  <span>{storeInfo?.openingHours || 'Mon - Sun: 10:30 AM - 9:30 PM'}</span>
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <a
                    href={`https://wa.me/${(storeInfo?.phone || '919876543210').replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Button variant="gold" size="sm">
                      <MessageCircle className="h-4 w-4" /> WhatsApp Store
                    </Button>
                  </a>
                  {storeInfo?.storeQrToken && (
                    <Link to={`/store-visit?token=${storeInfo.storeQrToken}`}>
                      <Button variant="outline" size="sm">
                        <QrCode className="h-4 w-4" /> Simulate Store QR Scan
                      </Button>
                    </Link>
                  )}
                </div>
              </div>
              {storeInfo?.storeQrDataUrl && (
                <div className="shrink-0 rounded-xl border border-[#E5E0D5] bg-[#FAF8F5] p-3 text-center">
                  <img src={storeInfo.storeQrDataUrl} alt="Store QR Code" className="mx-auto h-32 w-32" />
                  <p className="mt-1.5 text-[11px] font-medium text-[#71717A]">Scan In-Store</p>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="lg:col-span-6 space-y-4">
            <h3 className="font-display text-2xl font-bold">Client Stories</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              {reviews.slice(0, 2).map((rev) => (
                <Card key={rev.id}>
                  <CardContent className="p-5">
                    <div className="flex items-center gap-1 text-[#C5A059]">
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="h-4 w-4 fill-current" />
                      ))}
                    </div>
                    <p className="mt-2.5 text-sm text-[#3F3F46]">&ldquo;{rev.comment}&rdquo;</p>
                    <p className="mt-3 text-xs font-semibold text-[#18181B]">— {rev.customer?.fullName}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
