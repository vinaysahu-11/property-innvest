import { useEffect, useState } from 'react';
import {
  Share2,
  Save,
  CheckCircle2,
  XCircle,
  Download,
  ShieldCheck,
  Gift,
  Users,
  IndianRupee,
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDateTime, formatINR } from '../../utils/format';

export default function AdminReferralsPage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState('commissions');
  const [commissionStatusFilter, setCommissionStatusFilter] = useState('all');

  // Unified Configuration State
  const [level1, setLevel1] = useState('10');
  const [level2, setLevel2] = useState('5');
  const [level3, setLevel3] = useState('2');
  const [disclosure, setDisclosure] = useState('');
  const [signupBonusEnabled, setSignupBonusEnabled] = useState(true);
  const [signupBonusAmount, setSignupBonusAmount] = useState('50');
  const [signupBonusWithdrawable, setSignupBonusWithdrawable] = useState(false);
  const [signupBonusRestrictionNote, setSignupBonusRestrictionNote] = useState('');
  const [minDepositAmount, setMinDepositAmount] = useState('250');
  const [requiredReferrals, setRequiredReferrals] = useState('5');
  const [enforceForWithdrawal, setEnforceForWithdrawal] = useState(true);
  const [requireFirstPlanCompletion, setRequireFirstPlanCompletion] = useState(true);
  const [commissionMode, setCommissionMode] = useState('flat_deposit');
  const [flatCommissionAmount, setFlatCommissionAmount] = useState('15');
  const [requireAdminApproval, setRequireAdminApproval] = useState(false);
  const [eligiblePlanMinAmount, setEligiblePlanMinAmount] = useState('199');
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState(null);

  const loadData = async () => {
    try {
      const res = await adminApi.get('/referrals');
      setData(res.data);
      const r = res.data.rules || {};
      const rates = r.rates || {};
      setLevel1(String(rates[1] ?? 10));
      setLevel2(String(rates[2] ?? 5));
      setLevel3(String(rates[3] ?? 2));
      setDisclosure(r.disclosure || '');

      if (r.signupBonus) {
        setSignupBonusEnabled(Boolean(r.signupBonus.enabled));
        setSignupBonusAmount(String(r.signupBonus.amount ?? 50));
        setSignupBonusWithdrawable(Boolean(r.signupBonus.withdrawable));
        setSignupBonusRestrictionNote(r.signupBonus.usageRestrictionNote || '');
      }
      if (r.minDepositAmount !== undefined) {
        setMinDepositAmount(String(r.minDepositAmount));
      }
      if (r.referralTarget) {
        setRequiredReferrals(String(r.referralTarget.requiredReferrals ?? 5));
        setEnforceForWithdrawal(Boolean(r.referralTarget.enforceForWithdrawal));
        setRequireFirstPlanCompletion(r.referralTarget.requireFirstPlanCompletion !== false);
      }
      if (r.commissionSettings) {
        setCommissionMode(r.commissionSettings.mode || 'flat_deposit');
        setFlatCommissionAmount(String(r.commissionSettings.flatCommissionAmount ?? 15));
        setRequireAdminApproval(Boolean(r.commissionSettings.requireAdminApproval));
        setEligiblePlanMinAmount(String(r.commissionSettings.eligiblePlanMinAmount ?? 199));
      }
    } catch (err) {
      showToast(extractApiError(err, 'Failed to load referral & configuration analytics.'), 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSaveRules = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await adminApi.put('/referrals/rules', {
        level1: Number(level1),
        level2: Number(level2),
        level3: Number(level3),
        disclosure,
        signupBonusEnabled,
        signupBonusAmount: Number(signupBonusAmount),
        signupBonusWithdrawable,
        signupBonusRestrictionNote,
        minDepositAmount: Number(minDepositAmount),
        requiredReferrals: Number(requiredReferrals),
        enforceForWithdrawal,
        requireFirstPlanCompletion,
        commissionMode,
        flatCommissionAmount: Number(flatCommissionAmount),
        requireAdminApproval,
        eligiblePlanMinAmount: Number(eligiblePlanMinAmount),
      });
      showToast(res.data.message, 'success');
      await loadData();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to update rules.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCommissionAction = async (commissionId, action) => {
    setActionId(commissionId);
    try {
      const url =
        action === 'approve'
          ? `/commissions/${commissionId}/approve`
          : `/commissions/${commissionId}/reject`;
      const res = await adminApi.patch(
        url,
        action === 'reject' ? { reason: 'Declined by administrator during compliance check' } : {}
      );
      showToast(res.data.message, 'success');
      await loadData();
    } catch (err) {
      showToast(extractApiError(err, `Commission ${action} failed.`), 'error');
    } finally {
      setActionId(null);
    }
  };

  const downloadCsv = async (type) => {
    try {
      const res = await adminApi.get('/reports/export', {
        params: { type },
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `propvault_${type}_report.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to download CSV report.'), 'error');
    }
  };

  const commissionsList = (data?.commissions || []).filter(
    (c) => commissionStatusFilter === 'all' || c.status === commissionStatusFilter
  );

  return (
    <AdminLayout
      title="Referrals, Signup Bonus & Commission Controls"
      subtitle="Configure ₹50 bonus, ₹250 min deposit, 5-referral withdrawal gate, approve commissions & inspect reports"
    >
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">Referred / Qualified</p>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">
            {data?.stats?.totalReferrals ?? 0} / {data?.stats?.qualifiedReferrals ?? 0}
          </p>
          <p className="text-[11px] font-semibold text-emerald-700 mt-0.5">
            {data?.stats?.conversionRate ?? 0}% purchase conversion
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">Pending Commission Approval</p>
            <ShieldCheck className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-extrabold text-amber-600 mt-1">
            {formatINR(data?.stats?.pendingCommissionsAmount || 0)}
          </p>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
            {data?.stats?.pendingCommissionsCount ?? 0} commissions awaiting review
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">Approved Commissions Paid</p>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">
            {formatINR(data?.stats?.totalCommissionPaid || 0)}
          </p>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
            {data?.stats?.approvedCommissionsCount ?? 0} cleared records
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">Signup Bonus Ledger Issued</p>
            <Gift className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">
            {formatINR(data?.stats?.totalBonusIssued || 0)}
          </p>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
            {data?.stats?.bonusEntriesCount ?? 0} ledger entries · {data?.stats?.verifiedDepositsCount ?? 0} verified deposits
          </p>
        </div>
      </div>

      {/* Unified System Configuration Form */}
      <form
        onSubmit={handleSaveRules}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900">
            <Share2 className="w-4 h-4 text-emerald-600" />
            <span>Platform Rules: Signup Bonus, Min Deposit, Referral Target & Commissions</span>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving Configuration...' : 'Save All Configurations'}</span>
          </button>
        </div>

        {/* Row 1: Signup Bonus + Min Deposit + Referral Target */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-slate-50 rounded-xl p-4 border border-slate-200/80">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Signup Bonus (₹)</label>
            <input
              type="number"
              min={0}
              max={10000}
              value={signupBonusAmount}
              onChange={(e) => setSignupBonusAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 font-bold"
            />
            <label className="mt-2 flex items-center gap-2 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={signupBonusEnabled}
                onChange={(e) => setSignupBonusEnabled(e.target.checked)}
              />
              Enable on Registration
            </label>
            <label className="mt-1 flex items-center gap-2 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={signupBonusWithdrawable}
                onChange={(e) => setSignupBonusWithdrawable(e.target.checked)}
              />
              Authorize Bonus Withdrawal
            </label>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Minimum Deposit (₹)</label>
            <input
              type="number"
              min={1}
              max={100000}
              value={minDepositAmount}
              onChange={(e) => setMinDepositAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 font-bold"
            />
            <p className="mt-1.5 text-[11px] text-slate-500">
              Enforced server-side on deposit payment requests.
            </p>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Referral Target (Count)</label>
            <input
              type="number"
              min={0}
              max={100}
              value={requiredReferrals}
              onChange={(e) => setRequiredReferrals(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 font-bold"
            />
            <label className="mt-2 flex items-center gap-2 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={enforceForWithdrawal}
                onChange={(e) => setEnforceForWithdrawal(e.target.checked)}
              />
              Enforce for Withdrawals
            </label>
            <label className="mt-1 flex items-center gap-2 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={requireFirstPlanCompletion}
                onChange={(e) => setRequireFirstPlanCompletion(e.target.checked)}
              />
              Activate After 1st Plan Ends
            </label>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Per-Referral Bonus (₹)</label>
            <input
              type="number"
              min={0}
              max={10000}
              value={flatCommissionAmount}
              onChange={(e) => setFlatCommissionAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 font-bold"
            />
            <label className="block font-bold text-slate-600 mt-2 mb-1 text-[11px]">Commission Mode</label>
            <select
              value={commissionMode}
              onChange={(e) => setCommissionMode(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-bold text-[11px]"
            >
              <option value="flat_deposit">Flat ₹ per Deposit (Unlimited)</option>
              <option value="percentage">Percentage on Plan Purchase</option>
            </select>
            <label className="mt-2 flex items-center gap-2 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={requireAdminApproval}
                onChange={(e) => setRequireAdminApproval(e.target.checked)}
              />
              Require Admin Commission Approval
            </label>
          </div>
        </div>

        {/* Row 2: Legacy / Percentage Rates & Eligible Min Plan */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Eligible Plan Min (₹)</label>
            <input
              type="number"
              min={0}
              value={eligiblePlanMinAmount}
              onChange={(e) => setEligiblePlanMinAmount(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Level 1 Rate (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              step="0.5"
              required
              value={level1}
              onChange={(e) => setLevel1(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Level 2 Rate (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              step="0.5"
              required
              value={level2}
              onChange={(e) => setLevel2(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Level 3 Rate (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              step="0.5"
              required
              value={level3}
              onChange={(e) => setLevel3(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Signup Bonus Restriction Note</label>
            <input
              type="text"
              value={signupBonusRestrictionNote}
              onChange={(e) => setSignupBonusRestrictionNote(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Referral Rule Disclosure Text</label>
            <input
              type="text"
              value={disclosure}
              onChange={(e) => setDisclosure(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium"
            />
          </div>
        </div>
      </form>

      {/* Tabs + CSV Exports */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white rounded-xl p-1 border border-slate-200 gap-1 text-xs">
          {[
            { id: 'commissions', label: `Commission Approval (${data?.commissions?.length || 0})` },
            { id: 'reports', label: `Referral Reports (${data?.reports?.length || 0})` },
            { id: 'referrals', label: `All Referred Users (${data?.referrals?.length || 0})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-lg font-extrabold transition-colors ${
                activeTab === tab.id ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => downloadCsv('commissions')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 font-bold text-slate-700"
          >
            <Download className="w-3.5 h-3.5" /> Commissions CSV
          </button>
          <button
            type="button"
            onClick={() => downloadCsv('referrals')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 font-bold text-slate-700"
          >
            <Download className="w-3.5 h-3.5" /> Referrals CSV
          </button>
        </div>
      </div>

      {/* Tab 1: Commission Approval Table */}
      {activeTab === 'commissions' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <span className="font-extrabold text-sm text-slate-900">Commission Approval Queue</span>
            <div className="flex gap-1.5 text-xs">
              {['all', 'pending', 'approved', 'rejected'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCommissionStatusFilter(st)}
                  className={`px-3 py-1 rounded-full font-bold capitalize ${
                    commissionStatusFilter === st
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
                <tr>
                  <th className="px-4 py-3">Beneficiary</th>
                  <th className="px-4 py-3">Referral & Plan</th>
                  <th className="px-4 py-3">Purchase</th>
                  <th className="px-4 py-3">Commission</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Approval Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {commissionsList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                      No matching commission records found.
                    </td>
                  </tr>
                ) : (
                  commissionsList.map((c) => (
                    <tr key={c._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {c.beneficiaryUserId?.fullName || 'Partner'}
                        <span className="block text-[11px] text-slate-400">
                          {c.beneficiaryUserId?.mobileNumber} ({c.beneficiaryUserId?.referralCode})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <span className="font-bold text-slate-900">{c.referralName}</span>
                        <span className="block text-[11px] text-slate-400">
                          {c.planName} ·{' '}
                          {c.ratePercent > 0 ? `L${c.level} (${c.ratePercent}%)` : `Flat ${formatINR(c.commissionAmount)}`}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold">{formatINR(c.purchaseAmount)}</td>
                      <td className="px-4 py-3 font-extrabold text-emerald-700">
                        +{formatINR(c.commissionAmount)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="px-4 py-3 text-slate-500">{formatDateTime(c.createdAt)}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {c.status === 'pending' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={actionId === c._id}
                              onClick={() => handleCommissionAction(c._id, 'approve')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={actionId === c._id}
                              onClick={() => handleCommissionAction(c._id, 'reject')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-semibold">
                            {c.reviewedAt ? formatDateTime(c.reviewedAt) : 'Finalized'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Referrer Reports */}
      {activeTab === 'reports' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 font-extrabold text-sm text-slate-900">
            Referrer Performance & Withdrawal Target Reports
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
                <tr>
                  <th className="px-4 py-3">Partner</th>
                  <th className="px-4 py-3">Registrations</th>
                  <th className="px-4 py-3">Qualified Progress</th>
                  <th className="px-4 py-3">Conversion</th>
                  <th className="px-4 py-3">Purchase Volume</th>
                  <th className="px-4 py-3">Cleared / Pending Commission</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!(data?.reports || []).length ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      No referral partner activity recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.reports.map((rep) => (
                    <tr key={rep.referrerId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {rep.fullName}
                        <span className="block text-[11px] text-slate-400">
                          {rep.mobileNumber} · Code: {rep.referralCode}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold">{rep.totalReferred}</td>
                      <td className="px-4 py-3 font-extrabold text-emerald-700">
                        {rep.qualifiedCount} / {rep.requiredReferrals}
                      </td>
                      <td className="px-4 py-3 font-semibold">{rep.conversionRate}%</td>
                      <td className="px-4 py-3 font-bold">{formatINR(rep.totalPurchaseVolume)}</td>
                      <td className="px-4 py-3">
                        <span className="font-extrabold text-emerald-700">
                          {formatINR(rep.clearedCommissionBalance)}
                        </span>
                        <span className="text-slate-400"> / </span>
                        <span className="font-bold text-amber-600">
                          {formatINR(rep.pendingCommissionBalance)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: All Referred Users */}
      {activeTab === 'referrals' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 font-extrabold text-sm text-slate-900">
            Referred Registrations & Purchase Qualification Log
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
                <tr>
                  <th className="px-4 py-3">Referrer</th>
                  <th className="px-4 py-3">Referred Partner</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Qualifying Plan</th>
                  <th className="px-4 py-3">Registered On</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!(data?.referrals || []).length ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      No referred registrations recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.referrals.map((r) => (
                    <tr key={r._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {r.referrerId?.fullName || 'Referrer'}
                        <span className="block text-[11px] text-slate-400">{r.referralCodeUsed}</span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{r.referredName}</p>
                        <p className="text-[11px] text-slate-400">{r.referredMobileMasked}</p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {r.qualifyingPlanName
                          ? `${r.qualifyingPlanName} (${formatINR(r.purchaseAmount)})`
                          : 'Awaiting verified deposit'}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{formatDateTime(r.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
