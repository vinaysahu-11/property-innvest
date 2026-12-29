import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import { AuthProvider } from './context/AuthContext';
import { AdminAuthProvider } from './context/AdminAuthContext';
import { ToastProvider } from './context/ToastContext';
import ErrorBoundary from './components/common/ErrorBoundary';
import ProtectedRoute from './components/layout/ProtectedRoute';
import AdminRoute from './components/layout/AdminRoute';
import { lazyWithRetry, routeImports } from './utils/prefetch';

const LoginPage = lazy(lazyWithRetry(routeImports['/login']));
const RegisterPage = lazy(lazyWithRetry(routeImports['/register']));
const ForgotPasswordPage = lazy(lazyWithRetry(routeImports['/forgot-password']));
const HomePage = lazy(lazyWithRetry(routeImports['/']));
const ProductsPage = lazy(lazyWithRetry(routeImports['/products']));
const PropertyDetailPage = lazy(lazyWithRetry(() => import('./pages/PropertyDetailPage')));
const ScratchCardPage = lazy(lazyWithRetry(routeImports['/scratch-card']));
const TeamPage = lazy(lazyWithRetry(routeImports['/team']));
const AccountPage = lazy(lazyWithRetry(routeImports['/account']));
const WalletPage = lazy(lazyWithRetry(routeImports['/wallet']));
const RechargePage = lazy(lazyWithRetry(routeImports['/recharge']));
const WithdrawPage = lazy(lazyWithRetry(routeImports['/withdraw']));
const InvestmentsPage = lazy(lazyWithRetry(routeImports['/investments']));
const BankAccountsPage = lazy(lazyWithRetry(routeImports['/account/bank']));
const SecurityPage = lazy(lazyWithRetry(routeImports['/account/security']));
const SupportChatPage = lazy(lazyWithRetry(routeImports['/support']));

const AdminDashboardPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminDashboardPage')));
const AdminUsersPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminUsersPage')));
const AdminUpiBanksPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminUpiBanksPage')));
const AdminManualPaymentsPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminManualPaymentsPage')));
const AdminBankCollectionsPage = lazy(
  lazyWithRetry(() => import('./pages/admin/AdminBankCollectionsPage'))
);
const AdminBanksPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminBanksPage')));
const AdminPropertiesPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminPropertiesPage')));
const AdminPlansPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminPlansPage')));
const AdminRechargesPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminRechargesPage')));
const AdminWithdrawalsPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminWithdrawalsPage')));
const AdminSupportPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminSupportPage')));
const AdminReferralsPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminReferralsPage')));
const AdminUserReferralsPage = lazy(
  lazyWithRetry(() => import('./pages/admin/AdminUserReferralsPage'))
);
const AdminKycPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminKycPage')));
const AdminScratchCardsPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminScratchCardsPage')));
const AdminNotificationsPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminNotificationsPage')));
const AdminSettingsPage = lazy(lazyWithRetry(() => import('./pages/admin/AdminSettingsPage')));

function RouteLoader() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-surface-canvas gap-3">
      <div className="w-10 h-10 rounded-2xl hero-gradient flex items-center justify-center shadow-card animate-pulse">
        <span className="text-white font-extrabold text-base">P</span>
      </div>
      <p className="text-xs font-semibold text-emerald-900">Loading view...</p>
    </div>
  );
}

function AppRoutes() {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <ErrorBoundary
      resetKey={location.pathname}
      fallbackPath={location.pathname.startsWith('/admin') ? '/admin' : '/'}
      onNavigateHome={(target) => navigate(target)}
    >
      <Suspense fallback={<RouteLoader />}>
        <Routes>
          {/* Public Investor Auth Routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />

          {/* Protected Investor Platform Routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/products/:id" element={<PropertyDetailPage />} />
            <Route path="/scratch-card" element={<ScratchCardPage />} />
            <Route path="/team" element={<TeamPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/account/bank" element={<BankAccountsPage />} />
            <Route path="/account/security" element={<SecurityPage />} />
            <Route path="/support" element={<SupportChatPage />} />
            <Route path="/wallet" element={<WalletPage />} />
            <Route path="/recharge" element={<RechargePage />} />
            <Route path="/withdraw" element={<WithdrawPage />} />
            <Route path="/investments" element={<InvestmentsPage />} />
          </Route>

          {/* Unified Login Redirect (Admin Login merged into /login) */}
          <Route path="/admin/login" element={<Navigate to="/login" replace />} />

          {/* Protected Role-Based Admin Panel Routes */}
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/admin/upi-banks" element={<AdminUpiBanksPage />} />
            <Route path="/admin/payments" element={<AdminManualPaymentsPage />} />
            <Route path="/admin/bank-collections" element={<AdminBankCollectionsPage />} />
            <Route path="/admin/banks" element={<AdminBanksPage />} />
            <Route path="/admin/properties" element={<AdminPropertiesPage />} />
            <Route path="/admin/plans" element={<AdminPlansPage />} />
            <Route path="/admin/recharges" element={<AdminRechargesPage />} />
            <Route path="/admin/withdrawals" element={<AdminWithdrawalsPage />} />
            <Route path="/admin/support" element={<AdminSupportPage />} />
            <Route path="/admin/referrals" element={<AdminReferralsPage />} />
            <Route path="/admin/user-referrals" element={<AdminUserReferralsPage />} />
            <Route path="/admin/kyc" element={<AdminKycPage />} />
            <Route path="/admin/scratch-cards" element={<AdminScratchCardsPage />} />
            <Route path="/admin/notifications" element={<AdminNotificationsPage />} />
            <Route path="/admin/settings" element={<AdminSettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <AdminAuthProvider>
              <AppRoutes />
            </AdminAuthProvider>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
