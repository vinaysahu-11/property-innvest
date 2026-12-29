import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Headphones,
  Building2,
  ChevronRight,
  Wallet,
  Layers,
  ShieldCheck,
  Ticket,
  Megaphone,
  Sparkles,
} from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import BalanceCard from '../components/common/BalanceCard';
import PropertyCard from '../components/common/PropertyCard';
import ConfirmInvestModal from '../components/common/ConfirmInvestModal';
import WithdrawalActivityFeed from '../components/home/WithdrawalActivityFeed';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { extractApiError, formatDate } from '../utils/format';
import { prefetchRoute, scheduleIdlePrefetch } from '../utils/prefetch';

export default function HomePage() {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [selectedPlan, setSelectedPlan] = useState(null);
  const [investing, setInvesting] = useState(false);

  const { data: plansData, isLoading: plansLoading } = useQuery({
    queryKey: ['plans', 'All'],
    queryFn: () => api.get('/plans').then((r) => r.data),
  });

  const { data: walletData } = useQuery({
    queryKey: ['wallet'],
    queryFn: () => api.get('/wallet').then((r) => r.data),
  });

  const { data: annData } = useQuery({
    queryKey: ['announcements'],
    queryFn: () => api.get('/announcements').then((r) => r.data),
    staleTime: 60_000,
  });

  const { data: alertData } = useQuery({
    queryKey: ['user-notifications'],
    queryFn: () => api.get('/users/notifications').then((r) => r.data),
  });

  useEffect(() => {
    const id = scheduleIdlePrefetch();
    return () => clearTimeout(id);
  }, []);

  const handleConfirmInvest = useCallback(
    async (plan) => {
      setInvesting(true);
      try {
        const { data } = await api.post('/investments', { planId: plan._id });
        showToast(data.message, 'success');
        setSelectedPlan(null);
        await Promise.all([
          refreshUser(),
          queryClient.invalidateQueries({ queryKey: ['wallet'] }),
          queryClient.invalidateQueries({ queryKey: ['plans'] }),
          queryClient.invalidateQueries({ queryKey: ['investments'] }),
        ]);
      } catch (err) {
        showToast(extractApiError(err, 'Investment could not be completed.'), 'error');
      } finally {
        setInvesting(false);
      }
    },
    [queryClient, refreshUser, showToast]
  );

  const plans = plansData?.plans || [];
  const platformNotice = plansData?.platformNotice || null;
  const wallet = walletData?.wallet || null;
  const eligibility = walletData?.eligibility || null;
  const activeCount = wallet?.activeInvestmentsCount || 0;
  const announcements = annData?.announcements || [];
  const userAlerts = alertData?.notifications || [];
  const loading = plansLoading && plans.length === 0;

  const featuredPlan = plans.find((p) => p.isFeatured) || plans[0];

  const quickAccessItems = [
    { to: '/wallet', label: 'Wallet', sub: 'Ledger & stats', icon: Wallet, color: 'bg-emerald-600' },
    { to: '/investments', label: 'My Plans', sub: `${activeCount} active`, icon: Layers, color: 'bg-teal-600' },
    { to: '/account/bank', label: 'Bank Accounts', sub: 'Locked payouts', icon: ShieldCheck, color: 'bg-emerald-800' },
    { to: '/support', label: 'Live Support', sub: 'Help chat', icon: Ticket, color: 'bg-amber-500' },
  ];

  return (
    <AppShell>
      {/* Top Dotted Hero Header matching Screenshot 1 */}
      <header className="hero-gradient hero-dots pt-5 pb-20 px-4 sm:px-6 text-white rounded-b-[32px]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-white text-emerald-900 flex items-center justify-center shadow-md shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-extrabold truncate">
                Hello, {user?.fullName || user?.mobileNumber}
              </p>
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-[11px] font-medium text-emerald-200/90 truncate">
                  +91 {user?.mobileNumber} · PropVault Portfolio
                </p>
                {user?.isSpecialAccount && (
                  <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full bg-amber-300/25 border border-amber-300/40 text-amber-200 text-[10px] font-extrabold uppercase">
                    Special
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href="#announcements"
              aria-label="Latest Announcements"
              className="w-9 h-9 rounded-full bg-white text-emerald-900 flex items-center justify-center shadow-sm hover:scale-105 transition-transform"
            >
              <Bell className="w-4 h-4" />
            </a>
            <button
              type="button"
              aria-label="Live Support Chat"
              onClick={() => navigate('/support')}
              className="w-9 h-9 rounded-full bg-white text-emerald-900 flex items-center justify-center shadow-sm hover:scale-105 transition-transform"
            >
              <Headphones className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Premium Promotional Banner Strip */}
        <div className="mt-4 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" />
            <p className="text-xs font-semibold text-emerald-50 truncate">
              Fractional property plans starting at ₹199 · Direct UPI Payments
            </p>
          </div>
          <Link
            to="/products"
            className="text-[11px] font-extrabold text-emerald-950 bg-emerald-300 hover:bg-emerald-200 px-3 py-1 rounded-full shrink-0"
          >
            Explore
          </Link>
        </div>
      </header>

      {/* Main Content Container */}
      <div className="px-4 sm:px-6 -mt-14 pb-10 space-y-6">
        {/* Overlapping Wallet Card */}
        <BalanceCard
          user={user}
          wallet={wallet}
          eligibility={eligibility}
          activeInvestmentsCount={activeCount}
        />

        {/* Quick Withdrawal Eligibility & Commission Shortcuts (shown only after first product matures) */}
        {eligibility?.referralTargetActive && (
          <div className="bg-white rounded-[22px] shadow-card border border-emerald-100/80 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  Withdrawal Eligibility: {eligibility.successfulReferrals}/{eligibility.requiredReferrals} Referrals{' '}
                  {eligibility.eligible ? '· Unlocked' : '· In Progress'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Withdrawable: <strong>₹{Number(eligibility.withdrawableBalance || 0).toLocaleString('en-IN')}</strong> ·{' '}
                  Cleared Commission: <strong>₹{Number(eligibility.clearedCommissionBalance || 0).toLocaleString('en-IN')}</strong> ·{' '}
                  Promotional Bonus: <strong>₹{Number(eligibility.bonusBalance || 0).toLocaleString('en-IN')}</strong> ({eligibility.allowBonusWithdrawal ? 'Withdrawable' : 'Excluded'})
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                to="/team"
                className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 text-[11px] font-extrabold hover:bg-emerald-100"
              >
                Referrals & Commissions
              </Link>
              <Link
                to="/withdraw"
                className="px-3 py-1.5 rounded-xl btn-dark-gradient text-white text-[11px] font-extrabold"
              >
                Withdrawal History
              </Link>
            </div>
          </div>
        )}

        {/* Featured Plan Section matching Screenshot 1 */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="w-1 h-5 rounded-full bg-brand-700" />
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Featured Plan</h2>
            </div>
            <Link
              to="/products"
              className="inline-flex items-center gap-0.5 text-xs font-bold text-brand-700 hover:text-brand-900"
            >
              <span>View all</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {loading ? (
            <div className="bg-white rounded-[26px] p-6 shadow-card border border-emerald-100 animate-pulse h-80" />
          ) : featuredPlan ? (
            <PropertyCard plan={featuredPlan} priority onBuy={setSelectedPlan} />
          ) : null}
        </section>

        {/* Quick Access Grid */}
        <section>
          <div className="flex items-center gap-2 mb-3">
            <span className="w-1 h-5 rounded-full bg-brand-700" />
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Quick Access</h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {quickAccessItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onMouseEnter={() => prefetchRoute(item.to)}
                  onTouchStart={() => prefetchRoute(item.to)}
                  className="bg-white rounded-2xl p-3.5 shadow-card border border-emerald-100/80 flex items-center gap-3 hover:border-emerald-300 transition-colors"
                >
                  <div className={`w-10 h-10 rounded-xl ${item.color} text-white flex items-center justify-center shrink-0 shadow-sm`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 truncate">{item.label}</p>
                    <p className="text-[11px] font-medium text-slate-500 capitalize truncate">{item.sub}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Latest Announcements */}
        <section id="announcements">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-1 h-5 rounded-full bg-brand-700" />
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Latest Announcements</h2>
          </div>

          <div className="space-y-3">
            {userAlerts.map((alert) => (
              <div
                key={alert._id}
                className="bg-emerald-50/90 rounded-2xl p-4 shadow-card border border-emerald-200 flex items-start gap-3.5"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Bell className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-bold uppercase tracking-wider">
                      {alert.type}
                    </span>
                    <span className="text-[11px] text-emerald-700/70 font-medium">
                      {formatDate(alert.createdAt)}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-extrabold text-emerald-950">{alert.title}</h3>
                  <p className="mt-0.5 text-xs text-emerald-900/90 leading-relaxed">{alert.message}</p>
                </div>
              </div>
            ))}
            {announcements.map((item) => (
              <div
                key={item._id}
                className="bg-white rounded-2xl p-4 shadow-card border border-emerald-100/80 flex items-start gap-3.5"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                  <Megaphone className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase tracking-wider">
                      {item.tag}
                    </span>
                    <span className="text-[11px] text-slate-400 font-medium">
                      {formatDate(item.publishedAt)}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-extrabold text-slate-900">{item.title}</h3>
                  <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">{item.summary}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Continuously Scrolling Withdrawal Activity Feed */}
        <WithdrawalActivityFeed />
      </div>

      <ConfirmInvestModal
        plan={selectedPlan}
        walletBalance={user?.walletBalance || 0}
        platformNotice={platformNotice}
        eligibility={eligibility}
        loading={investing}
        onClose={() => setSelectedPlan(null)}
        onConfirm={handleConfirmInvest}
        onGoRecharge={(targetPlan) => {
          setSelectedPlan(null);
          navigate(targetPlan?._id ? `/recharge?planId=${targetPlan._id}` : '/recharge');
        }}
      />
    </AppShell>
  );
}
