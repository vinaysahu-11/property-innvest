import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Landmark,
  AlertTriangle,
  ArrowUpRight,
  Lock,
  CheckCircle2,
  ExternalLink,
  Clock,
  Sparkles,
} from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import StatusBadge from '../components/common/StatusBadge';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import useSafeBack from '../hooks/useSafeBack';
import { extractApiError, formatDate, formatDateTime, formatINR } from '../utils/format';

function getUserStatusLabel(status, fallback) {
  return status === 'approved' ? 'Approved' : fallback || status;
}

export default function WithdrawPage() {
  const handleBack = useSafeBack('/');
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [amount, setAmount] = useState('');
  const [selectedBankId, setSelectedBankId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [expandedId, setExpandedId] = useState(null);

  const { data: cfgData } = useQuery({
    queryKey: ['withdrawals-config'],
    queryFn: () => api.get('/withdrawals/config').then((r) => r.data),
  });

  const { data: bankData } = useQuery({
    queryKey: ['bank-accounts'],
    queryFn: () => api.get('/users/bank-accounts').then((r) => r.data),
  });

  const { data: listData } = useQuery({
    queryKey: ['withdrawals'],
    queryFn: () => api.get('/withdrawals').then((r) => r.data),
  });

  const rules = cfgData?.rules || null;
  const eligibility = cfgData?.eligibility || null;
  const bankAccounts = bankData?.bankAccounts || [];
  const withdrawals = listData?.withdrawals || [];

  useEffect(() => {
    if (bankAccounts.length > 0 && !selectedBankId) {
      setSelectedBankId(bankAccounts[0].id);
    }
  }, [bankAccounts, selectedBankId]);

  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!selectedBankId) {
      showToast('Please select a saved bank account.', 'error');
      return;
    }

    setSubmitting(true);
    const idempotencyKey = `wd_${user?.id || 'u'}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      const { data } = await api.post('/withdrawals', {
        amount: Number(amount),
        bankAccountId: selectedBankId,
        idempotencyKey,
      });
      showToast(data.message, 'success');
      setAmount('');
      await Promise.all([
        refreshUser(),
        queryClient.invalidateQueries({ queryKey: ['withdrawals'] }),
        queryClient.invalidateQueries({ queryKey: ['withdrawals-config'] }),
        queryClient.invalidateQueries({ queryKey: ['wallet'] }),
      ]);
    } catch (err) {
      showToast(extractApiError(err, 'Withdrawal request failed.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const minWd = rules?.MIN_AMOUNT || 200;
  const maxWd = rules?.MAX_AMOUNT || 100000;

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
          <span className="text-base font-extrabold">Withdrawals</span>
          <Landmark className="w-5 h-5 text-emerald-300" />
        </div>
      </header>

      <div className="px-4 sm:px-6 -mt-12 pb-10 space-y-5">
        <div className="bg-white rounded-[26px] shadow-float border border-emerald-100 p-5 sm:p-6 space-y-4">
          {/* Withdrawal Eligibility Gate */}
          {eligibility && (
            <div
              className={`rounded-2xl border p-4 space-y-3 text-xs ${
                eligibility.eligible
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : 'bg-amber-50/80 border-amber-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-extrabold text-slate-900">Withdrawal Eligibility Checklist</p>
                  {eligibility.isSpecialAccount && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-extrabold uppercase">
                      <Sparkles className="w-3 h-3" /> Special Account
                    </span>
                  )}
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                    eligibility.eligible
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-600 text-white'
                  }`}
                >
                  {eligibility.eligible ? 'ELIGIBLE' : 'REQUIREMENTS PENDING'}
                </span>
              </div>

              {eligibility.isSpecialAccount && (
                <p className="text-[11px] font-semibold text-emerald-900 bg-white/80 rounded-xl px-3 py-2 border border-emerald-200/80">
                  Special Account active: No deposit, investment, or referral-count gate applies. Withdraw directly once referral earnings cross ₹{minWd}.
                </p>
              )}

              <div
                className={`grid grid-cols-1 ${
                  eligibility.referralTargetActive ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                } gap-2.5`}
              >
                {eligibility.referralTargetActive && (
                  <div className="bg-white/90 rounded-xl p-2.5 border border-emerald-100">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Referral Target</p>
                    <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                      {eligibility.successfulReferrals} / {eligibility.requiredReferrals} Qualified
                    </p>
                    <p className={`text-[10px] font-bold ${eligibility.referralTargetMet ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {eligibility.referralTargetMet ? 'Target Met' : 'Need more verified deposits'}
                    </p>
                  </div>
                )}

                <div className="bg-white/90 rounded-xl p-2.5 border border-emerald-100">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Cleared Commission</p>
                  <p className="text-sm font-extrabold text-emerald-700 mt-0.5">
                    {formatINR(eligibility.clearedCommissionBalance || 0)}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Pending Approval: {formatINR(eligibility.pendingCommissionBalance || 0)}
                  </p>
                </div>

                <div className="bg-white/90 rounded-xl p-2.5 border border-emerald-100">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Signup Bonus</p>
                  <p className="text-sm font-extrabold text-amber-700 mt-0.5">
                    {formatINR(eligibility.bonusBalance || 0)}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {eligibility.allowBonusWithdrawal ? 'Authorized for withdrawal' : 'Excluded from withdrawals'}
                  </p>
                </div>
              </div>

              {eligibility.reasons?.length > 0 && (
                <ul className="space-y-1 text-[11px] font-semibold text-amber-950 bg-white/70 rounded-xl p-2.5 border border-amber-200/70">
                  {eligibility.reasons.map((reason, idx) => (
                    <li key={idx}>• {reason}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Balance & Min/Max Strip */}
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Available Withdrawable Balance
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">
              {formatINR(eligibility ? eligibility.withdrawableBalance : user?.walletBalance || 0, 2)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 bg-surface-soft rounded-2xl p-3 border border-emerald-100 text-xs">
            <div>
              <p className="text-slate-500 font-medium">Minimum Withdrawal</p>
              <p className="text-sm font-extrabold text-slate-900">{formatINR(minWd)}</p>
            </div>
            <div>
              <p className="text-slate-500 font-medium">Maximum Withdrawal</p>
              <p className="text-sm font-extrabold text-slate-900">{formatINR(maxWd)}</p>
            </div>
          </div>

          <form onSubmit={handleWithdraw} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Withdrawal Amount
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-4 text-2xl font-extrabold text-emerald-800">₹</span>
                <input
                  type="number"
                  min={minWd}
                  max={maxWd}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder={`Enter ₹${minWd} – ₹${maxWd.toLocaleString('en-IN')}`}
                  className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-surface-soft border border-emerald-200 focus:border-brand-700 outline-none text-xl font-extrabold text-slate-900"
                />
              </div>
            </div>

            {/* Select Saved Bank Account */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Select Bank Account
                </label>
                <Link
                  to="/account/bank"
                  className="text-xs font-bold text-brand-700 hover:text-brand-900 underline"
                >
                  + Add New Bank
                </Link>
              </div>

              {bankAccounts.length === 0 ? (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2 text-xs text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>Add a locked bank account before submitting a withdrawal request.</span>
                  </div>
                  <Link
                    to="/account/bank"
                    className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold shrink-0"
                  >
                    Add Bank
                  </Link>
                </div>
              ) : (
                <div className="space-y-2">
                  {bankAccounts.map((acc) => {
                    const isSelected = selectedBankId === acc.id;
                    return (
                      <label
                        key={acc.id}
                        className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-emerald-50/80 border-emerald-500 shadow-sm'
                            : 'bg-surface-soft border-emerald-100 hover:border-emerald-300'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="radio"
                            name="bankAccount"
                            checked={isSelected}
                            onChange={() => setSelectedBankId(acc.id)}
                            className="text-emerald-700"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-slate-900 truncate">
                              {acc.bankName} · {acc.accountNumberMasked}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {acc.accountHolderName} · IFSC {acc.ifscCode}
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 text-white text-[10px] font-bold shrink-0">
                          <Lock className="w-2.5 h-2.5" /> {acc.accountCode}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-start gap-2 text-[11px] text-slate-500 bg-slate-50 rounded-xl p-3">
              <Clock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Requested funds are reserved immediately. Withdrawals are reviewed and processed
                directly to your selected bank account.
              </span>
            </div>

            <button
              type="submit"
              disabled={bankAccounts.length === 0 || submitting || (eligibility && !eligibility.eligible)}
              className="w-full btn-dark-gradient text-white font-extrabold text-sm py-3.5 rounded-full shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Submitting Request...'
                  : eligibility && !eligibility.eligible
                    ? 'Complete Eligibility Requirements to Withdraw'
                    : 'Submit Withdrawal'}
              </span>
            </button>
          </form>
        </div>

        {/* Withdrawal History Table + Timeline */}
        <section>
          <h2 className="text-sm font-extrabold text-slate-900 mb-2.5">Withdrawal History</h2>
          <div className="bg-white rounded-[24px] shadow-card border border-emerald-100 overflow-hidden">
            {withdrawals.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No withdrawal requests submitted yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-soft text-slate-500 uppercase font-bold border-b border-emerald-100">
                    <tr>
                      <th className="px-4 py-3">Request ID</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {withdrawals.map((wd) => {
                      const isOpen = expandedId === wd._id;
                      return (
                        <Fragment key={wd._id}>
                          <tr
                            onClick={() => setExpandedId(isOpen ? null : wd._id)}
                            className="hover:bg-surface-soft/70 cursor-pointer"
                          >
                            <td className="px-4 py-3.5 font-mono font-extrabold text-slate-900">
                              {wd.requestId || wd.referenceCode}
                              <span className="block text-[10px] font-sans font-semibold text-slate-400">
                                {wd.bankSnapshot?.bankName} · {wd.bankSnapshot?.accountNumberMasked}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 font-extrabold text-slate-900">
                              {formatINR(wd.amount)}
                            </td>
                            <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap">
                              {formatDate(wd.createdAt)}
                            </td>
                            <td className="px-4 py-3.5">
                              <StatusBadge
                                status={wd.status}
                                label={getUserStatusLabel(wd.status, wd.statusLabel)}
                              />
                            </td>
                          </tr>
                          {isOpen && (
                            <tr key={`${wd._id}_detail`} className="bg-surface-soft/50">
                              <td colSpan={4} className="px-4 py-3.5 space-y-2.5">
                                {wd.utrNumber && (
                                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <div>
                                      <p className="font-extrabold text-emerald-900 inline-flex items-center gap-1">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                        Bank Transfer Completed
                                      </p>
                                      <p className="text-emerald-800 mt-0.5">
                                        UTR: <strong className="font-mono">{wd.utrNumber}</strong>
                                        {wd.transferDate ? ` · Date: ${formatDate(wd.transferDate)}` : ''}
                                      </p>
                                    </div>
                                    {wd.paymentProofUrl && (
                                      <a
                                        href={wd.paymentProofUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 font-bold"
                                      >
                                        Proof <ExternalLink className="w-3 h-3" />
                                      </a>
                                    )}
                                  </div>
                                )}
                                <div className="space-y-1.5">
                                  <p className="text-[11px] font-bold uppercase text-slate-400">
                                    Status Timeline
                                  </p>
                                  {(wd.statusTimeline?.length
                                    ? wd.statusTimeline
                                    : [
                                        {
                                          status: wd.status,
                                          label: wd.statusLabel,
                                          note: wd.remarks,
                                          timestamp: wd.updatedAt || wd.createdAt,
                                        },
                                      ]
                                  ).map((step, i) => (
                                    <div key={i} className="flex items-start gap-2 text-[11px]">
                                      <span className="w-2 h-2 rounded-full bg-emerald-600 mt-1.5 shrink-0" />
                                      <div>
                                        <p className="font-bold text-slate-800">
                                          {getUserStatusLabel(step.status, step.label)}{' '}
                                          <span className="font-normal text-slate-400">
                                            · {formatDateTime(step.timestamp)}
                                          </span>
                                        </p>
                                        {step.note && <p className="text-slate-500">{step.note}</p>}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
