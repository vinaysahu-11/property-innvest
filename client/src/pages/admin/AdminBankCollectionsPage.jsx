import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CalendarRange,
  CheckCircle2,
  Clock,
  Download,
  IndianRupee,
  Landmark,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import adminApi from '../../api/adminAxios';
import { extractApiError, formatINR } from '../../utils/format';

const PRESETS = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last7', label: 'Last 7 Days' },
  { id: 'last30', label: 'Last 30 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'custom', label: 'Custom Date Range' },
];

const STATUS_BAR_COLORS = {
  Verified: '#059669',
  Pending: '#d97706',
  Rejected: '#e11d48',
};

export default function AdminBankCollectionsPage() {
  const { showToast } = useToast();
  const [bankId, setBankId] = useState('all');
  const [preset, setPreset] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const buildQueryParams = useCallback(() => {
    const params = { bankId, preset };
    if (preset === 'custom') {
      if (fromDate) params.from = fromDate;
      if (toDate) params.to = toDate;
    }
    return params;
  }, [bankId, preset, fromDate, toDate]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.get('/bank-collections', { params: buildQueryParams() });
      setData(res.data);
    } catch (err) {
      showToast(extractApiError(err, 'Unable to load bank collection analytics.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await adminApi.get('/bank-collections/export', {
        params: buildQueryParams(),
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `propvault_bank_collections_${preset}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Bank collection CSV downloaded.', 'success');
    } catch (err) {
      showToast(extractApiError(err, 'Failed to export bank collections CSV.'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const bankCards = useMemo(() => data?.bankCards || [], [data]);
  const tableRows = useMemo(() => data?.tableRows || [], [data]);
  const overall = useMemo(() => data?.overall || {}, [data]);
  const charts = useMemo(() => data?.charts || {}, [data]);

  const combinedRowTotals = useMemo(
    () =>
      tableRows.reduce(
        (acc, r) => ({
          submissions: acc.submissions + Number(r.totalSubmissions || 0),
          verified: acc.verified + Number(r.verifiedCount || 0),
          pending: acc.pending + Number(r.pendingCount || 0),
          rejected: acc.rejected + Number(r.rejectedCount || 0),
          received: acc.received + Number(r.totalReceived || 0),
        }),
        { submissions: 0, verified: 0, pending: 0, rejected: 0, received: 0 }
      ),
    [tableRows]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Bank Collection Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Database-aggregated collection totals across Bank 1, Bank 2, and Bank 3. Only independently verified payments are counted as collected.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAnalytics}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting ? 'Exporting...' : 'Export CSV Report'}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-700 mr-1">
            <CalendarRange className="w-4 h-4 text-emerald-600" />
            <span>Bank & Date Filter:</span>
          </div>

          <select
            value={bankId}
            onChange={(e) => setBankId(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800"
          >
            <option value="all">All Three Banks</option>
            {bankCards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.displayName} {b.bankName ? `— ${b.bankName}` : ''} {b.isActive ? '(Active)' : ''}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  preset === p.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
            <label className="flex items-center gap-2 font-bold text-slate-700">
              <span>From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 font-semibold"
              />
            </label>
            <label className="flex items-center gap-2 font-bold text-slate-700">
              <span>To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 font-semibold"
              />
            </label>
          </div>
        )}
      </div>

      {/* Three Separate Bank Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {(bankCards.length ? bankCards : [1, 2, 3].map((slot) => ({ slotNumber: slot, displayName: `Bank ${slot}` }))).map(
          (bank) => (
            <div
              key={bank.id || bank.slotNumber}
              className={`bg-white rounded-2xl border p-5 shadow-sm transition-all ${
                bank.isActive
                  ? 'border-emerald-500 ring-2 ring-emerald-500/15'
                  : bank.matchesFilter === false
                  ? 'border-slate-200 opacity-55'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white text-[10px] font-extrabold">
                      {bank.displayName || `Bank ${bank.slotNumber}`}
                    </span>
                    {bank.isActive && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold uppercase">
                        Active
                      </span>
                    )}
                  </div>
                  <h2 className="text-base font-extrabold text-slate-900 mt-2">
                    {bank.bankName || 'Unconfigured Bank Slot'}
                  </h2>
                  <p className="text-[11px] font-mono text-slate-500 truncate">
                    {bank.upiId || 'No UPI ID configured'}
                  </p>
                </div>
                <Landmark className="w-5 h-5 text-emerald-600 shrink-0" />
              </div>

              <div className="mt-4 p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                  Total Amount Received (Verified)
                </p>
                <p className="text-2xl font-extrabold text-emerald-950 mt-0.5">
                  {formatINR(bank.totalReceived || 0, 2)}
                </p>
              </div>

              <div className="mt-3.5 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                  <p className="text-[10px] text-slate-500 font-bold">Total Submissions</p>
                  <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                    {bank.totalSubmissions || 0}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                  <p className="text-[10px] text-slate-500 font-bold">Verified Payments</p>
                  <p className="text-sm font-extrabold text-emerald-700 mt-0.5">
                    {bank.verifiedCount || 0}
                  </p>
                </div>
                <div className="rounded-xl bg-amber-50/70 p-2.5 border border-amber-100">
                  <p className="text-[10px] text-amber-800 font-bold">Pending Amount</p>
                  <p className="text-sm font-extrabold text-amber-950 mt-0.5">
                    {formatINR(bank.pendingAmount || 0)}
                  </p>
                </div>
                <div className="rounded-xl bg-rose-50/70 p-2.5 border border-rose-100">
                  <p className="text-[10px] text-rose-800 font-bold">Rejected Amount</p>
                  <p className="text-sm font-extrabold text-rose-950 mt-0.5">
                    {formatINR(bank.rejectedAmount || 0)}
                  </p>
                </div>
              </div>
            </div>
          )
        )}
      </div>

      {/* Overall Collection Summary & Time Periods */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-xl bg-emerald-950 text-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-200 uppercase">Total Collection Across Banks</span>
              <IndianRupee className="w-4 h-4 text-emerald-300" />
            </div>
            <p className="text-2xl font-extrabold mt-1.5">{formatINR(overall.totalCollection || 0, 2)}</p>
          </div>

          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-800 uppercase">Verified Transactions</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-extrabold text-emerald-950 mt-1.5">{overall.totalVerifiedCount || 0}</p>
          </div>

          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-800 uppercase">Total Pending Amount</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-extrabold text-amber-950 mt-1.5">
              {formatINR(overall.totalPendingAmount || 0, 2)}
            </p>
            <p className="text-[11px] text-amber-700 font-semibold mt-0.5">
              {overall.totalPendingCount || 0} pending requests
            </p>
          </div>

          <div className="rounded-xl bg-rose-50 border border-rose-200 p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-rose-800 uppercase">Rejected Transactions</span>
              <XCircle className="w-4 h-4 text-rose-600" />
            </div>
            <p className="text-2xl font-extrabold text-rose-950 mt-1.5">{overall.totalRejectedCount || 0}</p>
            <p className="text-[11px] text-rose-700 font-semibold mt-0.5">
              Excluded: {formatINR(overall.totalRejectedAmount || 0)}
            </p>
          </div>
        </div>

        {/* IST Period Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {[
            { label: 'Total Collection Today', value: overall.todayCollection || 0 },
            { label: 'Total Collection This Week', value: overall.thisWeekCollection || 0 },
            { label: 'Total Collection This Month', value: overall.thisMonthCollection || 0 },
            { label: 'Total Collection This Year', value: overall.thisYearCollection || 0 },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <p className="text-[11px] font-bold text-slate-500">{item.label}</p>
              <p className="text-lg font-extrabold text-slate-900 mt-1">{formatINR(item.value, 2)}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Bank-wise Transaction Analytics Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Bank-wise Transaction Analytics</h2>
            <p className="text-[11px] text-slate-500">
              Historical collections remain permanently attributed to the bank account active when the user paid.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
              <tr>
                <th className="px-5 py-3">Bank</th>
                <th className="px-5 py-3 text-right">Transactions</th>
                <th className="px-5 py-3 text-right">Verified</th>
                <th className="px-5 py-3 text-right">Pending</th>
                <th className="px-5 py-3 text-right">Rejected</th>
                <th className="px-5 py-3 text-right">Total Received</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tableRows.map((row) => (
                <tr key={row.id || row.slotNumber} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <p className="font-extrabold text-slate-900">
                      {row.displayName} {row.bankName ? `— ${row.bankName}` : ''}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">{row.upiId || '—'}</p>
                  </td>
                  <td className="px-5 py-3.5 text-right font-bold text-slate-800">{row.totalSubmissions || 0}</td>
                  <td className="px-5 py-3.5 text-right font-extrabold text-emerald-700">{row.verifiedCount || 0}</td>
                  <td className="px-5 py-3.5 text-right font-bold text-amber-700">{row.pendingCount || 0}</td>
                  <td className="px-5 py-3.5 text-right font-bold text-rose-700">{row.rejectedCount || 0}</td>
                  <td className="px-5 py-3.5 text-right font-extrabold text-slate-900">
                    {formatINR(row.totalReceived || 0, 2)}
                  </td>
                </tr>
              ))}
              {tableRows.length > 0 && (
                <tr className="bg-emerald-50/70 font-extrabold text-slate-900">
                  <td className="px-5 py-3.5">Combined Selected Total</td>
                  <td className="px-5 py-3.5 text-right">{combinedRowTotals.submissions}</td>
                  <td className="px-5 py-3.5 text-right text-emerald-700">{combinedRowTotals.verified}</td>
                  <td className="px-5 py-3.5 text-right text-amber-700">{combinedRowTotals.pending}</td>
                  <td className="px-5 py-3.5 text-right text-rose-700">{combinedRowTotals.rejected}</td>
                  <td className="px-5 py-3.5 text-right text-emerald-800">
                    {formatINR(combinedRowTotals.received, 2)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4 Collection Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Bank-wise Collection Comparison */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h3 className="text-sm font-extrabold text-slate-900">1. Bank-wise Collection Comparison</h3>
          <p className="text-[11px] text-slate-500 mb-4">Verified Received vs Pending vs Rejected per Bank (₹)</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.bankComparison || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="displayName" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatINR(val, 2)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="verified" name="Verified Received" fill="#059669" radius={[6, 6, 0, 0]} />
                <Bar dataKey="pending" name="Pending" fill="#d97706" radius={[6, 6, 0, 0]} />
                <Bar dataKey="rejected" name="Rejected" fill="#e11d48" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Daily Payment Collection */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h3 className="text-sm font-extrabold text-slate-900">2. Daily Payment Collection</h3>
          <p className="text-[11px] text-slate-500 mb-4">Verified daily INR inflow across selected date range</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.dailyCollection || []}>
                <defs>
                  <linearGradient id="dailyUpiGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatINR(val, 2)} />
                <Area
                  type="monotone"
                  dataKey="amount"
                  name="Verified Collection"
                  stroke="#059669"
                  strokeWidth={2.5}
                  fill="url(#dailyUpiGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Monthly Collection Trend */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h3 className="text-sm font-extrabold text-slate-900">3. Monthly Collection Trend</h3>
          <p className="text-[11px] text-slate-500 mb-4">6-month verified UPI collection performance</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.monthlyTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatINR(val, 2)} />
                <Line
                  type="monotone"
                  dataKey="amount"
                  name="Monthly Collection"
                  stroke="#0f766e"
                  strokeWidth={3}
                  dot={{ r: 4, fill: '#059669' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Verified vs Pending vs Rejected Breakdown */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h3 className="text-sm font-extrabold text-slate-900">4. Verified vs Pending vs Rejected Payments</h3>
          <p className="text-[11px] text-slate-500 mb-4">Total INR value & submission distribution by verification status</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.statusBreakdown || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(val, name) =>
                    name === 'Amount (₹)' ? formatINR(val, 2) : val
                  }
                />
                <Bar dataKey="amount" name="Amount (₹)" radius={[8, 8, 0, 0]}>
                  {(charts.statusBreakdown || []).map((entry) => (
                    <Cell
                      key={entry.status}
                      fill={STATUS_BAR_COLORS[entry.status] || '#059669'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
