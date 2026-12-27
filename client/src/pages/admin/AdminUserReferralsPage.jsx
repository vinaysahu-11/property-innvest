import { useEffect, useState } from 'react';
import {
  Search,
  UserPlus,
  Users,
  CheckCircle2,
  IndianRupee,
  Eye,
  Sparkles,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDateTime, formatINR } from '../../utils/format';

export default function AdminUserReferralsPage() {
  const { showToast } = useToast();
  const [users, setUsers] = useState([]);
  const [summary, setSummary] = useState({
    totalUsers: 0,
    activeReferrers: 0,
    totalReferrals: 0,
    qualifiedReferrals: 0,
    pendingReferrals: 0,
    totalCommissionEarned: 0,
  });
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 25, pages: 1 });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [referralFilter, setReferralFilter] = useState('all');
  const [accountTypeFilter, setAccountTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('total_desc');
  const [page, setPage] = useState(1);

  const [selectedUser, setSelectedUser] = useState(null);
  const [detailData, setDetailData] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadReferralCounts = async (targetPage = page, targetSearch = appliedSearch) => {
    setLoading(true);
    try {
      const { data } = await adminApi.get('/referrals/users', {
        params: {
          search: targetSearch,
          filter: referralFilter,
          accountType: accountTypeFilter,
          sort: sortBy,
          page: targetPage,
          limit: 25,
        },
      });
      setUsers(data.users || []);
      setSummary(
        data.summary || {
          totalUsers: 0,
          activeReferrers: 0,
          totalReferrals: 0,
          qualifiedReferrals: 0,
          pendingReferrals: 0,
          totalCommissionEarned: 0,
        }
      );
      setPagination(data.pagination || { total: 0, page: targetPage, limit: 25, pages: 1 });
    } catch (err) {
      showToast(extractApiError(err, 'Failed to load user referral counts.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReferralCounts(page, appliedSearch);
  }, [referralFilter, accountTypeFilter, sortBy, page, appliedSearch]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(search.trim());
  };

  const openReferralBreakdown = async (userRow) => {
    setSelectedUser(userRow);
    setDetailData(null);
    setLoadingDetail(true);
    try {
      const { data } = await adminApi.get(`/users/${userRow._id}`);
      setDetailData(data);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to load referred users list.'), 'error');
      setSelectedUser(null);
    } finally {
      setLoadingDetail(false);
    }
  };

  const downloadCsv = async () => {
    try {
      const res = await adminApi.get('/reports/export', {
        params: { type: 'referrals' },
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'propvault_referrals_report.csv';
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to download CSV report.'), 'error');
    }
  };

  return (
    <AdminLayout
      title="User Referral Leaderboard & Counts"
      subtitle="See exact referral counts, deposited qualifications, and referred friend lists for every user"
      actions={
        <button
          type="button"
          onClick={downloadCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      }
    >
      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">Active Referrers</p>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">
            {summary.activeReferrers}{' '}
            <span className="text-sm font-bold text-slate-400">/ {summary.totalUsers}</span>
          </p>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
            Users with at least 1 referral
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">Total Referrals Made</p>
            <UserPlus className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{summary.totalReferrals}</p>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
            {summary.pendingReferrals} registered · awaiting deposit
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">Verified / Qualified</p>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">{summary.qualifiedReferrals}</p>
          <p className="text-[11px] font-semibold text-emerald-700 mt-0.5">
            {summary.totalReferrals > 0
              ? `${Math.round((summary.qualifiedReferrals / summary.totalReferrals) * 100)}% deposit conversion`
              : '0% deposit conversion'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">Referral Commission Earned</p>
            <IndianRupee className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">
            {formatINR(summary.totalCommissionEarned)}
          </p>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
            Credited across matching accounts
          </p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <form onSubmit={handleSearchSubmit} className="flex-1 min-w-[220px] flex items-center gap-2">
          <div className="relative flex-1 flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user name, mobile number, or invite code..."
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            Search
          </button>
          {appliedSearch && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPage(1);
                setAppliedSearch('');
              }}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold"
            >
              Clear
            </button>
          )}
        </form>

        <select
          aria-label="Filter by referral activity"
          value={referralFilter}
          onChange={(e) => {
            setPage(1);
            setReferralFilter(e.target.value);
          }}
          className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold"
        >
          <option value="all">All Users</option>
          <option value="with_referrals">Has Referrals (&gt; 0)</option>
          <option value="qualified">Has Qualified Referrals</option>
          <option value="zero">0 Referrals</option>
        </select>

        <select
          aria-label="Filter by account type"
          value={accountTypeFilter}
          onChange={(e) => {
            setPage(1);
            setAccountTypeFilter(e.target.value);
          }}
          className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold"
        >
          <option value="all">All Accounts</option>
          <option value="special">Special Accounts</option>
          <option value="normal">Normal Accounts</option>
        </select>

        <select
          aria-label="Sort users by referral metrics"
          value={sortBy}
          onChange={(e) => {
            setPage(1);
            setSortBy(e.target.value);
          }}
          className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold"
        >
          <option value="total_desc">Most Referrals First</option>
          <option value="qualified_desc">Most Qualified First</option>
          <option value="earned_desc">Highest Commission First</option>
          <option value="newest">Newest Users</option>
        </select>
      </div>

      {/* User Referral Counts Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">User & Invite Code</th>
                <th className="px-4 py-3">Total Referrals</th>
                <th className="px-4 py-3">Deposited / Pending</th>
                <th className="px-4 py-3">Referral Earnings</th>
                <th className="px-4 py-3">Own Deposit / Plans</th>
                <th className="px-4 py-3">Last Referral</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400 font-semibold">
                    Loading user referral records...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No users match your referral filters.
                  </td>
                </tr>
              ) : (
                users.map((u, idx) => {
                  const rank = (pagination.page - 1) * pagination.limit + idx + 1;
                  return (
                    <tr key={u._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-extrabold text-slate-400">{rank}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900">{u.fullName}</span>
                          {u.isSpecialAccount && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase">
                              <Sparkles className="w-2.5 h-2.5" />
                              Special
                            </span>
                          )}
                          {u.status === 'suspended' && (
                            <StatusBadge status="suspended" />
                          )}
                        </div>
                        <span className="block text-[11px] text-slate-500 mt-0.5">
                          +91 {u.mobileNumber} · Code:{' '}
                          <strong className="text-slate-700">{u.referralCode}</strong>
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full font-extrabold ${
                            u.totalReferrals > 0
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {u.totalReferrals} {u.totalReferrals === 1 ? 'Referral' : 'Referrals'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-extrabold text-emerald-700">
                          {u.qualifiedReferrals} Qualified
                        </span>
                        <span className="text-slate-300"> · </span>
                        <span className="font-semibold text-amber-600">
                          {u.pendingReferrals} Pending
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-extrabold text-emerald-700">
                          {formatINR(u.referralEarnings || 0)}
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          Cleared: {formatINR(u.clearedCommissionBalance || 0)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <span className="font-semibold">{formatINR(u.totalDeposited || 0)}</span>
                        <span className="block text-[11px] text-slate-400">
                          Invested: {formatINR(u.totalInvested || 0)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-[11px]">
                        {u.lastReferralAt ? formatDateTime(u.lastReferralAt) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openReferralBreakdown(u)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 font-bold"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View List</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {pagination.pages > 1 && (
          <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <p className="text-slate-500 font-semibold">
              Showing page <strong>{pagination.page}</strong> of <strong>{pagination.pages}</strong> ({pagination.total} users)
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.pages}
                onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 disabled:opacity-40"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Per-User Referred Friends Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-extrabold text-slate-900">
                    Referrals by {selectedUser.fullName}
                  </h3>
                  {selectedUser.isSpecialAccount && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase">
                      <Sparkles className="w-3 h-3" />
                      Special Account
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  +91 {selectedUser.mobileNumber} · Invite Code:{' '}
                  <strong>{selectedUser.referralCode}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedUser(null);
                  setDetailData(null);
                }}
                className="p-2 rounded-full bg-slate-100 hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingDetail || !detailData ? (
              <div className="py-10 text-center text-xs text-slate-500 font-semibold">
                Loading referred users & commission records...
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-slate-50 rounded-xl p-3">
                    <p className="text-slate-400">Total Referred</p>
                    <p className="font-extrabold text-slate-900 text-base">
                      {detailData.referralsMade?.length || 0}
                    </p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3">
                    <p className="text-slate-400">Qualified (Deposited)</p>
                    <p className="font-extrabold text-emerald-700 text-base">
                      {(detailData.referralsMade || []).filter((r) => r.status === 'qualified').length}
                    </p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3">
                    <p className="text-slate-400">Total Earned</p>
                    <p className="font-extrabold text-emerald-700 text-base">
                      {formatINR(detailData.user?.totalReferralCommission || 0)}
                    </p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3">
                    <p className="text-slate-400">Wallet Balance</p>
                    <p className="font-extrabold text-slate-900 text-base">
                      {formatINR(detailData.user?.walletBalance || 0)}
                    </p>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-extrabold text-slate-800">
                    Referred Friends List ({detailData.referralsMade?.length || 0})
                  </div>
                  {!(detailData.referralsMade || []).length ? (
                    <p className="p-6 text-center text-slate-400">
                      This user has not referred anyone yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto max-h-72 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50/80 text-slate-500 uppercase font-bold sticky top-0">
                          <tr>
                            <th className="px-4 py-2.5">Referred User</th>
                            <th className="px-4 py-2.5">Mobile</th>
                            <th className="px-4 py-2.5">Deposited</th>
                            <th className="px-4 py-2.5">Invested</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5">Joined</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detailData.referralsMade.map((refRow) => (
                            <tr key={refRow._id} className="hover:bg-slate-50">
                              <td className="px-4 py-2.5 font-bold text-slate-900">
                                {refRow.referredUserId?.fullName || refRow.referredName || 'Investor'}
                              </td>
                              <td className="px-4 py-2.5 text-slate-600 font-semibold">
                                {refRow.referredUserId?.mobileNumber || refRow.referredMobileMasked || '—'}
                              </td>
                              <td className="px-4 py-2.5 font-bold text-slate-900">
                                {formatINR(refRow.referredUserId?.totalDeposited || 0)}
                              </td>
                              <td className="px-4 py-2.5 text-slate-700">
                                {formatINR(refRow.referredUserId?.totalInvested || refRow.purchaseAmount || 0)}
                              </td>
                              <td className="px-4 py-2.5">
                                <StatusBadge status={refRow.status} />
                              </td>
                              <td className="px-4 py-2.5 text-slate-500">
                                {formatDateTime(refRow.createdAt)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
