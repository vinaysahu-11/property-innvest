import { X, ShieldCheck, Calendar, MapPin, Wallet, AlertTriangle } from 'lucide-react';
import { formatINR } from '../../utils/format';

export default function ConfirmInvestModal({
  plan,
  walletBalance = 0,
  platformNotice = null,
  eligibility = null,
  loading,
  onClose,
  onConfirm,
  onGoRecharge,
}) {
  if (!plan) return null;

  const hasSufficientBalance = walletBalance >= plan.investmentAmount;
  const startDate = new Date();
  const maturityDate = new Date(startDate.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);
  const netProjectedGain = Math.max(0, plan.expectedTotalReturn - plan.investmentAmount);
  const requiredReferrals =
    eligibility?.requiredReferrals ?? platformNotice?.requiredReferrals ?? 5;
  const successfulReferrals = eligibility?.successfulReferrals ?? 0;
  const referralTargetActive = Boolean(eligibility?.referralTargetActive);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-white rounded-t-[28px] sm:rounded-[28px] shadow-float border border-emerald-100 overflow-hidden animate-in fade-in">
        <div className="hero-gradient hero-dots px-5 py-4 flex items-center justify-between text-white">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
              Confirm Property Allocation
            </p>
            <h3 className="text-lg font-extrabold leading-tight mt-0.5">{plan.name}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{plan.location}</span>
          </div>

          <div className="bg-surface-soft rounded-2xl border border-emerald-100 p-4 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Investment Amount</span>
              <span className="font-extrabold text-slate-900">{formatINR(plan.investmentAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Duration</span>
              <span className="font-bold text-slate-800">{plan.durationDays} Days</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Est. Daily Distribution</span>
              <span className="font-bold text-emerald-700">{formatINR(plan.expectedDailyReturn)} / day</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Maturity Payout</span>
              <span className="font-extrabold text-emerald-800">
                {formatINR(plan.expectedTotalReturn)} (+{formatINR(netProjectedGain)})
              </span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-500 font-medium">Wallet Credit Schedule</span>
              <span className="font-bold text-slate-700">After {plan.durationDays}-day cycle ends</span>
            </div>
            <div className="pt-2 border-t border-emerald-100 flex items-center justify-between text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                Start: {startDate.toLocaleDateString('en-IN')}
              </span>
              <span>Maturity: {maturityDate.toLocaleDateString('en-IN')}</span>
            </div>
          </div>

          <div
            className={`rounded-2xl p-3.5 border flex items-center justify-between ${
              hasSufficientBalance
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Wallet className="w-5 h-5 shrink-0" />
              <div>
                <p className="text-xs font-medium opacity-75">Available Wallet Balance</p>
                <p className="text-sm font-extrabold">{formatINR(walletBalance, 2)}</p>
              </div>
            </div>
            {!hasSufficientBalance && (
              <button
                type="button"
                onClick={() => onGoRecharge(plan)}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
              >
                Recharge Now
              </button>
            )}
          </div>

          {referralTargetActive && (
            <div className="flex items-start gap-2 text-[11px] text-emerald-950 leading-relaxed bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                <strong>Withdrawal Requirement:</strong> Complete{' '}
                <strong>{requiredReferrals} verified referral deposits</strong> (currently{' '}
                {successfulReferrals}/{requiredReferrals}) to unlock withdrawals. Promotional signup
                bonus is excluded unless authorized.
              </span>
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 rounded-2xl border border-slate-200 font-bold text-sm text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            {hasSufficientBalance ? (
              <button
                type="button"
                disabled={loading}
                onClick={() => onConfirm(plan)}
                className="flex-[1.5] py-3 rounded-2xl btn-primary-gradient text-white font-extrabold text-sm shadow-md disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{loading ? 'Processing...' : `Confirm ${formatINR(plan.investmentAmount)}`}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onGoRecharge(plan)}
                className="flex-[1.5] py-3 rounded-2xl btn-dark-gradient text-white font-extrabold text-sm shadow-md"
              >
                Pay via UPI / Add Funds
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
