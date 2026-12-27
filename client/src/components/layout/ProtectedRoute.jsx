import { Suspense } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import ErrorBoundary from '../common/ErrorBoundary';
import BottomNav from './BottomNav';
import SupportChatFab from '../common/SupportChatFab';

function InnerRouteLoader() {
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="h-36 rounded-[28px] bg-emerald-950/10 animate-pulse" />
      <div className="h-44 rounded-[26px] bg-white border border-emerald-100 animate-pulse" />
    </div>
  );
}

export default function ProtectedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-surface-canvas gap-3">
        <div className="w-11 h-11 rounded-2xl hero-gradient flex items-center justify-center shadow-card animate-pulse">
          <span className="text-white font-extrabold text-lg">P</span>
        </div>
        <p className="text-sm font-semibold text-emerald-900">Loading your portfolio...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return (
    <div className="min-h-screen bg-surface-canvas pb-28 md:pb-32">
      <main className="w-full max-w-4xl mx-auto">
        <ErrorBoundary
          resetKey={location.pathname}
          fallbackPath="/"
          onNavigateHome={(target) => navigate(target)}
        >
          <Suspense fallback={<InnerRouteLoader />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <SupportChatFab />
      <BottomNav />
    </div>
  );
}
