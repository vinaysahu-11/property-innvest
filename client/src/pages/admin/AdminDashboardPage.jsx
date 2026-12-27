import { useEffect, useState } from 'react';
import {
  Users,
  UserCheck,
  Layers,
  Activity,
  CheckCircle2,
  ArrowDownCircle,
  ArrowUpCircle,
  Clock,
  TrendingUp,
  Wallet,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDateTime, formatINR } from '../../utils/format';

export default function AdminDashboardPage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const res = await adminApi.get('/dashboard');
      setData(res.data);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to load dashboard analytics.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const kpis = data?.kpis || {};
  const charts = data?.charts || {};

  const kpiCards = [
    { label: 'Total Registered Users', value: kpis.totalUsers ?? 0, icon: Users, accent: 'bg-emerald-50 text-emerald-700' },
    { label: 'Active Users', value: kpis.activeUsers ?? 0, icon: UserCheck, accent: 'bg-teal-50 text-teal-700' },
    { label: 'Total Investments', value: `${kpis.totalInvestmentsCount ?? 0} (${formatINR(kpis.totalInvestmentsAmount)})`, icon: Layers, accent: 'bg-sky-50 text-sky-700' },
    { label: 'Active Investments', value: `${kpis.activeInvestmentsCount ?? 0} (${formatINR(kpis.activeInvestmentsAmount)})`, icon: Activity, accent: 'bg-emerald-50 text-emerald-700' },
    { label: 'Completed Investments', value: `${kpis.completedInvestmentsCount ?? 0} (${formatINR(kpis.completedInvestmentsAmount)})`, icon: CheckCircle2, accent: 'bg-indigo-50 text-indigo-700' },
    { label: 'Total Recharge', value: formatINR(kpis.totalRechargeAmount), icon: ArrowDownCircle, accent: 'bg-emerald-50 text-emerald-700' },
    { label: 'Total Withdrawals', value: formatINR(kpis.totalWithdrawalsAmount), icon: ArrowUpCircle, accent: 'bg-slate-100 text-slate-700' },
    { label: 'Pending Withdrawals', value: `${kpis.pendingWithdrawalsCount ?? 0} (${formatINR(kpis.pendingWithdrawalsAmount)})`, icon: Clock, accent: 'bg-amber-50 text-amber-700' },
    { label: 'Earnings Distributed', value: formatINR(kpis.totalEarningsDistributed), icon: TrendingUp, accent: 'bg-teal-50 text-teal-700' },
    { label: 'Net Platform Inflow', value: formatINR(kpis.totalPlatformRevenue), icon: Wallet, accent: 'bg-emerald-600 text-white' },
  ];

  return (
    <AdminLayout
      title="Executive Dashboard"
      subtitle="Real-time metrics and cashflow analytics sourced directly from MongoDB"
      actions={
        <button
          type="button"
          onClick={fetchStats}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      }
    >
      {/* 10 KPI Stat Cards */}
      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-sm flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500">{card.label}</span>
                  <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${card.accent}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                </div>
                <p className="mt-3 text-lg sm:text-xl font-extrabold text-slate-900 truncate">
                  {card.value}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* 4 Recharts Analytics Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-slate-900 mb-1">Daily Transactions (14 Days)</h2>
          <p className="text-xs text-slate-500 mb-4">Credits vs Debits across user wallets</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.dailyTransactions || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="credits" name="Credits (₹)" stroke="#059669" fill="#d1fae5" strokeWidth={2} />
                <Area type="monotone" dataKey="debits" name="Debits (₹)" stroke="#0f766e" fill="#ccfbf1" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-slate-900 mb-1">Weekly Investments</h2>
          <p className="text-xs text-slate-500 mb-4">Property plan capital committed per week</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.weeklyInvestments || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="amount" name="Investment Volume (₹)" fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-slate-900 mb-1">Monthly Revenue & Cashflow</h2>
          <p className="text-xs text-slate-500 mb-4">Verified Razorpay recharges vs approved withdrawals</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.monthlyRevenue || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="recharges" name="Recharges (₹)" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={40} />
                <Bar dataKey="withdrawals" name="Withdrawals (₹)" fill="#64748b" radius={[6, 6, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-slate-900 mb-1">User Registration Growth</h2>
          <p className="text-xs text-slate-500 mb-4">New investor accounts over the last 14 days</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.userGrowth || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="newUsers" name="New Users" stroke="#059669" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Platform Transactions */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-extrabold text-slate-900">Recent Platform Ledger Activity</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Activity</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.recentTransactions || []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No platform transactions recorded yet.
                  </td>
                </tr>
              ) : (
                data.recentTransactions.map((tx) => (
                  <tr key={tx._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-800">
                      {tx.userId?.fullName || 'Investor'}
                      <span className="block text-[11px] text-slate-400">{tx.userId?.mobileNumber}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-bold text-slate-800">{tx.title}</span>
                      <span className="block text-[11px] text-slate-400">{tx.description}</span>
                    </td>
                    <td className={`px-4 py-3 font-extrabold ${tx.direction === 'credit' ? 'text-emerald-700' : 'text-slate-900'}`}>
                      {tx.direction === 'credit' ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={tx.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDateTime(tx.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
