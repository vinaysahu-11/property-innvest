import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  Plus,
  Landmark,
  Filter,
  Gift,
  CheckCircle2,
} from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import StatusBadge from '../components/common/StatusBadge';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import useSafeBack from '../hooks/useSafeBack';
import { formatDateTime, formatINR } from '../utils/format';

const TX_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'recharge', label: 'Deposits' },
  { key: 'investment', label: 'Investments' },
  { key: 'yield', label: 'Earnings' },
  { key: 'withdrawal_request', label: 'Withdrawals' },
  { key: 'referral_commission', label: 'Referrals' },
  { key: 'scratch_bonus', label: 'Scratch Rewards' },
];

export default function WalletPage() {
  const navigate = useNavigate();
  const handleBack = useSafeBack('/');
  const { user } = useAuth();

  const [filterType, setFilterType] = useState('all');
  const [viewMode, setViewMode] = useState('transactions');

  const { data: summaryData } = useQuery({
    queryKey: ['wallet'],
    queryFn: () => api.get('/wallet').then((r) => r.data),
  });

  const { data: txData, isLoading: txLoading } = useQuery({
    queryKey: ['wallet-transactions', filterType],
    queryFn: () => api.get('/wallet/transactions', { params: { type: filterType } }).then((r) => r.data),
  });

  const wallet = summaryData?.wallet || null;
  const eligibility = summaryData?.eligibility || null;
  const bonusLedger = summaryData?.bonusLedger || [];
  const deposits = summaryData?.recentDeposits || [];
  const transactions = txData?.transactions || [];
  const loading = txLoading && transactions.length === 0;

  return (
    <AppShell>
      <header className="hero-gradient hero-dots pt-5 pb-16 px-4 sm:px-6 text-white rounded-b-[32px]">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={handleBack}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-base font-extrabold">Wallet & Ledger</span>
          <Wallet className="w-5 h-5 text-emerald-300" />
        </div>
      </header>

      <div className="px-4 sm:px-6 -mt-12 space-y-5">
        {/* Wallet Metrics Card */}
        <div className="bg-white rounded-[26px] shadow-float border border-emerald-100 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Available Wallet Balance
              </p>
              <p className="text-3xl font-extrabold text-slate-900 mt-1">
                {formatINR(wallet?.availableBalance || 0, 2)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-bold uppercase text-amber-700 inline-flex items-center gap-1">
                <Gift className="w-3.5 h-3.5" /> Signup Bonus Ledger
              </p>
              <p className="text-lg font-extrabold text-amber-800">
                {formatINR(wallet?.bonusBalance || 0, 2)}
              </p>
              <p className="text-[10px] font-semibold text-slate-500">
                {eligibility?.allowBonusWithdrawal ? 'Withdrawable Authorized' : 'Non-withdrawable Promo'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-surface-soft rounded-2xl p-3 border border-emerald-100">
            <div>
              <p className="text-[11px] text-slate-500 font-medium">Deposit Balance</p>
              <p className="text-sm font-extrabold text-slate-900">
                {formatINR(wallet?.totalDeposited || 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 font-medium">Withdrawn</p>
              <p className="text-sm font-extrabold text-slate-900">
                {formatINR(wallet?.totalWithdrawn || 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 font-medium">Cleared Commission</p>
              <p className="text-sm font-extrabold text-emerald-700">
                {formatINR(wallet?.clearedCommissionBalance || 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 font-medium">Pending Commission</p>
              <p className="text-sm font-extrabold text-amber-700">
                {formatINR(wallet?.pendingCommissionBalance || 0)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => navigate('/recharge')}
              className="btn-primary-gradient text-white font-extrabold text-sm py-3 rounded-2xl inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>
                Recharge (Min ₹{wallet?.minDepositAmount ?? (user?.unrestrictedDeposit ? 1 : 250)})
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/withdraw')}
              className="btn-dark-gradient text-white font-extrabold text-sm py-3 rounded-2xl inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <Landmark className="w-4 h-4" />
              <span>Withdraw</span>
            </button>
          </div>
        </div>

        {/* Ledger Mode Tabs */}
        <div className="bg-white rounded-2xl p-1.5 shadow-card border border-emerald-100 grid grid-cols-3 gap-1">
          {[
            { id: 'transactions', label: 'Transactions' },
            { id: 'bonus', label: `Bonus Ledger (${bonusLedger.length})` },
            { id: 'deposits', label: `Deposits (${deposits.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewMode(tab.id)}
              className={`py-2 rounded-xl text-xs font-extrabold transition-all ${
                viewMode === tab.id
                  ? 'btn-primary-gradient text-white shadow-sm'
                  : 'text-slate-600 hover:bg-surface-soft'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {viewMode === 'transactions' && (
          <>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <Filter className="w-4 h-4 text-slate-400 shrink-0" />
              {TX_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilterType(f.key)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                    filterType === f.key
                      ? 'btn-primary-gradient text-white shadow-sm'
                      : 'bg-white text-slate-600 border border-emerald-100 hover:bg-emerald-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="bg-white rounded-[24px] shadow-card border border-emerald-100 overflow-hidden">
              {loading ? (
                <div className="p-8 text-center text-xs text-slate-400">Loading transaction ledger...</div>
              ) : transactions.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-sm font-bold text-slate-700">No transactions yet</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Deposits, investments, returns, and withdrawals will appear here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {transactions.map((tx) => {
                    const isCredit = tx.direction === 'credit';
                    return (
                      <div key={tx._id} className="p-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              isCredit ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {isCredit ? <ArrowDownLeft className="w-5 h-5" /> : <ArrowUpRight className="w-5 h-5" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold text-slate-900 truncate">{tx.title}</p>
                            <p className="text-xs text-slate-500 truncate">{tx.description}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">{formatDateTime(tx.createdAt)}</p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p className={`text-sm font-extrabold ${isCredit ? 'text-emerald-700' : 'text-slate-900'}`}>
                            {isCredit ? '+' : '-'}
                            {formatINR(tx.amount)}
                          </p>
                          <div className="mt-1">
                            <StatusBadge status={tx.status} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {viewMode === 'bonus' && (
          <div className="bg-white rounded-[24px] shadow-card border border-emerald-100 overflow-hidden">
            {eligibility?.signupBonusRestrictionNote && (
              <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 font-medium">
                {eligibility.signupBonusRestrictionNote}
              </div>
            )}
            {bonusLedger.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">No promotional bonus entries yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {bonusLedger.map((entry) => (
                  <div key={entry._id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-900 truncate">{entry.description}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {entry.isWithdrawable ? 'Authorized Withdrawable' : 'Non-withdrawable Promotional Ledger'} ·{' '}
                        {formatDateTime(entry.createdAt)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`text-sm font-extrabold ${entry.direction === 'credit' ? 'text-amber-700' : 'text-slate-800'}`}>
                        {entry.direction === 'credit' ? '+' : '-'}
                        {formatINR(entry.amount)}
                      </p>
                      <p className="text-[10px] text-slate-400">Bal: {formatINR(entry.balanceAfter)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {viewMode === 'deposits' && (
          <div className="bg-white rounded-[24px] shadow-card border border-emerald-100 overflow-hidden">
            {deposits.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No verified deposits recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {deposits.map((dep) => (
                  <div key={dep._id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-900 inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>Verified Deposit {formatINR(dep.amount)}</span>
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {dep.utrNumber
                          ? `UTR: ${dep.utrNumber} · ${dep.bankName || 'Verified UPI'} · Paid ${formatINR(dep.payableAmount, 2)}`
                          : `Payment ID: ${dep.razorpayPaymentId} · Paid ${formatINR(dep.payableAmount, 2)}`}
                      </p>
                      <p className="text-[11px] text-slate-400">{formatDateTime(dep.verifiedAt || dep.createdAt)}</p>
                    </div>
                    <StatusBadge status={dep.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
