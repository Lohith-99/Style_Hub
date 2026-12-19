import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { ToastProvider } from '@/context/ToastContext';
import { TrialProvider } from '@/context/TrialContext';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { CustomerLayout } from '@/components/layout/CustomerLayout';
import { DashboardLayout } from '@/components/layout/DashboardLayout';

import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';

import { HomePage } from '@/pages/customer/HomePage';
import { CatalogPage } from '@/pages/customer/CatalogPage';
import { ProductDetailPage } from '@/pages/customer/ProductDetailPage';
import { TrialListPage } from '@/pages/customer/TrialListPage';
import { StoreVisitPage } from '@/pages/customer/StoreVisitPage';
import { LoyaltyPage } from '@/pages/customer/LoyaltyPage';
import { ProfilePage } from '@/pages/customer/ProfilePage';

import { OverviewDashboardPage } from '@/pages/admin/OverviewDashboardPage';
import { ProductsAdminPage } from '@/pages/admin/ProductsAdminPage';
import { InventoryPage } from '@/pages/admin/InventoryPage';
import { LoyaltyAdminPage } from '@/pages/admin/LoyaltyAdminPage';
import { CustomersAdminPage } from '@/pages/admin/CustomersAdminPage';
import { EmployeesPage } from '@/pages/admin/EmployeesPage';
import { OffersAuditPage } from '@/pages/admin/OffersAuditPage';
import { SettingsPage } from '@/pages/admin/SettingsPage';
import { PosBillingPage } from '@/pages/pos/PosBillingPage';
import { TrialDeskPage } from '@/pages/staff/TrialDeskPage';
import { WhatsappDashboardPage } from '@/pages/whatsapp/WhatsappDashboardPage';

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <TrialProvider>
          <BrowserRouter>
            <Routes>
              {/* Auth */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              {/* Public & Customer Portal */}
              <Route element={<CustomerLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/catalog" element={<CatalogPage />} />
                <Route path="/products/:id" element={<ProductDetailPage />} />
                <Route path="/trial-list" element={<TrialListPage />} />
                <Route path="/store-visit" element={<StoreVisitPage />} />
                <Route path="/loyalty" element={<LoyaltyPage />} />
                <Route
                  path="/profile"
                  element={
                    <ProtectedRoute allowedRoles={['CUSTOMER', 'STAFF', 'ADMIN']}>
                      <ProfilePage />
                    </ProtectedRoute>
                  }
                />
              </Route>

              {/* Admin & Staff Operations Console */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN', 'STAFF']}>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<OverviewDashboardPage />} />
                <Route path="pos" element={<PosBillingPage />} />
                <Route path="trials" element={<TrialDeskPage />} />
                <Route path="inventory" element={<InventoryPage />} />
                <Route path="customers" element={<CustomersAdminPage />} />
                <Route path="loyalty" element={<LoyaltyAdminPage />} />
                <Route path="whatsapp" element={<WhatsappDashboardPage />} />
                <Route
                  path="products"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <ProductsAdminPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="employees"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <EmployeesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="offers"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <OffersAuditPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="settings"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <SettingsPage />
                    </ProtectedRoute>
                  }
                />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </TrialProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
