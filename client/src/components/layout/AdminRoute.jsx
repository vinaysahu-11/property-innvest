import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../../context/AdminAuthContext';
import ErrorBoundary from '../common/ErrorBoundary';

export default function AdminRoute() {
  const { admin, loading } = useAdminAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white font-extrabold flex items-center justify-center animate-pulse">
          A
        </div>
        <p className="text-sm font-semibold text-slate-600">Verifying administrator session...</p>
      </div>
    );
  }

  if (!admin || admin.role !== 'admin') {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  return (
    <ErrorBoundary
      resetKey={location.pathname}
      fallbackPath="/admin"
      onNavigateHome={(target) => navigate(target)}
    >
      <Outlet />
    </ErrorBoundary>
  );
}
