import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingBag,
  Boxes,
  Receipt,
  Shirt,
  Award,
  MessageSquare,
  Users,
  UserCog,
  Tag,
  Settings,
  LogOut,
  ExternalLink,
  Menu,
  X,
  ClipboardList
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getSocket } from '@/services/socket';
import { useToast } from '@/context/ToastContext';

export function DashboardLayout() {
  const { user, isAdmin, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);

  useEffect(() => {
    const socket = getSocket();
    setLiveConnected(socket.connected);

    const onConnect = () => setLiveConnected(true);
    const onDisconnect = () => setLiveConnected(false);
    const onTrial = (b) => {
      toast.info(`New trial request ${b.bookingCode} from ${b.customerName}`);
    };
    const onHandover = (h) => {
      toast.info(`WhatsApp human handover requested by ${h.customerName || h.phone}`);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('trial:new-request', onTrial);
    socket.on('whatsapp:handover', onHandover);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('trial:new-request', onTrial);
      socket.off('whatsapp:handover', onHandover);
    };
  }, [toast]);

  const menuGroups = [
    {
      label: 'Operations',
      items: [
        { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/admin/pos', label: 'Physical POS Billing', icon: Receipt },
        { to: '/admin/trials', label: 'Trial Room Desk', icon: Shirt },
        { to: '/admin/whatsapp', label: 'WhatsApp & AI Inbox', icon: MessageSquare }
      ]
    },
    {
      label: 'Merchandising',
      items: [
        ...(isAdmin ? [{ to: '/admin/products', label: 'Products & Variants', icon: ShoppingBag }] : []),
        { to: '/admin/inventory', label: 'Inventory & Stock', icon: Boxes },
        ...(isAdmin ? [{ to: '/admin/offers', label: 'Offers & Audit Logs', icon: Tag }] : [])
      ]
    },
    {
      label: 'CRM & Loyalty',
      items: [
        { to: '/admin/customers', label: 'Customers', icon: Users },
        { to: '/admin/loyalty', label: 'Loyalty & Rewards', icon: Award }
      ]
    },
    ...(isAdmin
      ? [
          {
            label: 'Administration',
            items: [
              { to: '/admin/employees', label: 'Staff & Roles', icon: UserCog },
              { to: '/admin/settings', label: 'Store Settings & QR', icon: Settings }
            ]
          }
        ]
      : [])
  ];

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-[#18181B] text-[#EFECE6]">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#C5A059] font-display text-lg font-bold text-[#18181B]">
            S
          </div>
          <div>
            <p className="font-display text-xl font-bold leading-none text-white">StyleHub</p>
            <p className="mt-1 text-[10px] uppercase tracking-widest text-[#C5A059]">
              {isAdmin ? 'Owner Console' : 'Staff Desk'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded p-1 text-[#A1A1AA] lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {menuGroups.map((grp) => (
          <div key={grp.label}>
            <p className="px-3 text-[10px] font-semibold uppercase tracking-widest text-[#71717A]">
              {grp.label}
            </p>
            <div className="mt-1.5 space-y-1">
              {grp.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-[#C5A059] text-[#18181B] font-semibold'
                          : 'text-[#D4D4D8] hover:bg-white/10 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 text-[#A1A1AA]">
            <span
              className={`h-2 w-2 rounded-full ${
                liveConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {liveConnected ? 'Real-Time Sync Live' : 'Reconnecting...'}
          </span>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1 text-[#C5A059] hover:underline cursor-pointer"
          >
            Storefront <ExternalLink className="h-3 w-3" />
          </button>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white">
              {user?.employee?.fullName || user?.email}
            </p>
            <p className="text-[11px] text-[#A1A1AA]">{user?.role}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            title="Logout"
            className="rounded-lg p-1.5 text-[#A1A1AA] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F3EE]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0">
            <SidebarContent />
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#E5E0D5] bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-1.5 text-[#18181B] hover:bg-[#EFECE6] lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[#71717A]">
              <ClipboardList className="h-4 w-4 text-[#C5A059]" />
              <span>Physical In-Store Retail Operations</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <NavLink
              to="/admin/pos"
              className="rounded-lg bg-[#18181B] px-3 py-1.5 text-xs font-semibold text-[#C5A059] hover:bg-[#27272A]"
            >
              Open POS Terminal
            </NavLink>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
