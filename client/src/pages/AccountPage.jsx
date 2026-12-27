import { Link, useNavigate } from 'react-router-dom';
import { prefetchRoute } from '../utils/prefetch';
import {
  ArrowLeft,
  Headphones,
  Zap,
  Building2,
  Landmark,
  Layers,
  ArrowUpRight,
  TrendingUp,
  KeyRound,
  LogOut,
  ChevronRight,
  MessageCircle,
  Lock,
} from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatINR } from '../utils/format';

export default function AccountPage() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    showToast('You have logged out securely.', 'info');
    navigate('/login', { replace: true });
  };

  return (
    <AppShell>
      {/* Top Dotted Hero Header */}
      <header className="hero-gradient hero-dots pt-5 pb-20 px-4 sm:px-6 text-white rounded-b-[32px]">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onMouseEnter={() => prefetchRoute('/')}
            onClick={() => navigate('/')}
            aria-label="Back to Home"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5 text-base font-extrabold">
            <Zap className="w-4 h-4 text-amber-300 fill-amber-300" />
            <span>My Account</span>
          </div>

          <button
            type="button"
            onClick={() => navigate('/support')}
            aria-label="Live Support Chat"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          >
            <Headphones className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="px-4 sm:px-6 -mt-14 space-y-5">
        {/* Overlapping Profile & Balance Card */}
        <div className="relative bg-white rounded-[28px] shadow-float border border-emerald-100 pt-11 pb-5 px-5 text-center">
          <div className="absolute -top-9 left-1/2 -translate-x-1/2 w-[72px] h-[72px] rounded-full p-1 bg-white shadow-lg">
            <div className="w-16 h-16 rounded-full hero-gradient flex items-center justify-center text-white relative">
              <Building2 className="w-7 h-7" />
              <span className="w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-white absolute bottom-0.5 right-0.5" />
            </div>
          </div>

          <p className="text-base font-extrabold text-slate-900">{user?.fullName}</p>
          <div className="mt-1 inline-flex items-center gap-2 flex-wrap justify-center">
            <span className="px-3 py-1 rounded-full bg-surface-soft border border-emerald-100 text-xs font-bold text-slate-700">
              {user?.maskedMobile || `+91 ${user?.mobileNumber}`}
            </span>
            {user?.isSpecialAccount && (
              <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-extrabold text-amber-800">
                Special Account
              </span>
            )}
          </div>

          {/* 2-Column Balance Summary */}
          <div className="mt-4 bg-surface-soft rounded-2xl border border-emerald-100/80 py-3.5 px-4 grid grid-cols-2 divide-x divide-emerald-100">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Available Balance
              </p>
              <p className="mt-1 text-xl font-extrabold text-slate-900">
                {formatINR(user?.walletBalance || 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Total Income
              </p>
              <p className="mt-1 text-xl font-extrabold text-emerald-700">
                {formatINR(user?.totalEarnings || 0)}
              </p>
            </div>
          </div>

          {/* Add Money & Cash Out CTA row */}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => navigate('/recharge')}
              className="btn-primary-gradient text-white font-extrabold text-sm py-3 rounded-2xl shadow-md inline-flex items-center justify-center gap-1.5"
            >
              <Zap className="w-4 h-4 fill-white" />
              <span>Add Money</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/withdraw')}
              className="bg-white border-2 border-brand-700 text-brand-800 hover:bg-emerald-50 font-extrabold text-sm py-3 rounded-2xl inline-flex items-center justify-center gap-1.5"
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>Cash Out</span>
            </button>
          </div>

          {/* 3-Column Footer Stats */}
          <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-3 divide-x divide-slate-100">
            <div>
              <p className="text-sm font-extrabold text-slate-900">
                {formatINR(user?.totalDeposited || 0)}
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">
                Recharge
              </p>
            </div>
            <div>
              <p className="text-sm font-extrabold text-emerald-700">
                {formatINR(user?.totalEarnings || 0)}
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">
                Income
              </p>
            </div>
            <div>
              <p className="text-sm font-extrabold text-slate-900">
                {formatINR(user?.totalWithdrawn || 0)}
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">
                Withdrawn
              </p>
            </div>
          </div>
        </div>

        {/* Locked Bank Accounts Banner */}
        <Link
          to="/account/bank"
          className="block btn-dark-gradient rounded-[22px] p-4 shadow-card text-white flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <Lock className="w-6 h-6 text-emerald-300" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 text-[10px] font-extrabold uppercase">
                <Landmark className="w-3 h-3" /> Bank Accounts
              </span>
              <h3 className="text-sm font-extrabold mt-0.5">Manage Locked Payout Accounts</h3>
              <p className="text-[11px] text-emerald-100/80">
                Saved bank accounts are locked permanently for payouts
              </p>
            </div>
          </div>

          <span className="px-3.5 py-2 rounded-full bg-amber-400 text-slate-950 font-extrabold text-xs shrink-0 shadow-sm">
            Manage
          </span>
        </Link>

        {/* My Account 2x2 Grid */}
        <section>
          <div className="flex items-center gap-2 mb-2.5">
            <span className="w-1 h-4 rounded-full bg-amber-400" />
            <h2 className="text-sm font-extrabold text-slate-900">My account</h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/account/bank"
              className="bg-white rounded-2xl p-3.5 shadow-card border border-emerald-100 flex items-center gap-3 hover:border-emerald-300"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-800 text-white flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900 truncate">Bank accounts</p>
                <p className="text-[11px] text-slate-400 truncate">View & add locked</p>
              </div>
            </Link>

            <Link
              to="/investments"
              className="bg-white rounded-2xl p-3.5 shadow-card border border-emerald-100 flex items-center gap-3 hover:border-emerald-300"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-400 text-white flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900 truncate">My orders</p>
                <p className="text-[11px] text-slate-400 truncate">Active & past plans</p>
              </div>
            </Link>

            <Link
              to="/recharge"
              className="bg-white rounded-2xl p-3.5 shadow-card border border-emerald-100 flex items-center gap-3 hover:border-emerald-300"
            >
              <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
                <Zap className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900 truncate">Recharge</p>
                <p className="text-[11px] text-slate-400 truncate">Razorpay & records</p>
              </div>
            </Link>

            <Link
              to="/withdraw"
              className="bg-white rounded-2xl p-3.5 shadow-card border border-emerald-100 flex items-center gap-3 hover:border-emerald-300"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900 truncate">Cash out</p>
                <p className="text-[11px] text-slate-400 truncate">Withdrawals</p>
              </div>
            </Link>
          </div>
        </section>

        {/* Help & More List */}
        <section>
          <div className="flex items-center gap-2 mb-2.5">
            <span className="w-1 h-4 rounded-full bg-amber-400" />
            <h2 className="text-sm font-extrabold text-slate-900">Help & more</h2>
          </div>

          <div className="bg-white rounded-[24px] shadow-card border border-emerald-100 divide-y divide-slate-100 overflow-hidden">
            <Link
              to="/support"
              className="p-4 flex items-center justify-between hover:bg-surface-soft transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-extrabold text-slate-900">Help & Live Support Chat</p>
                  <p className="text-xs text-slate-400">Real-time chat with support administrators</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </Link>

            <Link
              to="/wallet"
              className="p-4 flex items-center justify-between hover:bg-surface-soft transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-800 text-white flex items-center justify-center">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-extrabold text-slate-900"> Transactions </p>
                  <p className="text-xs text-slate-400">Daily earnings, team, bonus & transactions</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </Link>

            <Link
              to="/account/security"
              className="p-4 flex items-center justify-between hover:bg-surface-soft transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-800 text-white flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-extrabold text-slate-900">Change Password & PIN</p>
                  <p className="text-xs text-slate-400">Update login password & recovery PIN</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full p-4 flex items-center justify-between hover:bg-rose-50 transition-colors text-left"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
                  <LogOut className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-extrabold text-rose-700">Logout</p>
                  <p className="text-xs text-rose-400">End current session on this device</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-rose-300" />
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
