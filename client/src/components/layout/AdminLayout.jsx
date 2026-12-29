import { useState } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Building2,
  Layers,
  CreditCard,
  Landmark,
  Share2,
  ShieldCheck,
  Ticket,
  Bell,
  Settings,
  LogOut,
  Menu,
  X,
  ExternalLink,
  Shield,
  MessageSquare,
  WalletCards,
  UserPlus,
  QrCode,
  BarChart3,
} from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../../context/ToastContext';

const NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/upi-banks', label: 'UPI Receiving Banks', icon: QrCode },
  { to: '/admin/payments', label: 'Payment Verification', icon: CreditCard },
  { to: '/admin/bank-collections', label: 'Bank Collections', icon: BarChart3 },
  { to: '/admin/banks', label: 'User Payout Banks', icon: WalletCards },
  { to: '/admin/properties', label: 'Properties', icon: Building2 },
  { to: '/admin/plans', label: 'Investment Plans', icon: Layers },
  { to: '/admin/withdrawals', label: 'Withdrawals', icon: Landmark },
  { to: '/admin/support', label: 'Live Support', icon: MessageSquare },
  { to: '/admin/referrals', label: 'Referrals', icon: Share2 },
  { to: '/admin/user-referrals', label: 'User Referrals', icon: UserPlus },
  { to: '/admin/kyc', label: 'KYC Reviews', icon: ShieldCheck },
  { to: '/admin/scratch-cards', label: 'Scratch Cards', icon: Ticket },
  { to: '/admin/notifications', label: 'Notifications', icon: Bell },
  { to: '/admin/settings', label: 'Settings & Logs', icon: Settings },
];

function SidebarContent({ onCloseMobile, onLogout }) {
  return (
    <div className="flex flex-col h-full bg-white border-r border-slate-200/90">
      <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-extrabold text-slate-900 tracking-tight">PropVault Admin</p>
            <p className="text-[11px] font-semibold text-emerald-600">Operations Console</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                isActive
                  ? 'bg-emerald-50 text-emerald-800 border-l-4 border-emerald-600 font-bold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-200/80 space-y-2">
        <Link
          to="/"
          className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 transition-colors"
        >
          <span>Open User App</span>
          <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
        </Link>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}

export default function AdminLayout({ title, subtitle, actions, children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { admin, adminLogout } = useAdminAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const handleLogout = () => {
    adminLogout();
    showToast('Signed out successfully.', 'info');
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        <SidebarContent onCloseMobile={() => setSidebarOpen(false)} onLogout={handleLogout} />
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10 shadow-xl">
            <SidebarContent onCloseMobile={() => setSidebarOpen(false)} onLogout={handleLogout} />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/90 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 truncate">{title}</h1>
              {subtitle && <p className="text-xs text-slate-500 truncate">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {actions}
            <div className="hidden sm:flex items-center gap-2.5 pl-3 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-xs flex items-center justify-center">
                {(admin?.fullName || 'A').slice(0, 1).toUpperCase()}
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-slate-800 leading-tight">{admin?.fullName}</p>
                <p className="text-[11px] font-semibold text-emerald-600 leading-tight">
                  @{admin?.username || admin?.mobileNumber}
                </p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
