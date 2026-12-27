import { memo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Plus,
  Landmark,
  ChevronRight,
  Wallet,
  Clock,
  TrendingUp,
  Layers,
  Gift,
  Users,
  ShieldCheck,
} from 'lucide-react';
import { formatINR } from '../../utils/format';
import { prefetchRoute } from '../../utils/prefetch';

export default memo(function BalanceCard({ user, wallet = null, eligibility = null, activeInvestmentsCount = 0 }) {
  const [hidden, setHidden] = useState(false);
  const navigate = useNavigate();

  const maskValue = (val) => (hidden ? '₹•••••' : val);
  const bonusBalance = wallet?.bonusBalance ?? user?.bonusBalance ?? 0;
  const clearedCommission = wallet?.clearedCommissionBalance ?? user?.clearedCommissionBalance ?? 0;
  const pendingCommission = wallet?.pendingCommissionBalance ?? user?.pendingCommissionBalance ?? 0;
  const successfulReferrals = eligibility?.successfulReferrals ?? wallet?.successfulReferrals ?? user?.successfulReferralsCount ?? 0;
  const requiredReferrals = eligibility?.requiredReferrals ?? wallet?.requiredReferrals ?? 5;
  const referralTargetActive = Boolean(eligibility?.referralTargetActive);
  const progressPct = requiredReferrals > 0 ? Math.min(100, Math.round((successfulReferrals / requiredReferrals) * 100)) : 100;

  return (
    <div className="relative bg-white rounded-[26px] shadow-card border border-emerald-100/70 p-5 sm:p-6">
      {/* Top balance row */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="text-sm font-semibold text-slate-500">Total balance</span>
            <button
              type="button"
              aria-label={hidden ? 'Show balance' : 'Hide balance'}
              onClick={() => setHidden((v) => !v)}
              className="w-7 h-7 rounded-full bg-slate-100 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 flex items-center justify-center transition-colors"
            >
              {hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <div className="mt-1.5 text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
            {maskValue(formatINR(user?.walletBalance || 0, 2))}
          </div>
        </div>

        {/* Glossy 3D-style Wallet Orb */}
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-emerald-100 via-teal-50 to-white border border-emerald-200/70 shadow-inner flex items-center justify-center shrink-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 shadow-lg flex items-center justify-center">
            <Wallet className="w-6 h-6 text-white" />
          </div>
        </div>
      </div>

      {/* Inner metrics pill bar */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 bg-surface-soft border border-emerald-100/80 rounded-2xl p-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Wallet className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">Total deposit</p>
            <p className="text-sm font-extrabold text-slate-900 truncate">
              {maskValue(formatINR(user?.totalDeposited || 0))}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">Total earnings</p>
            <p className="text-sm font-extrabold text-emerald-700 truncate">
              {maskValue(formatINR(user?.totalEarnings || 0))}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">Active plans</p>
            <p className="text-sm font-extrabold text-slate-900 truncate">
              {activeInvestmentsCount} ({maskValue(formatINR(user?.totalInvested || 0))})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-slate-800 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Clock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">Payout time</p>
            <p className="text-sm font-extrabold text-slate-900 truncate">1–3 hrs</p>
          </div>
        </div>
      </div>

      {/* Signup Bonus, Referral Earnings & Target Progress Strip */}
      <div
        className={`mt-3 grid grid-cols-1 ${
          referralTargetActive ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
        } gap-2.5 text-xs`}
      >
        <div className="rounded-2xl bg-amber-50/80 border border-amber-200/80 p-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Gift className="w-4 h-4 text-amber-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase text-amber-800 truncate">Signup Bonus</p>
              <p className="text-sm font-extrabold text-slate-900">
                {maskValue(formatINR(bonusBalance))}
              </p>
            </div>
          </div>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 shrink-0">
            {eligibility?.allowBonusWithdrawal ? 'Unlocked' : 'Bonus Ledger'}
          </span>
        </div>

        <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200/80 p-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-emerald-700 shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase text-emerald-800 truncate">Referral Earnings</p>
              <p className="text-sm font-extrabold text-emerald-900">
                {maskValue(formatINR(clearedCommission || user?.totalReferralCommission || 0))}
              </p>
            </div>
          </div>
          {pendingCommission > 0 && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">
              +{formatINR(pendingCommission)} Pending
            </span>
          )}
        </div>

        {referralTargetActive && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase text-slate-600 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                Referral Target
              </span>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                  eligibility?.eligible
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {successfulReferrals}/{requiredReferrals} ·{' '}
                {eligibility?.eligible ? 'Eligible' : 'In Progress'}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Primary Recharge & Withdraw CTA Buttons matching Screenshot 1 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3">
        <button
          type="button"
          onMouseEnter={() => prefetchRoute('/recharge')}
          onTouchStart={() => prefetchRoute('/recharge')}
          onClick={() => navigate('/recharge')}
          className="btn-primary-gradient text-white rounded-2xl px-2.5 sm:px-3.5 py-3 flex items-center justify-between gap-1.5 shadow-md active:scale-[0.98] transition-transform"
        >
          <span className="flex items-center gap-2 text-left min-w-0">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white text-emerald-800 flex items-center justify-center shrink-0 shadow-sm">
              <Plus className="w-4 h-4 stroke-[2.8]" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold leading-tight truncate">Recharge</span>
              <span className="block text-[10px] sm:text-[11px] text-emerald-100 leading-tight truncate">Add money</span>
            </span>
          </span>
          <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-white/15 flex items-center justify-center shrink-0">
            <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </button>

        <button
          type="button"
          onMouseEnter={() => prefetchRoute('/withdraw')}
          onTouchStart={() => prefetchRoute('/withdraw')}
          onClick={() => navigate('/withdraw')}
          className="btn-dark-gradient text-white rounded-2xl px-2.5 sm:px-3.5 py-3 flex items-center justify-between gap-1.5 shadow-md active:scale-[0.98] transition-transform"
        >
          <span className="flex items-center gap-2 text-left min-w-0">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white text-emerald-950 flex items-center justify-center shrink-0 shadow-sm">
              <Landmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold leading-tight truncate">Withdraw</span>
              <span className="block text-[10px] sm:text-[11px] text-emerald-100 leading-tight truncate">To bank</span>
            </span>
          </span>
          <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-white/15 flex items-center justify-center shrink-0">
            <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </button>
      </div>
    </div>
  );
});
