import { useEffect, useState } from 'react';
import { Search, ShieldCheck, RefreshCw } from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDateTime, formatINR } from '../../utils/format';

export default function AdminRechargesPage() {
  const { showToast } = useToast();
  const [recharges, setRecharges] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [verifyingId, setVerifyingId] = useState(null);

  const loadRecharges = async () => {
    setLoading(true);
    try {
      const { data } = await adminApi.get('/recharges', {
        params: { status: statusFilter, search },
      });
      setRecharges(data.recharges || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to load recharge orders.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecharges();
  }, [statusFilter]);

  const handleServerVerify = async (orderId) => {
    setVerifyingId(orderId);
    try {
      const { data } = await adminApi.post(`/recharges/${orderId}/verify-razorpay`);
      showToast(data.message, 'success');
      await loadRecharges();
    } catch (err) {
      showToast(extractApiError(err, 'No captured Razorpay payment found yet.'), 'info');
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <AdminLayout
      title="Recharge Management"
      subtitle="Audit Razorpay orders and reconcile pending payments server-side"
      actions={
        <button
          type="button"
          onClick={loadRecharges}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      }
    >
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3 justify-between">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadRecharges();
          }}
          className="flex-1 flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user, Razorpay order ID, or payment ID..."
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
          <option value="all">All Statuses</option>
          <option value="paid">Paid</option>
          <option value="created">Pending / Created</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
              <tr>
                <th className="px-4 py-3">User Name</th>
                <th className="px-4 py-3">Transaction / Order ID</th>
                <th className="px-4 py-3">Wallet Credit & Total Paid</th>
                <th className="px-4 py-3">Razorpay Payment ID</th>
                <th className="px-4 py-3">Payment Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Loading recharges...
                  </td>
                </tr>
              ) : recharges.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No recharge records found.
                  </td>
                </tr>
              ) : (
                recharges.map((ord) => (
                  <tr key={ord._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">{ord.userId?.fullName || 'Investor'}</p>
                      <p className="text-[11px] text-slate-500">+91 {ord.userId?.mobileNumber}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <p className="font-bold text-slate-800">{ord.receipt}</p>
                      <p className="text-slate-400">{ord.razorpayOrderId}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-extrabold text-emerald-700">{formatINR(ord.amount)}</p>
                      {ord.payableAmount > 0 && (
                        <p className="text-[11px] text-slate-500">
                          Paid: {formatINR(ord.payableAmount, 2)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                      {ord.razorpayPaymentId || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatDateTime(ord.verifiedAt || ord.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={ord.status} />
                      {ord.failureReason && (
                        <p className="text-[11px] text-rose-600 font-semibold mt-1 max-w-[220px]">
                          {ord.failureReason}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {ord.status !== 'paid' ? (
                        <button
                          type="button"
                          disabled={verifyingId === ord._id}
                          onClick={() => handleServerVerify(ord._id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold disabled:opacity-50"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{verifyingId === ord._id ? 'Checking...' : 'Verify Razorpay'}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-semibold">Reconciled</span>
                      )}
                    </td>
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
