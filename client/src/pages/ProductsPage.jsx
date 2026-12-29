import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, SlidersHorizontal } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import PropertyCard from '../components/common/PropertyCard';
import ConfirmInvestModal from '../components/common/ConfirmInvestModal';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { extractApiError } from '../utils/format';

const CATEGORIES = ['All', 'Featured', 'Residential', 'Commercial', 'Logistics', 'Mixed-Use'];

export default function ProductsPage() {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [category, setCategory] = useState('All');
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [investing, setInvesting] = useState(false);

  const { data: plansData, isLoading } = useQuery({
    queryKey: ['plans', category],
    queryFn: () =>
      api
        .get('/plans', { params: category !== 'All' ? { category } : {} })
        .then((r) => r.data),
  });

  const { data: walletData } = useQuery({
    queryKey: ['wallet'],
    queryFn: () => api.get('/wallet').then((r) => r.data),
  });

  const handleConfirmInvest = useCallback(
    async (plan) => {
      setInvesting(true);
      try {
        const { data } = await api.post('/investments', { planId: plan._id });
        showToast(data.message, 'success');
        setSelectedPlan(null);
        await Promise.all([
          refreshUser(),
          queryClient.invalidateQueries({ queryKey: ['plans'] }),
          queryClient.invalidateQueries({ queryKey: ['wallet'] }),
          queryClient.invalidateQueries({ queryKey: ['investments'] }),
        ]);
      } catch (err) {
        showToast(extractApiError(err, 'Unable to place investment.'), 'error');
      } finally {
        setInvesting(false);
      }
    },
    [queryClient, refreshUser, showToast]
  );

  const plans = plansData?.plans || [];
  const platformNotice = plansData?.platformNotice || null;
  const eligibility = walletData?.eligibility || null;
  const loading = isLoading && plans.length === 0;

  return (
    <AppShell>
      {/* Header matching visual hierarchy */}
      <header className="hero-gradient hero-dots pt-6 pb-8 px-4 sm:px-6 text-white rounded-b-[28px]">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-200">
              Curated Real Estate Assets
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight mt-0.5 flex items-center gap-2">
              <Building2 className="w-6 h-6 text-emerald-300" />
              <span>Property Investment Plans</span>
            </h1>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-emerald-200 font-medium">Wallet Ready</p>
            <p className="text-sm font-extrabold">
              ₹{Number(user?.walletBalance || 0).toLocaleString('en-IN')}
            </p>
          </div>
        </div>

        {/* Category filter pills */}
        <div className="mt-4 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <SlidersHorizontal className="w-4 h-4 text-emerald-200 shrink-0 mr-1" />
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                category === cat
                  ? 'bg-white text-emerald-950 shadow-sm'
                  : 'bg-white/10 text-emerald-100 hover:bg-white/20'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </header>

      <div className="px-4 sm:px-6 mt-5 space-y-4">
        {platformNotice && eligibility?.referralTargetActive && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-950">
            <div>
              <p className="font-extrabold">
                Referral Target for Withdrawal: {eligibility?.successfulReferrals ?? 0}/
                {eligibility?.requiredReferrals ?? platformNotice.requiredReferrals} Qualified Referrals
              </p>
              <p className="text-[11px] text-emerald-800">
                Complete {platformNotice.requiredReferrals} verified referral deposits to unlock bank withdrawals. Min recharge ₹{platformNotice.minDepositAmount || 250}.
              </p>
            </div>
          </div>
        )}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white rounded-[26px] h-96 shadow-card border border-emerald-100 animate-pulse"
              />
            ))}
          </div>
        ) : plans.length === 0 ? (
          <div className="bg-white rounded-[26px] p-10 text-center shadow-card border border-emerald-100">
            <p className="text-base font-bold text-slate-700">No plans found in this category.</p>
            <button
              type="button"
              onClick={() => setCategory('All')}
              className="mt-3 px-4 py-2 rounded-full btn-primary-gradient text-white text-xs font-bold"
            >
              Show All Properties
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {plans.map((plan, idx) => (
              <PropertyCard key={plan._id} plan={plan} priority={idx < 2} onBuy={setSelectedPlan} />
            ))}
          </div>
        )}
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
