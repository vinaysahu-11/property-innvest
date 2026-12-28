import { useEffect, useState } from 'react';
import { Search, Eye, ShieldBan, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDate, formatDateTime, formatINR } from '../../utils/format';

export default function AdminUsersPage() {
  const { showToast } = useToast();
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [kycFilter, setKycFilter] = useState('all');
  const [accountTypeFilter, setAccountTypeFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [detailData, setDetailData] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [targetOverrideInput, setTargetOverrideInput] = useState('');
  const [savingEligibility, setSavingEligibility] = useState(false);
  const [savingSpecialId, setSavingSpecialId] = useState(null);
  const [deleteTargetUser, setDeleteTargetUser] = useState(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingUser, setDeletingUser] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const { data } = await adminApi.get('/users', {
        params: {
          search,
          status: statusFilter,
          kycStatus: kycFilter,
          accountType: accountTypeFilter,
        },
      });
      setUsers(data.users || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to fetch users.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [statusFilter, kycFilter, accountTypeFilter]);

  const openUserDetail = async (userId) => {
    setLoadingDetail(true);
    try {
      const { data } = await adminApi.get(`/users/${userId}`);
      setDetailData(data);
      setTargetOverrideInput(
        data.user?.referralTargetOverride !== null && data.user?.referralTargetOverride !== undefined
          ? String(data.user.referralTargetOverride)
          : ''
      );
    } catch (err) {
      showToast(extractApiError(err, 'Unable to fetch user profile.'), 'error');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleToggleStatus = async (user) => {
    const nextStatus = user.status === 'suspended' ? 'active' : 'suspended';
    try {
      const { data } = await adminApi.patch(`/users/${user._id}/status`, { status: nextStatus });
      showToast(data.message, 'success');
      await loadUsers();
      if (detailData?.user?._id === user._id) {
        await openUserDetail(user._id);
      }
    } catch (err) {
      showToast(extractApiError(err, 'Failed to update status.'), 'error');
    }
  };

  const handleToggleSpecialAccount = async (user) => {
    setSavingSpecialId(user._id);
    try {
      const { data } = await adminApi.patch(`/users/${user._id}/special-account`, {
        isSpecialAccount: !user.isSpecialAccount,
      });
      showToast(data.message, 'success');
      await loadUsers();
      if (detailData?.user?._id === user._id) {
        await openUserDetail(user._id);
      }
    } catch (err) {
      showToast(extractApiError(err, 'Failed to update Special Account access.'), 'error');
    } finally {
      setSavingSpecialId(null);
    }
  };

  const handleSaveEligibilityOverride = async (userId) => {
    setSavingEligibility(true);
    try {
      const { data } = await adminApi.patch(`/users/${userId}/eligibility`, {
        referralTargetOverride: targetOverrideInput.trim() === '' ? null : Number(targetOverrideInput),
      });
      showToast(data.message, 'success');
      await openUserDetail(userId);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to update withdrawal eligibility target.'), 'error');
    } finally {
      setSavingEligibility(false);
    }
  };

  const handleConfirmDeleteUser = async (e) => {
    e.preventDefault();
    if (!deleteTargetUser) return;
    setDeletingUser(true);
    try {
      const { data } = await adminApi.delete(`/users/${deleteTargetUser._id}`, {
        data: { password: deletePassword },
      });
      showToast(data.message, 'success');
      if (detailData?.user?._id === deleteTargetUser._id) {
        setDetailData(null);
      }
      setDeleteTargetUser(null);
      setDeletePassword('');
      await loadUsers();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to delete user.'), 'error');
    } finally {
      setDeletingUser(false);
    }
  };

  return (
    <AdminLayout
      title="User Management"
      subtitle="Search, inspect portfolios, review KYC, and activate or suspend investor accounts"
    >
      {/* Search & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadUsers();
          }}
          className="flex-1 flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, mobile, or referral code..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium outline-none focus:border-emerald-600"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            Search
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          <select
            value={accountTypeFilter}
            onChange={(e) => setAccountTypeFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 outline-none"
          >
            <option value="all">All Accounts</option>
            <option value="special">Special Accounts</option>
            <option value="normal">Normal Accounts</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 outline-none"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>

          <select
            value={kycFilter}
            onChange={(e) => setKycFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 outline-none"
          >
            <option value="all">All KYC</option>
            <option value="verified">Verified</option>
            <option value="pending">Pending</option>
            <option value="unverified">Unverified</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
              <tr>
                <th className="px-4 py-3">Investor</th>
                <th className="px-4 py-3">Wallet</th>
                <th className="px-4 py-3">Deposited / Invested</th>
                <th className="px-4 py-3">Referral Code</th>
                <th className="px-4 py-3">KYC</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No matching users found.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-bold text-slate-900">{u.fullName}</p>
                        {u.isSpecialAccount && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-extrabold uppercase">
                            <Sparkles className="w-2.5 h-2.5" /> Special
                          </span>
                        )}
                        {u.unrestrictedDeposit && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold uppercase">
                            ₹1+ Unlimited
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">+91 {u.mobileNumber}</p>
                    </td>
                    <td className="px-4 py-3 font-extrabold text-emerald-700">
                      {formatINR(u.walletBalance, 2)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-semibold">
                      {formatINR(u.totalDeposited)} / {formatINR(u.totalInvested)}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-700">{u.referralCode}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.kyc?.status || 'unverified'} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.status || 'active'} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openUserDetail(u._id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 font-bold text-slate-700"
                      >
                        <Eye className="w-3.5 h-3.5" /> Inspect
                      </button>
                      <button
                        type="button"
                        disabled={savingSpecialId === u._id}
                        onClick={() => handleToggleSpecialAccount(u)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold disabled:opacity-50 ${
                          u.isSpecialAccount
                            ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {u.isSpecialAccount ? 'Special ✓' : 'Make Special'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(u)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold ${
                          u.status === 'suspended'
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        {u.status === 'suspended' ? (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5" /> Activate
                          </>
                        ) : (
                          <>
                            <ShieldBan className="w-3.5 h-3.5" /> Suspend
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTargetUser(u);
                          setDeletePassword('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 font-bold"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Detail Modal */}
      {(detailData || loadingDetail) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-extrabold text-slate-900">
                    {loadingDetail ? 'Loading Profile...' : detailData.user.fullName}
                  </h3>
                  {!loadingDetail && detailData?.user?.isSpecialAccount && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-extrabold uppercase">
                      <Sparkles className="w-3 h-3" /> Special Account
                    </span>
                  )}
                  {!loadingDetail && detailData?.user?.unrestrictedDeposit && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold uppercase">
                      ₹1+ Unlimited Deposit
                    </span>
                  )}
                </div>
                {!loadingDetail && (
                  <p className="text-xs text-slate-500">
                    +91 {detailData.user.mobileNumber} · Joined {formatDate(detailData.user.createdAt)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailData(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!loadingDetail && detailData && (
              <div className="p-6 overflow-y-auto space-y-5 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                    <p className="text-slate-400 font-semibold">Wallet Balance</p>
                    <p className="text-base font-extrabold text-emerald-700 mt-0.5">
                      {formatINR(detailData.user.walletBalance, 2)}
                    </p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                    <p className="text-slate-400 font-semibold">Total Deposited</p>
                    <p className="text-base font-extrabold text-slate-900 mt-0.5">
                      {formatINR(detailData.user.totalDeposited)}
                    </p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                    <p className="text-slate-400 font-semibold">Total Invested</p>
                    <p className="text-base font-extrabold text-slate-900 mt-0.5">
                      {formatINR(detailData.user.totalInvested)}
                    </p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                    <p className="text-slate-400 font-semibold">Total Earnings</p>
                    <p className="text-base font-extrabold text-emerald-700 mt-0.5">
                      {formatINR(detailData.user.totalEarnings)}
                    </p>
                  </div>
                </div>

                {/* Special Account Admin Privilege Card */}
                <div
                  className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    detailData.user.isSpecialAccount
                      ? 'bg-amber-50/90 border-amber-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div>
                    <p className="font-extrabold text-slate-900 inline-flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-600" />
                      <span>
                        Account Mode:{' '}
                        {detailData.user.isSpecialAccount ? 'Special Account (Exempt)' : 'Normal Account'}
                      </span>
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                      Special Accounts do not need any deposit, plan purchase, or 5-referral wait. They earn
                      ₹15 per verified referral deposit and can withdraw once withdrawable balance reaches ₹200.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingSpecialId === detailData.user._id}
                    onClick={() => handleToggleSpecialAccount(detailData.user)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold shrink-0 disabled:opacity-50 ${
                      detailData.user.isSpecialAccount
                        ? 'bg-slate-900 hover:bg-slate-800 text-white'
                        : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    }`}
                  >
                    {savingSpecialId === detailData.user._id
                      ? 'Updating...'
                      : detailData.user.isSpecialAccount
                        ? 'Revert to Normal'
                        : 'Enable Special Account'}
                  </button>
                </div>

                {/* KYC & Referral Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="border border-slate-200 rounded-xl p-4 space-y-1.5">
                    <p className="font-extrabold text-slate-800">KYC & Bank Snapshot</p>
                    <p>KYC Status: <StatusBadge status={detailData.user.kyc?.status || 'unverified'} /></p>
                    <p className="text-slate-600">
                      Document: {detailData.user.kyc?.documentType || 'None'}{' '}
                      {detailData.user.kyc?.documentNumberMasked}
                    </p>
                    <p className="text-slate-600">
                      Bank: {detailData.user.bankDetails?.bankName || 'Not Saved'}{' '}
                      {detailData.user.bankDetails?.ifscCode ? `(${detailData.user.bankDetails.ifscCode})` : ''}
                    </p>
                  </div>

                  <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                    <p className="font-extrabold text-slate-800">Referral, Bonus & Withdrawal Eligibility</p>
                    <p className="text-slate-600">Invite Code: <strong>{detailData.user.referralCode}</strong></p>
                    <p className="text-slate-600">
                      Referred By:{' '}
                      {detailData.user.referredBy
                        ? `${detailData.user.referredBy.fullName} (${detailData.user.referredBy.mobileNumber})`
                        : 'Direct Sign-up'}
                    </p>
                    <p className="text-slate-600">
                      Signup Bonus: <strong>{formatINR(detailData.user.bonusBalance || 0)}</strong> · Cleared Comm:{' '}
                      <strong className="text-emerald-700">{formatINR(detailData.user.clearedCommissionBalance || 0)}</strong>
                    </p>
                    <p className="text-slate-600">
                      Target Progress:{' '}
                      <strong>
                        {detailData.eligibility?.successfulReferrals ?? 0} / {detailData.eligibility?.requiredReferrals ?? 5}
                      </strong>{' '}
                      ({detailData.eligibility?.eligible ? 'Withdrawal Eligible' : 'Locked'})
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        placeholder="Global default"
                        value={targetOverrideInput}
                        onChange={(e) => setTargetOverrideInput(e.target.value)}
                        className="w-28 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-bold"
                      />
                      <button
                        type="button"
                        disabled={savingEligibility}
                        onClick={() => handleSaveEligibilityOverride(detailData.user._id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold disabled:opacity-50"
                      >
                        {savingEligibility ? 'Saving...' : 'Set Custom Target'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Investments */}
                <div>
                  <h4 className="font-extrabold text-slate-800 mb-2">
                    Investments ({detailData.investments.length})
                  </h4>
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-44 overflow-y-auto">
                    {detailData.investments.length === 0 ? (
                      <p className="p-4 text-slate-400">No investments.</p>
                    ) : (
                      detailData.investments.map((inv) => (
                        <div key={inv._id} className="p-3 flex items-center justify-between">
                          <div>
                            <p className="font-bold text-slate-900">{inv.planSnapshot?.name}</p>
                            <p className="text-slate-400">
                              {formatDate(inv.startDate)} → {formatDate(inv.maturityDate)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-extrabold">{formatINR(inv.investedAmount)}</p>
                            <StatusBadge status={inv.status} />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Transactions */}
                <div>
                  <h4 className="font-extrabold text-slate-800 mb-2">
                    Recent Transactions ({detailData.transactions.length})
                  </h4>
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-44 overflow-y-auto">
                    {detailData.transactions.length === 0 ? (
                      <p className="p-4 text-slate-400">No transactions.</p>
                    ) : (
                      detailData.transactions.map((tx) => (
                        <div key={tx._id} className="p-3 flex items-center justify-between">
                          <div>
                            <p className="font-bold text-slate-900">{tx.title}</p>
                            <p className="text-slate-400">{formatDateTime(tx.createdAt)}</p>
                          </div>
                          <span className={`font-extrabold ${tx.direction === 'credit' ? 'text-emerald-700' : 'text-slate-900'}`}>
                            {tx.direction === 'credit' ? '+' : '-'}
                            {formatINR(tx.amount)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {deleteTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleConfirmDeleteUser}
            className="bg-white rounded-3xl border border-rose-200 shadow-2xl w-full max-w-md p-6 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-rose-950">Delete Investor Account</h3>
                <p className="text-slate-600 mt-1">
                  Permanently remove <span className="font-bold text-slate-900">{deleteTargetUser.fullName}</span>{' '}
                  (+91 {deleteTargetUser.mobileNumber}) and all linked investments, transactions, bank accounts,
                  withdrawals, referrals, and chats?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Administrator Password</label>
              <input
                type="password"
                required
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Enter Admin password to confirm"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={deletingUser || !deletePassword}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-extrabold inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deletingUser ? 'Deleting...' : 'Delete Permanently'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </AdminLayout>
  );
}
