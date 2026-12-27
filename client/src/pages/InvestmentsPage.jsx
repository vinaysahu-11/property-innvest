import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Layers, Calendar, TrendingUp, AlertTriangle, CheckCircle2, Lock } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import StatusBadge from '../components/common/StatusBadge';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import useSafeBack from '../hooks/useSafeBack';
import { extractApiError, formatDate, formatINR } from '../utils/format';

export default function InvestmentsPage() {
  const handleBack = useSafeBack('/account');
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [filterStatus, setFilterStatus] = useState('all');
  const [claimingId, setClaimingId] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['investments', filterStatus],
    queryFn: () =>
      api
        .get('/investments', { params: filterStatus !== 'all' ? { status: filterStatus } : {} })
        .then((r) => r.data),
  });

  const investments = data?.investments || [];
  const disclaimer = data?.disclaimer || '';
  const loading = isLoading && investments.length === 0;

  const handleClaimYield = async (invId) => {
    setClaimingId(invId);
    try {
      const { data: resData } = await api.post(`/investments/${invId}/claim-yield`);
      showToast(resData.message, resData.creditedAmount > 0 ? 'success' : 'info');
      await Promise.all([
        refreshUser(),
        queryClient.invalidateQueries({ queryKey: ['investments'] }),
        queryClient.invalidateQueries({ queryKey: ['wallet'] }),
      ]);
    } catch (err) {
      showToast(extractApiError(err, 'Unable to settle accrued yield.'), 'error');
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <AppShell>
      <header className="hero-gradient hero-dots pt-5 pb-12 px-4 sm:px-6 text-white rounded-b-[32px]">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={handleBack}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-base font-extrabold">My Property Investments</span>
          <Layers className="w-5 h-5 text-emerald-300" />
        </div>

        <div className="mt-4 flex gap-2">
          {['all', 'active', 'matured'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilterStatus(tab)}
              className={`px-4 py-1.5 rounded-full text-xs font-bold capitalize transition-all ${
                filterStatus === tab
                  ? 'bg-white text-emerald-950 shadow-sm'
                  : 'bg-white/10 text-emerald-100 hover:bg-white/20'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </header>
      <div className="px-4 sm:px-6 -mt-8 pb-10 space-y-4">
        {loading ? (
          <div className="bg-white rounded-[24px] h-52 animate-pulse shadow-card" />
        ) : investments.length === 0 ? (
          <div className="bg-white rounded-[26px] p-10 text-center shadow-card border border-emerald-100">
            <Layers className="w-10 h-10 text-emerald-600 mx-auto" />
            <h2 className="mt-3 text-base font-extrabold text-slate-900">No Property Orders Yet</h2>
            <p className="mt-1 text-xs text-slate-500">
              Browse curated residential and commercial property plans to start earning.
            </p>
            <Link
              to="/products"
              className="mt-4 inline-block px-5 py-2.5 rounded-full btn-primary-gradient text-white text-xs font-extrabold shadow-sm"
            >
              Browse Property Plans
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {investments.map((inv) => {
              const ys = inv.yieldState || {};
              const durationDays = ys.durationDays || inv.planSnapshot?.durationDays || 1;
              const elapsedOrSettledDays =
                inv.status === 'matured'
                  ? durationDays
                  : Math.min(durationDays, ys.elapsedDays || ys.daysCredited || 0);
              const progressPct = Math.min(100, Math.round((elapsedOrSettledDays / durationDays) * 100));

              return (
                <article
                  key={inv._id}
                  className="bg-white rounded-[24px] shadow-card border border-emerald-100 p-4 sm:p-5 space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={inv.planSnapshot?.imageUrl}
                        alt={inv.planSnapshot?.name}
                        className="w-14 h-14 rounded-2xl object-cover shrink-0 bg-emerald-950"
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                          {inv.planSnapshot?.name}
                        </h3>
                        <p className="text-xs text-slate-500 truncate">
                          {inv.planSnapshot?.location}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={inv.status} />
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-surface-soft rounded-2xl p-3 border border-emerald-100 text-center">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Invested</p>
                      <p className="text-sm font-extrabold text-slate-900">
                        {formatINR(inv.investedAmount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Cycle Return</p>
                      <p className="text-sm font-extrabold text-emerald-700">
                        {formatINR(inv.planSnapshot?.expectedTotalReturn)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Wallet Credited</p>
                      <p className="text-sm font-extrabold text-slate-900">
                        {formatINR(inv.totalYieldCredited || 0)}
                      </p>
                    </div>
                  </div>

                  {/* Progress & Dates */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1.5">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                        Start: {formatDate(inv.startDate)}
                      </span>
                      <span>Maturity: {formatDate(inv.maturityDate)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-emerald-100 overflow-hidden">
                      <div
                        className="h-full btn-primary-gradient rounded-full transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 mt-1">
                      <span>
                        {elapsedOrSettledDays} / {durationDays} days cycle progress
                      </span>
                      <span>{progressPct}% complete</span>
                    </div>
                  </div>

                  {inv.status === 'active' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="text-xs text-slate-600 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>
                          Payout of{' '}
                          <strong className="text-emerald-800">
                            {formatINR(inv.planSnapshot?.expectedTotalReturn)}
                          </strong>{' '}
                          credits to wallet after cycle ends ({formatDate(inv.maturityDate)})
                        </span>
                      </div>
                      {ys.isMaturedByTime && ys.claimableAmount > 0 && (
                        <button
                          type="button"
                          disabled={claimingId === inv._id}
                          onClick={() => handleClaimYield(inv._id)}
                          className="px-4 py-1.5 rounded-full btn-primary-gradient text-white text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <TrendingUp className="w-3.5 h-3.5" />
                          <span>{claimingId === inv._id ? 'Settling...' : 'Credit Maturity Payout'}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {inv.status === 'matured' && (
                    <div className="flex items-center gap-1.5 text-xs font-bold text-teal-700 pt-1 border-t border-slate-100">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Plan matured on {formatDate(inv.maturedAt || inv.maturityDate)}</span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
