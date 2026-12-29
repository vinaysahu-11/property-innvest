import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Filter,
  History,
  Landmark,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import adminApi from '../../api/adminAxios';
import StatusBadge from '../../components/common/StatusBadge';
import { extractApiError, formatDateTime, formatINR } from '../../utils/format';

const DATE_PRESETS = [
  { id: 'all', label: 'All Dates' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last7', label: 'Last 7 Days' },
  { id: 'last30', label: 'Last 30 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'custom', label: 'Custom Range' },
];

const REJECTION_QUICK_REASONS = [
  'UTR not credited in bank statement',
  'Duplicate or already-used UTR number',
  'Credited amount does not match submission',
  'Invalid or unclear payment screenshot',
  'Paid to inactive or wrong receiving account',
];

export default function AdminManualPaymentsPage({ defaultTab = 'manual' }) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState(defaultTab);
  const [payments, setPayments] = useState([]);
  const [summary, setSummary] = useState({
    all: 0,
    pending: 0,
    verified: 0,
    rejected: 0,
    pendingAmount: 0,
    verifiedAmount: 0,
  });
  const [banks, setBanks] = useState([]);
  const [legacyOrders, setLegacyOrders] = useState([]);
  const [legacyLoading, setLegacyLoading] = useState(false);

  // Filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [bankFilter, setBankFilter] = useState('all');
  const [datePreset, setDatePreset] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [searchText, setSearchText] = useState('');
  const [loading, setLoading] = useState(true);

  // Modals
  const [screenshotModal, setScreenshotModal] = useState(null);
  const [approveModal, setApproveModal] = useState(null);
  const [rejectModal, setRejectModal] = useState(null);
  const [pendingModal, setPendingModal] = useState(null);
  const [detailModal, setDetailModal] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Action states
  const [checklist, setChecklist] = useState({
    confirmedBankCredit: false,
    confirmedUtr: false,
    confirmedAmount: false,
    confirmedAccount: false,
  });
  const [approveNote, setApproveNote] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [pendingNote, setPendingNote] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  const loadManualPayments = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        status: statusFilter,
        bankId: bankFilter,
        datePreset,
      };
      if (datePreset === 'custom') {
        if (fromDate) params.from = fromDate;
        if (toDate) params.to = toDate;
      }
      if (searchText.trim()) params.search = searchText.trim();

      const res = await adminApi.get('/manual-payments', { params });
      setPayments(res.data?.payments || []);
      setSummary(
        res.data?.summary || {
          all: 0,
          pending: 0,
          verified: 0,
          rejected: 0,
          pendingAmount: 0,
          verifiedAmount: 0,
        }
      );
      setBanks(res.data?.banks || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to load manual payment submissions.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, bankFilter, datePreset, fromDate, toDate, searchText]);

  const loadLegacyOrders = useCallback(async () => {
    setLegacyLoading(true);
    try {
      const res = await adminApi.get('/recharges');
      setLegacyOrders(res.data?.recharges || res.data?.orders || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to load historical Razorpay archive.'), 'error');
    } finally {
      setLegacyLoading(false);
    }
  }, []);

  useEffect(() => {
    loadManualPayments();
  }, [loadManualPayments]);

  useEffect(() => {
    if (activeTab === 'legacy' && legacyOrders.length === 0) {
      loadLegacyOrders();
    }
  }, [activeTab, legacyOrders.length, loadLegacyOrders]);

  const copyText = async (val, label) => {
    try {
      await navigator.clipboard.writeText(String(val || ''));
      showToast(`${label} copied.`, 'success');
    } catch {
      showToast('Clipboard unavailable.', 'error');
    }
  };

  const openApproveModal = (payment) => {
    setChecklist({
      confirmedBankCredit: false,
      confirmedUtr: false,
      confirmedAmount: false,
      confirmedAccount: false,
    });
    setApproveNote('');
    setApproveModal(payment);
  };

  const openRejectModal = (payment) => {
    setRejectReason('');
    setRejectModal(payment);
  };

  const openPendingModal = (payment) => {
    setPendingNote(payment.adminNote || 'Kept pending for secondary bank statement verification.');
    setPendingModal(payment);
  };

  const openDetailModal = async (payment) => {
    setDetailModal(payment);
    setDetailLoading(true);
    try {
      const res = await adminApi.get(`/manual-payments/${payment._id}`);
      if (res.data?.payment) setDetailModal(res.data.payment);
    } catch (err) {
      showToast(extractApiError(err, 'Unable to load payment audit trail.'), 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const allChecklistConfirmed = useMemo(
    () =>
      checklist.confirmedBankCredit &&
      checklist.confirmedUtr &&
      checklist.confirmedAmount &&
      checklist.confirmedAccount,
    [checklist]
  );

  const handleConfirmApprove = async (e) => {
    e.preventDefault();
    if (!approveModal || !allChecklistConfirmed) return;
    setSubmittingAction(true);
    try {
      const res = await adminApi.post(`/manual-payments/${approveModal._id}/approve`, {
        ...checklist,
        note: approveNote.trim(),
      });
      showToast(res.data?.message || 'Payment verified & credited.', 'success');
      setApproveModal(null);
      loadManualPayments();
    } catch (err) {
      showToast(extractApiError(err, 'Verification approval failed.'), 'error');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!rejectModal) return;
    if (rejectReason.trim().length < 3) {
      showToast('Please specify a clear rejection reason.', 'error');
      return;
    }
    setSubmittingAction(true);
    try {
      const res = await adminApi.post(`/manual-payments/${rejectModal._id}/reject`, {
        reason: rejectReason.trim(),
      });
      showToast(res.data?.message || 'Payment rejected.', 'success');
      setRejectModal(null);
      loadManualPayments();
    } catch (err) {
      showToast(extractApiError(err, 'Unable to reject payment.'), 'error');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleSaveKeepPending = async (e) => {
    e.preventDefault();
    if (!pendingModal) return;
    setSubmittingAction(true);
    try {
      const res = await adminApi.post(`/manual-payments/${pendingModal._id}/keep-pending`, {
        note: pendingNote.trim(),
      });
      showToast(res.data?.message || 'Payment kept pending with note.', 'info');
      setPendingModal(null);
      loadManualPayments();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to update pending note.'), 'error');
    } finally {
      setSubmittingAction(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Manual Payment Verification Dashboard</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Independently verify UTR, credited amount, and receiving bank statement before crediting wallet balances or activating property plans.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('manual')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
                activeTab === 'manual' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              UPI Verifications
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('legacy')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'legacy' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Legacy Archive</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => (activeTab === 'manual' ? loadManualPayments() : loadLegacyOrders())}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || legacyLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {activeTab === 'manual' ? (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`text-left bg-white rounded-2xl border p-4 transition-all ${
                statusFilter === 'all' ? 'border-emerald-500 ring-2 ring-emerald-500/15' : 'border-slate-200'
              }`}
            >
              <p className="text-[11px] font-bold text-slate-500 uppercase">All Submissions</p>
              <p className="text-xl font-extrabold text-slate-900 mt-1">{summary.all}</p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('pending')}
              className={`text-left bg-amber-50/70 rounded-2xl border p-4 transition-all ${
                statusFilter === 'pending' ? 'border-amber-500 ring-2 ring-amber-500/15' : 'border-amber-200'
              }`}
            >
              <p className="text-[11px] font-bold text-amber-800 uppercase">Pending Review</p>
              <p className="text-xl font-extrabold text-amber-950 mt-1">
                {summary.pending}{' '}
                <span className="text-xs font-bold text-amber-700">({formatINR(summary.pendingAmount)})</span>
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('verified')}
              className={`text-left bg-emerald-50/70 rounded-2xl border p-4 transition-all ${
                statusFilter === 'verified' ? 'border-emerald-500 ring-2 ring-emerald-500/15' : 'border-emerald-200'
              }`}
            >
              <p className="text-[11px] font-bold text-emerald-800 uppercase">Verified & Credited</p>
              <p className="text-xl font-extrabold text-emerald-950 mt-1">
                {summary.verified}{' '}
                <span className="text-xs font-bold text-emerald-700">({formatINR(summary.verifiedAmount)})</span>
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('rejected')}
              className={`text-left bg-rose-50/70 rounded-2xl border p-4 transition-all ${
                statusFilter === 'rejected' ? 'border-rose-500 ring-2 ring-rose-500/15' : 'border-rose-200'
              }`}
            >
              <p className="text-[11px] font-bold text-rose-800 uppercase">Rejected</p>
              <p className="text-xl font-extrabold text-rose-950 mt-1">{summary.rejected}</p>
            </button>
          </div>

          {/* Security Policy Notice */}
          <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-start gap-3 text-xs text-amber-950">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Verification Security Rule:</strong> A screenshot or submitted UTR alone does not confirm payment.
              Always check your actual receiving bank statement for credit confirmation, exact amount, and unique UTR before approving.
            </p>
          </div>

          {/* Filter Toolbar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 mr-1">
                <Filter className="w-3.5 h-3.5 text-emerald-600" />
                <span>Filters:</span>
              </div>

              {['all', 'pending', 'verified', 'rejected'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-colors ${
                    statusFilter === st
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {st === 'all' ? 'All Transactions' : st}
                </button>
              ))}

              <select
                value={bankFilter}
                onChange={(e) => setBankFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800"
              >
                <option value="all">All Receiving Banks</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.displayName} {b.bankName ? `(${b.bankName})` : ''}
                  </option>
                ))}
              </select>

              <select
                value={datePreset}
                onChange={(e) => setDatePreset(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800"
              >
                {DATE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search Txn ID, Mobile, UTR, User ID..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {datePreset === 'custom' && (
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

          {/* Payments Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
                  <tr>
                    <th className="px-4 py-3">Transaction & Plan</th>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Receiving Bank & UPI</th>
                    <th className="px-4 py-3">UTR & Proof</th>
                    <th className="px-4 py-3">Submitted</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p._id} className="hover:bg-slate-50/70 align-top">
                      <td className="px-4 py-3">
                        <p className="font-mono font-extrabold text-slate-900">{p.transactionId}</p>
                        <p className="text-[11px] font-bold text-emerald-700 mt-0.5">
                          {p.planName ? `Plan: ${p.planName}` : 'Wallet Recharge'}
                        </p>
                      </td>

                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">
                          {typeof p.userId === 'object' ? p.userId?.fullName : `User #${p.userNumericId}`}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {typeof p.userId === 'object' ? p.userId?.mobileNumber : ''} · ID #{p.userNumericId}
                        </p>
                      </td>

                      <td className="px-4 py-3">
                        <p className="text-sm font-extrabold text-slate-900">{formatINR(p.amount, 2)}</p>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-extrabold text-[10px]">
                            {p.bankDisplayName}
                          </span>
                          <span className="font-bold text-slate-800">{p.bankName || '—'}</span>
                        </div>
                        <p className="font-mono text-[11px] text-slate-500 mt-0.5">{p.receivingUpiId}</p>
                      </td>

                      <td className="px-4 py-3 space-y-1.5">
                        <div className="inline-flex items-center gap-1.5 font-mono font-extrabold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                          <span>{p.utrNumber}</span>
                          <button
                            type="button"
                            onClick={() => copyText(p.utrNumber, 'UTR')}
                            className="text-slate-500 hover:text-emerald-700"
                            title="Copy UTR"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                        {p.screenshotUrl ? (
                          <div>
                            <button
                              type="button"
                              onClick={() => setScreenshotModal(p)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Screenshot</span>
                            </button>
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-400">No proof uploaded</p>
                        )}
                      </td>

                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        <p>{formatDateTime(p.createdAt)}</p>
                        {p.verifiedAt && (
                          <p className="text-emerald-700 font-semibold mt-0.5">
                            Checked: {formatDateTime(p.verifiedAt)}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 space-y-1">
                        <StatusBadge status={p.status} label={p.statusLabel} />
                        {p.rejectionReason && (
                          <p className="text-[11px] text-rose-600 max-w-[180px] leading-snug">
                            {p.rejectionReason}
                          </p>
                        )}
                        {p.status === 'pending' && p.adminNote && (
                          <p className="text-[11px] text-amber-700 max-w-[180px] leading-snug">
                            Note: {p.adminNote}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {p.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openApproveModal(p)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openRejectModal(p)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openPendingModal(p)}
                                className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold inline-flex items-center gap-1"
                              >
                                <Clock className="w-3.5 h-3.5" />
                                <span>Keep Pending</span>
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => openDetailModal(p)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold inline-flex items-center gap-1"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>Audit</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!loading && payments.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        No manual payment submissions match the current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Historical Read-only Legacy Razorpay Archive */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Historical Razorpay Archive (Read-Only)</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Razorpay checkout has been retired. Preserved historical records are shown below for auditing.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Credit</th>
                  <th className="px-4 py-3">Gateway Total</th>
                  <th className="px-4 py-3">Order / Payment ID</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {legacyOrders.map((o) => (
                  <tr key={o._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-800">{o.userId?.fullName || 'Investor'}</p>
                      <p className="text-[11px] text-slate-400">{o.userId?.mobileNumber}</p>
                    </td>
                    <td className="px-4 py-3 font-extrabold text-slate-900">{formatINR(o.amount)}</td>
                    <td className="px-4 py-3 text-slate-700 font-semibold">{formatINR(o.payableAmount, 2)}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                      <p>{o.razorpayOrderId || '—'}</p>
                      {o.razorpayPaymentId && <p className="text-emerald-700">{o.razorpayPaymentId}</p>}
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDateTime(o.createdAt)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={o.status} />
                    </td>
                  </tr>
                ))}
                {!legacyLoading && legacyOrders.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No historical Razorpay records present.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Screenshot Preview Modal */}
      {screenshotModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          onClick={() => setScreenshotModal(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Payment Proof — {screenshotModal.transactionId}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono">
                  UTR: {screenshotModal.utrNumber} · {formatINR(screenshotModal.amount, 2)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScreenshotModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex flex-col items-center justify-center max-h-[75vh] overflow-auto gap-3">
              <img
                src={screenshotModal.screenshotUrl}
                alt={`Screenshot for ${screenshotModal.transactionId}`}
                className="min-w-[180px] max-h-[62vh] w-auto object-contain bg-white rounded-xl shadow"
              />
              {screenshotModal.screenshotUrl && (
                <a
                  href={screenshotModal.screenshotUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-extrabold text-emerald-700 hover:underline"
                >
                  Open Full Image in New Tab
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Independent Verification & Approve Modal */}
      {approveModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => !submittingAction && setApproveModal(null)}
        >
          <form
            onSubmit={handleConfirmApprove}
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-emerald-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-300" />
                <div>
                  <h3 className="text-sm font-extrabold">Independent Verification & Approval</h3>
                  <p className="text-[11px] text-emerald-200">{approveModal.transactionId}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingAction}
                onClick={() => setApproveModal(null)}
                className="p-1 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[10px] text-slate-500 font-bold uppercase">Amount to Verify</p>
                  <p className="text-base font-extrabold text-emerald-700 mt-0.5">
                    {formatINR(approveModal.amount, 2)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 font-bold uppercase">UTR / Reference</p>
                  <p className="font-mono font-extrabold text-slate-900 mt-0.5">{approveModal.utrNumber}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 font-bold uppercase">Receiving Bank</p>
                  <p className="font-bold text-slate-800 mt-0.5">
                    {approveModal.bankDisplayName} — {approveModal.bankName}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 font-bold uppercase">Receiving UPI ID</p>
                  <p className="font-mono font-bold text-slate-800 mt-0.5">{approveModal.receivingUpiId}</p>
                </div>
                <div className="col-span-2 pt-1 border-t border-slate-200">
                  <p className="text-[10px] text-slate-500 font-bold uppercase">Action Upon Approval</p>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {approveModal.planName
                      ? `Credit wallet deposit record & immediately activate Property Plan "${approveModal.planName}"`
                      : `Credit ${formatINR(approveModal.amount, 2)} to User #${approveModal.userNumericId} deposit balance`}
                  </p>
                </div>
              </div>

              {approveModal.screenshotUrl && (
                <button
                  type="button"
                  onClick={() => setScreenshotModal(approveModal)}
                  className="w-full py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 font-bold text-slate-700 inline-flex items-center justify-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Inspect Submitted Screenshot</span>
                </button>
              )}

              <div className="space-y-2.5">
                <p className="font-extrabold text-slate-800">
                  Confirm all 4 independent bank statement checks:
                </p>

                {[
                  {
                    key: 'confirmedBankCredit',
                    label: 'Confirmed actual money credit inside our bank account statement (not screenshot alone).',
                  },
                  {
                    key: 'confirmedUtr',
                    label: `Confirmed UTR ${approveModal.utrNumber} matches the bank statement credit reference.`,
                  },
                  {
                    key: 'confirmedAmount',
                    label: `Confirmed exact credited amount equals ${formatINR(approveModal.amount, 2)}.`,
                  },
                  {
                    key: 'confirmedAccount',
                    label: `Confirmed funds landed in ${approveModal.bankName} (${approveModal.receivingUpiId}).`,
                  },
                ].map((item) => (
                  <label
                    key={item.key}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      checklist[item.key]
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checklist[item.key]}
                      onChange={(e) => setChecklist((c) => ({ ...c, [item.key]: e.target.checked }))}
                      className="mt-0.5 accent-emerald-600"
                    />
                    <span className="leading-snug font-semibold">{item.label}</span>
                  </label>
                ))}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Admin Verification Note (optional)</label>
                <input
                  type="text"
                  value={approveNote}
                  onChange={(e) => setApproveNote(e.target.value)}
                  placeholder="e.g. Verified in HDFC statement batch #4"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={() => setApproveModal(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!allChecklistConfirmed || submittingAction}
                  className="flex-[1.5] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-extrabold"
                >
                  {submittingAction ? 'Approving...' : 'Approve & Credit Now'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Reject Payment Modal */}
      {rejectModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => !submittingAction && setRejectModal(null)}
        >
          <form
            onSubmit={handleConfirmReject}
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-200" />
                <div>
                  <h3 className="text-sm font-extrabold">Reject Payment Submission</h3>
                  <p className="text-[11px] text-rose-100">{rejectModal.transactionId}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingAction}
                onClick={() => setRejectModal(null)}
                className="p-1 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <p className="text-slate-600">
                Rejecting <strong>{formatINR(rejectModal.amount, 2)}</strong> (UTR{' '}
                <span className="font-mono font-bold text-slate-900">{rejectModal.utrNumber}</span>) will mark it{' '}
                <strong>Payment Rejected</strong> and zero wallet balance will be credited.
              </p>

              <div className="flex flex-wrap gap-1.5">
                {REJECTION_QUICK_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRejectReason(r)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-800 text-[11px] font-semibold text-slate-700 text-left"
                  >
                    {r}
                  </button>
                ))}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Rejection Reason *</label>
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Explain why the bank credit verification failed..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={() => setRejectModal(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingAction || rejectReason.trim().length < 3}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-extrabold"
                >
                  {submittingAction ? 'Rejecting...' : 'Reject Payment'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Keep Pending Modal */}
      {pendingModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => !submittingAction && setPendingModal(null)}
        >
          <form
            onSubmit={handleSaveKeepPending}
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  Keep Pending — {pendingModal.transactionId}
                </h3>
              </div>
              <button
                type="button"
                disabled={submittingAction}
                onClick={() => setPendingModal(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Record an audit log note while keeping this payment pending secondary bank statement confirmation.
              </p>
              <textarea
                rows={3}
                value={pendingNote}
                onChange={(e) => setPendingNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={() => setPendingModal(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-700"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={submittingAction}
                  className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold"
                >
                  {submittingAction ? 'Saving...' : 'Save Pending Note'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Payment Details & Immutable Audit Trail Modal */}
      {detailModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => setDetailModal(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full max-h-[85vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  Payment Audit Record — {detailModal.transactionId}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailModal(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 border border-slate-200">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Amount</p>
                  <p className="font-extrabold text-slate-900">{formatINR(detailModal.amount, 2)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Status</p>
                  <div className="mt-0.5">
                    <StatusBadge status={detailModal.status} label={detailModal.statusLabel} />
                  </div>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Receiving Bank</p>
                  <p className="font-bold text-slate-800">
                    {detailModal.bankDisplayName} · {detailModal.bankName}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Receiving UPI</p>
                  <p className="font-mono font-bold text-slate-800">{detailModal.receivingUpiId}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">UTR Number</p>
                  <p className="font-mono font-extrabold text-slate-900">{detailModal.utrNumber}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Linked Deposit / Plan</p>
                  <p className="font-bold text-slate-800">
                    {detailModal.depositId ? `Deposit #${detailModal.depositId}` : 'None'}{' '}
                    {detailModal.investmentId ? `· Inv #${detailModal.investmentId}` : ''}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="font-extrabold text-slate-800 mb-2 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Immutable Audit Logs</span>
                </h4>
                {detailLoading ? (
                  <p className="text-slate-400 py-4 text-center">Loading audit trail...</p>
                ) : (detailModal.auditLogs || []).length === 0 ? (
                  <p className="text-slate-400 py-4 text-center">No audit entries recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(detailModal.auditLogs || []).map((log) => (
                      <div key={log.id} className="p-3 rounded-xl border border-slate-200 bg-white">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-extrabold text-emerald-700 uppercase">
                            {log.action}
                          </span>
                          <span className="text-[10px] text-slate-400">{formatDateTime(log.createdAt)}</span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1">
                          Transition: <strong>{log.previousStatus || 'new'}</strong> →{' '}
                          <strong>{log.newStatus}</strong> ({log.actorRole})
                        </p>
                        {log.note && <p className="text-[11px] text-slate-700 mt-1">{log.note}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
