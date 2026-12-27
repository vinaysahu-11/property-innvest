import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Zap,
  Copy,
  Check,
  Users,
  Building2,
  Share2,
  Link2,
  MessageCircle,
  Send,
} from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { formatDate, formatINR } from '../utils/format';

export default function TeamPage() {
  const { showToast } = useToast();

  const [activeLevel, setActiveLevel] = useState(1);
  const [copiedType, setCopiedType] = useState('');

  const { data: referral = null, isLoading } = useQuery({
    queryKey: ['referrals'],
    queryFn: () => api.get('/referrals').then((r) => r.data.referral),
  });
  const loading = isLoading && !referral;

  const referralCode = referral?.referralCode || '-----';
  const inviteUrl = `${window.location.origin}/register?ref=${referralCode}`;

  const copyText = async (text, type) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      showToast(type === 'code' ? 'Invite code copied!' : 'Referral link copied!', 'success');
      setTimeout(() => setCopiedType(''), 2000);
    } catch {
      showToast('Copy failed. Please select and copy manually.', 'error');
    }
  };

  const handleNativeShare = async () => {
    const shareText = `Join PropVault Realty fractional property investments using my invite code ${referralCode}: ${inviteUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join PropVault Realty', text: shareText, url: inviteUrl });
      } catch {
        // User cancelled native share
      }
    } else {
      copyText(inviteUrl, 'link');
    }
  };

  const currentMembers = referral?.levels?.[activeLevel] || [];
  const levelRate = referral?.rates?.[activeLevel] || 0;

  return (
    <AppShell>
      {/* Top Banner matching Screenshot 3 */}
      <header className="hero-gradient hero-dots pt-6 pb-20 px-4 sm:px-6 text-white text-center rounded-b-[32px]">
        <p className="text-sm sm:text-base font-bold tracking-tight text-emerald-50">
          Grow your team, grow your earnings
        </p>
      </header>

      <div className="px-4 sm:px-6 -mt-14 space-y-5">
        {/* Commission Earned Hero Card matching Screenshot 3 */}
        <div className="bg-white rounded-[26px] shadow-card border border-emerald-100 p-5 sm:p-6 flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-extrabold tracking-wider text-emerald-800 uppercase">
                <Zap className="w-3.5 h-3.5 text-emerald-600 fill-emerald-600" />
                <span>Commission Earned</span>
              </span>
              {(referral?.isSpecialAccount || referral?.eligibility?.isSpecialAccount) && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-extrabold tracking-wider text-amber-800 uppercase">
                  Special Account
                </span>
              )}
            </div>
            <p className="mt-2.5 text-3xl sm:text-4xl font-extrabold text-slate-900">
              {formatINR(referral?.totalEarned || 0)}
            </p>
            <div className="mt-2.5 flex items-center gap-2 flex-wrap">
              <span className="px-3 py-1 rounded-full btn-primary-gradient text-white text-xs font-extrabold">
                {referral?.commissionMode === 'percentage'
                  ? `${referral?.rates?.[1] || 10}%`
                  : formatINR(referral?.flatCommissionAmount ?? 15)}
              </span>
              <span className="text-xs font-medium text-slate-500 leading-tight">
                {referral?.isSpecialAccount || referral?.eligibility?.isSpecialAccount
                  ? 'per verified referral deposit · Direct withdrawal once balance crosses ₹200'
                  : referral?.commissionMode === 'percentage'
                    ? 'on qualifying plan investments · Unlimited referrals'
                    : 'per verified referral deposit · Unlimited referrals'}
              </span>
            </div>
          </div>

          {/* Glowing Sun / Property Orb matching Screenshot 3 */}
          <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 flex items-center justify-center">
            <div className="absolute inset-0 rounded-full border border-emerald-200/80 animate-spin" style={{ animationDuration: '18s' }}>
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 absolute -top-1 left-1/2 -translate-x-1/2" />
            </div>
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-amber-300 via-amber-400 to-emerald-500 shadow-lg flex items-center justify-center">
              <Building2 className="w-7 h-7 text-white" />
            </div>
          </div>
        </div>

        {/* 3-Column Metrics Summary matching Screenshot 3 */}
        <div className="bg-white rounded-[22px] shadow-card border border-emerald-100 p-4 grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="w-9 h-9 mx-auto rounded-xl bg-emerald-700 text-white flex items-center justify-center shadow-sm">
              <Users className="w-4 h-4" />
            </div>
            <p className="mt-2 text-lg font-extrabold text-slate-900">
              {referral?.eligibility?.referralTargetActive
                ? `${referral?.successfulReferrals ?? 0}/${referral?.requiredReferrals ?? 5}`
                : referral?.successfulReferrals ?? 0}
            </p>
            <p className="text-xs font-medium text-slate-500">
              {referral?.eligibility?.referralTargetActive ? 'Referral Target' : 'Qualified Referrals'}
            </p>
          </div>

          <div>
            <div className="w-9 h-9 mx-auto rounded-xl bg-amber-400 text-white flex items-center justify-center shadow-sm">
              <Building2 className="w-4 h-4" />
            </div>
            <p className="mt-2 text-lg font-extrabold text-amber-500">
              {formatINR(referral?.bonusBalance || 0)}
            </p>
            <p className="text-xs font-medium text-slate-500">Signup Bonus</p>
          </div>

          <div>
            <div className="w-9 h-9 mx-auto rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-sm">
              <Zap className="w-4 h-4" />
            </div>
            <p className="mt-2 text-lg font-extrabold text-slate-900">
              {formatINR(referral?.clearedCommissionBalance || referral?.totalEarned || 0)}
            </p>
            <p className="text-xs font-medium text-slate-500">
              Cleared ({formatINR(referral?.pendingCommissionBalance || 0)} Pending)
            </p>
          </div>
        </div>

        {/* Referral Target Progress & Withdrawal Eligibility Strip (visible only after first plan completes) */}
        {referral?.eligibility?.referralTargetActive && (
          <div className="bg-white rounded-[22px] shadow-card border border-emerald-100 p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-slate-900">
                Withdrawal Unlock Progress ({referral.successfulReferrals ?? 0} / {referral.requiredReferrals ?? 5})
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                  referral.eligibility?.referralTargetMet
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {referral.eligibility?.referralTargetMet ? 'Target Reached' : 'In Progress'}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{
                  width: `${
                    (referral.requiredReferrals || 5) > 0
                      ? Math.min(100, Math.round(((referral.successfulReferrals || 0) / (referral.requiredReferrals || 5)) * 100))
                      : 100
                  }%`,
                }}
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Only genuine verified referral deposits count toward your {referral.requiredReferrals ?? 5} referral target. You can refer unlimited partners and earn {formatINR(referral.flatCommissionAmount ?? 15)} each.
            </p>
          </div>
        )}

        {/* Step 1: Share Your Code matching Screenshot 3 */}
        <section>
          <div className="flex items-center gap-2.5 mb-2.5">
            <span className="w-6 h-6 rounded-full btn-primary-gradient text-white text-xs font-extrabold flex items-center justify-center">
              1
            </span>
            <h2 className="text-base font-extrabold text-slate-900">Share your code</h2>
          </div>

          <div className="bg-white rounded-[24px] shadow-card border border-emerald-100 p-4 sm:p-5 space-y-3.5">
            {/* Dashed code box */}
            <div className="rounded-2xl border-2 border-dashed border-emerald-200 bg-surface-soft px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-2xl sm:text-3xl font-extrabold tracking-[0.35em] text-emerald-950 pl-1">
                {referralCode}
              </span>
              <button
                type="button"
                onClick={() => copyText(referralCode, 'code')}
                className="btn-primary-gradient text-white px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm shrink-0"
              >
                {copiedType === 'code' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedType === 'code' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <p className="text-center text-[11px] font-bold tracking-widest uppercase text-slate-400">
              Your Personal Invite Code
            </p>

            {/* Referral URL field */}
            <div className="flex items-center gap-2 bg-surface-soft border border-emerald-100 rounded-xl p-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
                <Link2 className="w-4 h-4" />
              </div>
              <input
                type="text"
                readOnly
                value={inviteUrl}
                className="flex-1 bg-transparent text-xs font-semibold text-slate-700 outline-none truncate"
              />
              <button
                type="button"
                onClick={() => copyText(inviteUrl, 'link')}
                className="w-8 h-8 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 flex items-center justify-center shrink-0"
              >
                {copiedType === 'link' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>

            {/* Share via social row */}
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-semibold text-slate-500">Share via</span>
              <div className="flex items-center gap-2.5">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `Invest in fractional properties on PropVault Realty using invite code ${referralCode}: ${inviteUrl}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Share on WhatsApp"
                  className="w-9 h-9 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-sm"
                >
                  <MessageCircle className="w-4 h-4" />
                </a>
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(
                    `Join PropVault Realty with code ${referralCode}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Share on Telegram"
                  className="w-9 h-9 rounded-full bg-sky-500 hover:bg-sky-600 text-white flex items-center justify-center shadow-sm"
                >
                  <Send className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={handleNativeShare}
                  aria-label="Share link"
                  className="w-9 h-9 rounded-full btn-dark-gradient text-white flex items-center justify-center shadow-sm"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Step 2: Your Team Levels matching Screenshot 3 */}
        <section>
          <div className="flex items-center gap-2.5 mb-2.5">
            <span className="w-6 h-6 rounded-full btn-primary-gradient text-white text-xs font-extrabold flex items-center justify-center">
              2
            </span>
            <h2 className="text-base font-extrabold text-slate-900">Your team</h2>
          </div>

          {/* Level Segmented Tabs */}
          <div className="bg-white rounded-2xl p-1.5 shadow-card border border-emerald-100 grid grid-cols-3 gap-1">
            {[1, 2, 3].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setActiveLevel(lvl)}
                className={`py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 ${
                  activeLevel === lvl
                    ? 'btn-primary-gradient text-white shadow-sm'
                    : 'text-slate-600 hover:bg-surface-soft'
                }`}
              >
                {activeLevel === lvl && <Zap className="w-3.5 h-3.5 fill-white" />}
                <span>
                  Level {lvl} ({referral?.levels?.[lvl]?.length || 0})
                </span>
              </button>
            ))}
          </div>

          <div className="mt-3 bg-white rounded-[24px] shadow-card border border-emerald-100 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Level {activeLevel} partners
                </h3>
                <p className="text-xs text-slate-500">
                  {referral?.commissionMode === 'percentage'
                    ? `Partners at level ${activeLevel} · ${levelRate}% plan commission`
                    : activeLevel === 1
                    ? `Unlimited referrals · ${formatINR(referral?.flatCommissionAmount ?? 15)} per verified deposit`
                    : `Partners at level ${activeLevel}`}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-extrabold">
                {referral?.commissionMode === 'percentage'
                  ? `${levelRate}% Rate`
                  : `${formatINR(referral?.flatCommissionAmount ?? 15)} / Referral`}
              </span>
            </div>

            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400">Loading team network...</div>
            ) : currentMembers.length === 0 ? (
              <div className="py-8 text-center">
                <Users className="w-9 h-9 text-slate-300 mx-auto" />
                <p className="mt-2 text-sm font-bold text-slate-700">
                  No Level {activeLevel} partners yet
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Share your code ({referralCode}) to build your partner network.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {currentMembers.map((member) => (
                  <div key={member.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-extrabold text-slate-900">{member.maskedMobile}</p>
                      <p className="text-[11px] text-slate-400">
                        Joined {formatDate(member.joinedAt)} · Invested {formatINR(member.totalInvested)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-extrabold text-emerald-700">
                        +{formatINR(member.commissionEarnedFromMember)}
                      </p>
                      <p className="text-[10px] text-slate-400 font-semibold uppercase">Earned</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {referral?.isSpecialAccount || referral?.eligibility?.isSpecialAccount ? (
              <p className="mt-3 pt-3 border-t border-slate-100 text-[11px] text-amber-800 font-medium leading-relaxed">
                Special Account active: No deposit, plan tenure, or 5-referral gate applies. Earn{' '}
                {formatINR(referral?.flatCommissionAmount ?? 15)} per verified referral deposit and withdraw
                directly once your balance crosses {formatINR(referral?.eligibility?.minWithdrawal ?? 200)}.
              </p>
            ) : (
              referral?.disclosure && (
                <p className="mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-400 leading-relaxed">
                  {referral.disclosure}
                </p>
              )
            )}
          </div>
        </section>

        {/* Referred Registrations & Qualifying Purchase Status */}
        <section>
          <div className="flex items-center gap-2.5 mb-2.5">
            <span className="w-6 h-6 rounded-full btn-primary-gradient text-white text-xs font-extrabold flex items-center justify-center">
              3
            </span>
            <h2 className="text-base font-extrabold text-slate-900">
              Referred Registrations ({referral?.referredUsers?.length || 0})
            </h2>
          </div>

          <div className="bg-white rounded-[24px] shadow-card border border-emerald-100 overflow-hidden">
            {!(referral?.referredUsers || []).length ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No referred registrations yet. Share your link to start earning qualifying commissions.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {referral.referredUsers.map((refRow) => (
                  <div key={refRow._id} className="p-4 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-extrabold text-slate-900 truncate">
                        {refRow.referredName || 'Partner'} · {refRow.referredMobileMasked}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Registered {formatDate(refRow.createdAt)}
                        {refRow.status === 'qualified'
                          ? ` · ${refRow.qualifyingPlanName || `Deposited ${formatINR(refRow.depositAmount || refRow.purchaseAmount)}`}`
                          : ' · Awaiting first verified deposit'}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                        refRow.status === 'qualified'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {refRow.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Individual Commission Records History */}
        <section>
          <div className="flex items-center gap-2.5 mb-2.5">
            <span className="w-6 h-6 rounded-full btn-primary-gradient text-white text-xs font-extrabold flex items-center justify-center">
              4
            </span>
            <h2 className="text-base font-extrabold text-slate-900">
              Commission History ({referral?.commissions?.length || 0})
            </h2>
          </div>

          <div className="bg-white rounded-[24px] shadow-card border border-emerald-100 overflow-hidden">
            {!(referral?.commissions || []).length ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No commissions generated yet. Commissions appear when a referred partner completes a verified deposit.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-soft text-slate-500 uppercase font-bold border-b border-emerald-100">
                    <tr>
                      <th className="px-4 py-3">Referral Name</th>
                      <th className="px-4 py-3">Deposit / Amount</th>
                      <th className="px-4 py-3">Commission</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {referral.commissions.map((c) => (
                      <tr key={c._id} className="hover:bg-surface-soft/50">
                        <td className="px-4 py-3">
                          <p className="font-extrabold text-slate-900">{c.referralName}</p>
                          <p className="text-[10px] text-slate-400">
                            {c.planName} ·{' '}
                            {c.ratePercent > 0
                              ? `L${c.level} (${c.ratePercent}%)`
                              : `Flat ${formatINR(c.commissionAmount)}`}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-700">
                          {formatINR(c.purchaseAmount)}
                        </td>
                        <td className="px-4 py-3 font-extrabold text-emerald-700">
                          +{formatINR(c.commissionAmount)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                              c.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : c.status === 'rejected'
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                          {formatDate(c.createdAt)}
                        </td>
                      </tr>
                    ))}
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
