import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  MapPin,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  TrendingUp,
  Zap,
  AlertTriangle,
} from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import PropertyImage from '../components/common/PropertyImage';
import ConfirmInvestModal from '../components/common/ConfirmInvestModal';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import useSafeBack from '../hooks/useSafeBack';
import { extractApiError, formatINR } from '../utils/format';

export default function PropertyDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const handleBack = useSafeBack('/products');
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [showConfirm, setShowConfirm] = useState(false);
  const [investing, setInvesting] = useState(false);

  const { data: planData, isLoading, isError } = useQuery({
    queryKey: ['plan-detail', id],
    queryFn: () => api.get(`/plans/${id}`).then((r) => r.data),
  });

  const { data: walletData } = useQuery({
    queryKey: ['wallet'],
    queryFn: () => api.get('/wallet').then((r) => r.data),
  });

  if (isError) {
    showToast('Property plan not found.', 'error');
    navigate('/products');
  }

  const plan = planData?.plan || null;
  const platformNotice = planData?.platformNotice || null;
  const eligibility = walletData?.eligibility || null;
  const loading = isLoading && !plan;

  const handleConfirmInvest = async (selected) => {
    setInvesting(true);
    try {
      const { data } = await api.post('/investments', { planId: selected._id });
      showToast(data.message, 'success');
      setShowConfirm(false);
      await Promise.all([
        refreshUser(),
        queryClient.invalidateQueries({ queryKey: ['plans'] }),
        queryClient.invalidateQueries({ queryKey: ['wallet'] }),
        queryClient.invalidateQueries({ queryKey: ['investments'] }),
      ]);
      navigate('/investments');
    } catch (err) {
      showToast(extractApiError(err, 'Investment failed.'), 'error');
    } finally {
      setInvesting(false);
    }
  };

  if (loading || !plan) {
    return (
      <AppShell>
        <div className="p-6">
          <div className="bg-white rounded-[28px] h-96 animate-pulse shadow-card" />
        </div>
      </AppShell>
    );
  }

  const netReturn = Math.max(0, plan.expectedTotalReturn - plan.investmentAmount);
  const roiPct = ((netReturn / plan.investmentAmount) * 100).toFixed(1);
  const remaining = Math.max(0, plan.totalUnitsAvailable - plan.unitsSold);

  return (
    <AppShell>
      <div className="hero-gradient hero-dots pt-5 pb-16 px-4 sm:px-6 text-white rounded-b-[32px]">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={handleBack}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="text-sm font-extrabold">Property Plan Details</span>
          <span className="px-3 py-1 rounded-full bg-white/15 text-[11px] font-bold">
            {plan.riskRating}
          </span>
        </div>
      </div>

      <div className="px-4 sm:px-6 -mt-11 space-y-5">
        <div className="bg-white rounded-[28px] shadow-float border border-emerald-100 p-4 sm:p-6">
          <div className="relative rounded-2xl overflow-hidden aspect-[16/9] bg-emerald-950">
            <PropertyImage
              src={plan.imageUrl}
              alt={plan.name}
              priority
              sizes="(max-width: 768px) 95vw, 800px"
              className="w-full h-full object-cover"
            />
            <div className="absolute top-3 left-3 px-3 py-1 rounded-full glass-badge border border-white/25 text-white text-xs font-extrabold">
              {plan.badgeText || plan.category}
            </div>
            <div className="absolute bottom-3 right-3 px-3 py-1 rounded-full bg-white/95 text-emerald-950 text-xs font-bold">
              {remaining} / {plan.totalUnitsAvailable} units open
            </div>
          </div>

          <div className="mt-4">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">{plan.name}</h1>
            <p className="text-xs font-semibold text-emerald-700 mt-0.5">{plan.subtitle}</p>
            <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <MapPin className="w-4 h-4 text-emerald-600" />
              <span>{plan.location}</span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-surface-soft rounded-2xl p-3 border border-emerald-100/70">
              <p className="text-[11px] font-bold text-slate-400 uppercase">Min Investment</p>
              <p className="text-lg font-extrabold text-slate-900 mt-0.5">
                {formatINR(plan.investmentAmount)}
              </p>
            </div>
            <div className="bg-emerald-50 rounded-2xl p-3 border border-emerald-200">
              <p className="text-[11px] font-bold text-emerald-700 uppercase">Est. Daily</p>
              <p className="text-lg font-extrabold text-emerald-800 mt-0.5">
                {formatINR(plan.expectedDailyReturn)}
              </p>
            </div>
            <div className="bg-surface-soft rounded-2xl p-3 border border-emerald-100/70">
              <p className="text-[11px] font-bold text-slate-400 uppercase">Duration</p>
              <p className="text-lg font-extrabold text-slate-900 mt-0.5">{plan.durationDays} Days</p>
            </div>
            <div className="bg-surface-soft rounded-2xl p-3 border border-emerald-100/70">
              <p className="text-[11px] font-bold text-slate-400 uppercase">Est. Total Payout</p>
              <p className="text-lg font-extrabold text-slate-900 mt-0.5">
                {formatINR(plan.expectedTotalReturn)}
              </p>
            </div>
          </div>

          {/* Detailed breakdown */}
          <div className="mt-5 bg-surface-soft rounded-2xl p-4 border border-emerald-100 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium inline-flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-emerald-600" /> Projected Net Gain
              </span>
              <span className="font-extrabold text-emerald-700">
                +{formatINR(netReturn)} (+{roiPct}%)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-emerald-600" /> Payout Schedule
              </span>
              <span className="font-bold text-slate-800">{plan.payoutFrequency}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" /> Asset Category
              </span>
              <span className="font-bold text-slate-800">{plan.category}</span>
            </div>
          </div>

          <div className="mt-5">
            <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
              Property Overview
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{plan.propertyOverview}</p>
          </div>

          {plan.highlights?.length > 0 && (
            <div className="mt-5">
              <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-2">
                Key Highlights
              </h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {plan.highlights.map((h, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2 text-xs font-semibold text-slate-700 bg-surface-soft p-3 rounded-xl border border-emerald-100/70"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {eligibility?.referralTargetActive && (
            <div className="mt-5 flex items-start gap-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 text-xs text-emerald-950">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold">
                  Referral Target Before Withdrawal ({eligibility?.successfulReferrals ?? 0}/
                  {eligibility?.requiredReferrals ?? platformNotice?.requiredReferrals ?? 5})
                </p>
                <p className="text-[11px] text-emerald-900 mt-0.5">
                  Withdrawals unlock after{' '}
                  {eligibility?.requiredReferrals ?? platformNotice?.requiredReferrals ?? 5} referred
                  users complete a verified deposit. Promotional bonus is tracked separately and excluded from withdrawals unless authorized.
                </p>
              </div>
            </div>
          )}

          <div className="mt-4 flex items-start gap-2.5 bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{plan.legalDisclosure}</span>
          </div>

          <button
            type="button"
            onClick={() => setShowConfirm(true)}
            className="mt-5 w-full btn-primary-gradient text-white font-extrabold text-base py-4 rounded-full shadow-lg flex items-center justify-center gap-2 active:scale-[0.99]"
          >
            <Zap className="w-5 h-5 fill-white" />
            <span>Invest Now ({formatINR(plan.investmentAmount)})</span>
          </button>
        </div>
      </div>

      <ConfirmInvestModal
        plan={showConfirm ? plan : null}
        walletBalance={user?.walletBalance || 0}
        platformNotice={platformNotice}
        eligibility={eligibility}
        loading={investing}
        onClose={() => setShowConfirm(false)}
        onConfirm={handleConfirmInvest}
        onGoRecharge={(targetPlan) => {
          setShowConfirm(false);
          navigate(targetPlan?._id ? `/recharge?planId=${targetPlan._id}` : '/recharge');
        }}
      />
    </AppShell>
  );
}
