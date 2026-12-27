import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Search,
  Landmark,
  Banknote,
  Upload,
  ExternalLink,
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDate, formatDateTime, formatINR } from '../../utils/format';

export default function AdminWithdrawalsPage() {
  const { showToast } = useToast();
  const [withdrawals, setWithdrawals] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [actionModal, setActionModal] = useState(null); // { type: 'approve' | 'reject' | 'mark-paid', wd }
  const [remarks, setRemarks] = useState('');
  const [utrNumber, setUtrNumber] = useState('');
  const [transferDate, setTransferDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [processing, setProcessing] = useState(false);

  const loadWithdrawals = async () => {
    setLoading(true);
    try {
      const { data } = await adminApi.get('/withdrawals', {
        params: { status: statusFilter, search },
      });
      setWithdrawals(data.withdrawals || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to fetch withdrawals.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWithdrawals();
  }, [statusFilter]);

  const handleUploadProof = async (file) => {
    if (!file) return;
    setUploadingProof(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await adminApi.post('/withdrawals/upload-proof', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setPaymentProofUrl(data.url);
      showToast('Payment proof uploaded.', 'success');
    } catch (err) {
      showToast(extractApiError(err, 'Proof upload failed.'), 'error');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleConfirmDecision = async (e) => {
    e.preventDefault();
    if (!actionModal) return;
    setProcessing(true);
    try {
      if (actionModal.type === 'approve') {
        const { data } = await adminApi.patch(`/withdrawals/${actionModal.wd._id}/approve`, {
          remarks,
        });
        showToast(data.message, 'success');
      } else if (actionModal.type === 'mark-paid') {
        const { data } = await adminApi.patch(`/withdrawals/${actionModal.wd._id}/mark-paid`, {
          utrNumber,
          transferDate,
          paymentProofUrl,
          remarks,
        });
        showToast(data.message, 'success');
      } else {
        const { data } = await adminApi.patch(`/withdrawals/${actionModal.wd._id}/reject`, {
          remarks,
        });
        showToast(data.message, 'success');
      }

      setActionModal(null);
      setRemarks('');
      setUtrNumber('');
      setPaymentProofUrl('');
      await loadWithdrawals();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to process withdrawal.'), 'error');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <AdminLayout
      title="Manual Withdrawal Management"
      subtitle="Two-stage payout workflow: Approve request → Transfer manually outside site → Record UTR & mark Paid"
    >
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row gap-3 justify-between">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadWithdrawals();
          }}
          className="flex-1 flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Request ID (WD001), UTR, user name, or mobile..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            Search
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {[
            { key: 'all', label: 'All' },
            { key: 'pending', label: 'Pending' },
            { key: 'approved', label: 'Awaiting Payment' },
            { key: 'paid', label: 'Paid' },
            { key: 'rejected', label: 'Rejected' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                statusFilter === tab.key
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
              <tr>
                <th className="px-4 py-3">Request ID & User</th>
                <th className="px-4 py-3">Bank Account Details</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status & UTR</th>
                <th className="px-4 py-3">Requested</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    Loading withdrawal requests...
                  </td>
                </tr>
              ) : withdrawals.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    No withdrawal records found.
                  </td>
                </tr>
              ) : (
                withdrawals.map((wd) => {
                  const isPending = ['pending', 'processing'].includes(wd.status);
                  const isAwaitingPayment = wd.status === 'approved';
                  return (
                    <tr key={wd._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-mono font-extrabold text-slate-900">
                          {wd.requestId || wd.referenceCode}
                        </p>
                        <p className="font-semibold text-slate-700">{wd.userId?.fullName}</p>
                        <p className="text-[11px] text-slate-400">+91 {wd.userId?.mobileNumber}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-800 inline-flex items-center gap-1">
                          <Landmark className="w-3.5 h-3.5 text-emerald-600" />
                          {wd.bankSnapshot?.bankName}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {wd.bankSnapshot?.accountHolderName} · {wd.bankSnapshot?.accountNumberMasked}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          IFSC: {wd.bankSnapshot?.ifscCode}
                          {wd.bankSnapshot?.upiId ? ` · ${wd.bankSnapshot.upiId}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-extrabold text-slate-900">{formatINR(wd.amount)}</p>
                        <p className="text-[11px] text-emerald-700 font-semibold">
                          Payable: {formatINR(wd.netAmount)}
                        </p>
                      </td>
                      <td className="px-4 py-3 space-y-1">
                        <StatusBadge status={wd.status} label={wd.statusLabel} />
                        {wd.utrNumber && (
                          <p className="text-[11px] font-mono text-emerald-800 font-bold">
                            UTR: {wd.utrNumber}
                            {wd.transferDate ? ` (${formatDate(wd.transferDate)})` : ''}
                          </p>
                        )}
                        {wd.paymentProofUrl && (
                          <a
                            href={wd.paymentProofUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-sky-700 font-bold underline"
                          >
                            View Proof <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{formatDateTime(wd.createdAt)}</td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        {isPending && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setRemarks('Approved');
                                setActionModal({ type: 'approve', wd });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRemarks('');
                                setActionModal({ type: 'reject', wd });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                          </>
                        )}

                        {isAwaitingPayment && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setUtrNumber('');
                                setPaymentProofUrl('');
                                setTransferDate(new Date().toISOString().slice(0, 10));
                                setRemarks('');
                                setActionModal({ type: 'mark-paid', wd });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                            >
                              <Banknote className="w-3.5 h-3.5" /> Record Transfer
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRemarks('');
                                setActionModal({ type: 'reject', wd });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                          </>
                        )}

                        {!isPending && !isAwaitingPayment && (
                          <span className="text-[11px] text-slate-400">{wd.remarks}</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {actionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleConfirmDecision}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4 text-xs"
          >
            <h3 className="text-base font-extrabold text-slate-900">
              {actionModal.type === 'approve'
                ? 'Approve Withdrawal (Awaiting Manual Payment)'
                : actionModal.type === 'mark-paid'
                ? 'Record Manual Bank Transfer'
                : 'Reject Withdrawal & Refund Wallet'}
            </h3>

            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-1">
              <p>
                Request: <strong>{actionModal.wd.requestId || actionModal.wd.referenceCode}</strong> ·
                Payable: <strong>{formatINR(actionModal.wd.netAmount)}</strong>
              </p>
              <p className="text-slate-500">
                {actionModal.wd.bankSnapshot?.bankName} ·{' '}
                {actionModal.wd.bankSnapshot?.accountNumberMasked} ·{' '}
                {actionModal.wd.bankSnapshot?.ifscCode}
              </p>
            </div>

            {actionModal.type === 'mark-paid' && (
              <>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    UTR / Bank Transaction Reference
                  </label>
                  <input
                    type="text"
                    required
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value)}
                    placeholder="Enter bank UTR / IMPS / NEFT reference"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-600 mb-1">Transfer Date</label>
                  <input
                    type="date"
                    required
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    Payment Proof (Optional Screenshot / Receipt PDF)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={paymentProofUrl}
                      onChange={(e) => setPaymentProofUrl(e.target.value)}
                      placeholder="Proof URL or upload file"
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-medium"
                    />
                    <label className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 font-bold cursor-pointer inline-flex items-center gap-1">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingProof ? '...' : 'Upload'}</span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        onChange={(e) => handleUploadProof(e.target.files?.[0])}
                      />
                    </label>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block font-bold text-slate-600 mb-1">Admin Remarks</label>
              <textarea
                rows={2}
                required={actionModal.type === 'reject'}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder={
                  actionModal.type === 'reject'
                    ? 'Reason for rejection (funds will be refunded to user wallet)'
                    : 'Optional note'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium outline-none"
              />
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={processing || uploadingProof}
                className={`flex-1 py-2.5 rounded-xl text-white font-bold shadow-sm ${
                  actionModal.type === 'approve'
                    ? 'bg-sky-600 hover:bg-sky-700'
                    : actionModal.type === 'mark-paid'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {processing
                  ? 'Processing...'
                  : actionModal.type === 'approve'
                  ? 'Approve (Awaiting Payment)'
                  : actionModal.type === 'mark-paid'
                  ? 'Mark Paid – Completed'
                  : 'Reject & Refund'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AdminLayout>
  );
}
