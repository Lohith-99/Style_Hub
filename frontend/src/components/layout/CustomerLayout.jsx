import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Shirt,
  Award,
  User,
  LogOut,
  Menu,
  X,
  MessageCircle,
  QrCode,
  MapPin,
  Clock,
  Phone,
  LayoutDashboard
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTrials } from '@/context/TrialContext';
import api from '@/services/api';
import { Button } from '@/components/ui/Button';

export function CustomerLayout() {
  const { user, isAuthenticated, isStaff, logout } = useAuth();
  const { itemCount } = useTrials();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [storeInfo, setStoreInfo] = useState(null);

  useEffect(() => {
    api
      .get('/settings/public')
      .then((res) => setStoreInfo(res.data.data))
      .catch(() => {});
  }, []);

  const navLinks = [
    { to: '/catalog', label: 'Collections' },
    { to: '/catalog?gender=MEN', label: 'Men' },
    { to: '/catalog?gender=WOMEN', label: 'Women' },
    { to: '/catalog?collectionType=ETHNIC', label: 'Ethnic' },
    { to: '/catalog?collectionType=WESTERN', label: 'Western' },
    { to: '/loyalty', label: 'Membership' }
  ];

  const whatsappDigits = (storeInfo?.phone || '919876543210').replace(/\D/g, '');
  const waHref = `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
    'Hello StyleHub! I would like to check outfit availability in-store.'
  )}`;

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF8F5] text-[#18181B]">
      {/* Top Boutique Strip */}
      <div className="bg-[#18181B] px-4 py-1.5 text-center text-xs tracking-wide text-[#EFECE6]">
        <span className="text-[#C5A059] font-semibold">IN-STORE EXCLUSIVE:</span> Browse &amp; Queue Outfits for Trial Suites Online — All Purchases &amp; Billing Happen In-Store at Our Counter
      </div>

      {/* Main Navigation */}
      <header className="sticky top-0 z-40 border-b border-[#E5E0D5] bg-[#FAF8F5]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#18181B] text-[#C5A059] font-display text-xl font-bold">
                S
              </div>
              <div>
                <span className="font-display text-2xl font-bold tracking-tight text-[#18181B]">
                  StyleHub
                </span>
                <span className="hidden sm:block text-[10px] uppercase tracking-[0.2em] text-[#71717A] -mt-1">
                  Bandra Flagship
                </span>
              </div>
            </Link>

            <nav className="hidden lg:flex items-center gap-6">
              {navLinks.map((link) => (
                <Link
                  key={link.label}
                  to={link.to}
                  className="text-sm font-medium text-[#3F3F46] transition-colors hover:text-[#18181B] hover:underline decoration-[#C5A059] underline-offset-4"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {isStaff && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/admin')}
                className="hidden sm:inline-flex"
              >
                <LayoutDashboard className="h-4 w-4 text-[#C5A059]" />
                Staff Console
              </Button>
            )}

            <NavLink
              to="/trial-list"
              className="relative inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-white px-3 py-1.5 text-sm font-medium text-[#18181B] hover:bg-[#EFECE6]"
            >
              <Shirt className="h-4 w-4 text-[#C5A059]" />
              <span className="hidden sm:inline">Trial List</span>
              {itemCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#18181B] px-1.5 text-[11px] font-bold text-[#C5A059]">
                  {itemCount}
                </span>
              )}
            </NavLink>

            {isAuthenticated ? (
              <div className="flex items-center gap-2">
                <NavLink
                  to="/profile"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#EFECE6] px-3 py-1.5 text-sm font-medium text-[#18181B] hover:bg-[#E4DFD5]"
                >
                  <User className="h-4 w-4" />
                  <span className="hidden md:inline max-w-28 truncate">
                    {user?.customer?.fullName || user?.employee?.fullName || 'Account'}
                  </span>
                </NavLink>
                <button
                  type="button"
                  onClick={logout}
                  title="Sign out"
                  className="rounded-lg p-2 text-[#71717A] hover:bg-[#EFECE6] hover:text-[#18181B] cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => navigate('/login')}>
                  Sign In
                </Button>
                <Button size="sm" onClick={() => navigate('/register')} className="hidden sm:inline-flex">
                  Join Club
                </Button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="rounded-lg p-2 text-[#18181B] lg:hidden cursor-pointer"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile drawer */}
        {mobileOpen && (
          <div className="border-t border-[#E5E0D5] bg-white px-4 py-4 lg:hidden">
            <div className="flex flex-col gap-3">
              {navLinks.map((link) => (
                <Link
                  key={link.label}
                  to={link.to}
                  onClick={() => setMobileOpen(false)}
                  className="text-sm font-medium text-[#18181B] py-1"
                >
                  {link.label}
                </Link>
              ))}
              <Link
                to="/trial-list"
                onClick={() => setMobileOpen(false)}
                className="text-sm font-medium text-[#18181B] py-1"
              >
                My Trial List ({itemCount})
              </Link>
              {isStaff && (
                <Link
                  to="/admin"
                  onClick={() => setMobileOpen(false)}
                  className="text-sm font-semibold text-[#C5A059] py-1"
                >
                  Open Staff &amp; Admin Console
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Floating WhatsApp Boutique Concierge */}
      <a
        href={waHref}
        target="_blank"
        rel="noreferrer"
        className="no-print fixed bottom-5 left-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#18181B] px-4 py-3 text-sm font-medium text-[#FAF8F5] shadow-xl ring-1 ring-[#C5A059]/40 transition hover:scale-105"
      >
        <MessageCircle className="h-5 w-5 text-[#C5A059]" />
        <span className="hidden sm:inline">WhatsApp Style Concierge</span>
      </a>

      {/* Boutique Footer */}
      <footer className="border-t border-[#E5E0D5] bg-[#18181B] text-[#EFECE6]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-4 lg:px-8">
          <div className="lg:col-span-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#C5A059]" />
              <span className="font-display text-2xl font-bold text-white">
                {storeInfo?.storeName || 'StyleHub Flagship Boutique'}
              </span>
            </div>
            <p className="mt-2 max-w-md text-sm text-[#A1A1AA]">
              {storeInfo?.tagline || 'Curated Fashion. Tried In-Store, Tailored to You.'}
            </p>
            <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#C5A059]/30 bg-white/5 px-3 py-2 text-xs text-[#C5A059]">
              <QrCode className="h-4 w-4" />
              Physical Store Experience Only — No Online Checkout or Shipping
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-widest text-[#C5A059]">Visit Boutique</h4>
            <ul className="mt-3 space-y-2 text-sm text-[#D4D4D8]">
              <li className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#C5A059]" />
                <span>
                  {storeInfo
                    ? `${storeInfo.addressLine1}, ${storeInfo.city}, ${storeInfo.state} ${storeInfo.postalCode}`
                    : '42 Linking Road, Bandra West, Mumbai'}
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-[#C5A059]" />
                <span>{storeInfo?.openingHours || 'Mon - Sun: 10:30 AM - 9:30 PM'}</span>
              </li>
              <li className="flex items-center gap-2">
                <Phone className="h-4 w-4 shrink-0 text-[#C5A059]" />
                <span>{storeInfo?.phone || '+91 98765 43210'}</span>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-widest text-[#C5A059]">Quick Links</h4>
            <ul className="mt-3 space-y-2 text-sm text-[#D4D4D8]">
              <li><Link to="/catalog" className="hover:text-[#C5A059]">Browse Full Catalog</Link></li>
              <li><Link to="/trial-list" className="hover:text-[#C5A059]">In-Store Trial List</Link></li>
              <li><Link to="/loyalty" className="hover:text-[#C5A059]">Membership &amp; Rewards</Link></li>
              <li><Link to="/profile" className="hover:text-[#C5A059]">My Purchase History</Link></li>
              <li><Link to="/login" className="hover:text-[#C5A059]">Staff / Admin Login</Link></li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
