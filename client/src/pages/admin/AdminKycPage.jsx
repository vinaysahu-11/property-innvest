import { useEffect, useState } from 'react';
import { ShieldCheck, CheckCircle2, XCircle, Search } from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDateTime } from '../../utils/format';

export default function AdminKycPage() {
  const { showToast } = useToast();
  const [applications, setApplications] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [reviewModal, setReviewModal] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadKyc = async () => {
    setLoading(true);
    try {
      const { data } = await adminApi.get('/kyc', {
        params: { status: statusFilter, search },
      });
      setApplications(data.applications || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to fetch KYC applications.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadKyc();
  }, [statusFilter]);

  const handleReview = async (e) => {
    e.preventDefault();
    if (!reviewModal) return;
    setSubmitting(true);
    try {
      const { data } = await adminApi.patch(`/kyc/${reviewModal.user._id}/review`, {
        decision: reviewModal.decision,
        rejectionReason,
      });
      showToast(data.message, 'success');
      setReviewModal(null);
      setRejectionReason('');
      await loadKyc();
    } catch (err) {
      showToast(extractApiError(err, 'KYC decision failed.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminLayout
      title="KYC Management"
      subtitle="Review masked investor identity documents and approve or decline compliance status"
    >
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3 justify-between">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadKyc();
          }}
          className="flex-1 flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search investor name or mobile..."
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

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700"
        >
          <option value="all">All Submitted</option>
          <option value="pending">Pending Review</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
              <tr>
                <th className="px-4 py-3">Investor</th>
                <th className="px-4 py-3">Document Type</th>
                <th className="px-4 py-3">Protected ID</th>
                <th className="px-4 py-3">Submitted At</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    Loading KYC submissions...
                  </td>
                </tr>
              ) : applications.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    No KYC applications matching this filter.
                  </td>
                </tr>
              ) : (
                applications.map((u) => (
                  <tr key={u._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">{u.fullName}</p>
                      <p className="text-[11px] text-slate-500">+91 {u.mobileNumber}</p>
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-800">{u.kyc?.documentType || '—'}</td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-700">
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                        {u.kyc?.documentNumberMasked || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDateTime(u.kyc?.submittedAt)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.kyc?.status || 'unverified'} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setRejectionReason('');
                          setReviewModal({ user: u, decision: 'approve' });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectionReason('');
                          setReviewModal({ user: u, decision: 'reject' });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {reviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleReview}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4 text-xs"
          >
            <h3 className="text-base font-extrabold text-slate-900">
              {reviewModal.decision === 'approve' ? 'Approve KYC Document' : 'Reject KYC Document'}
            </h3>
            <p className="text-slate-600">
              Investor: <strong>{reviewModal.user.fullName}</strong> ({reviewModal.user.kyc?.documentType}:{' '}
              {reviewModal.user.kyc?.documentNumberMasked})
            </p>

            {reviewModal.decision === 'reject' && (
              <div>
                <label className="block font-bold text-slate-600 mb-1">Rejection Reason</label>
                <textarea
                  rows={3}
                  required
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Provide clear reason for re-submission..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium outline-none"
                />
              </div>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={`flex-1 py-2.5 rounded-xl text-white font-bold shadow-sm ${
                  reviewModal.decision === 'approve'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {submitting ? 'Saving...' : reviewModal.decision === 'approve' ? 'Approve KYC' : 'Reject KYC'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AdminLayout>
  );
}
