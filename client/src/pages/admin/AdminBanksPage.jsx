import { useEffect, useState } from 'react';
import { Search, Landmark, Lock, Eye, X } from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDate, formatINR } from '../../utils/format';

export default function AdminBanksPage() {
  const { showToast } = useToast();
  const [accounts, setAccounts] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [historyData, setHistoryData] = useState(null);

  const loadBanks = async () => {
    setLoading(true);
    try {
      const { data } = await adminApi.get('/banks', { params: { search } });
      setAccounts(data.bankAccounts || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to fetch user bank accounts.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBanks();
  }, []);

  const openUserHistory = async (userId, userInfo) => {
    try {
      const { data } = await adminApi.get(`/banks/user/${userId}`);
      setHistoryData({ userInfo, ...data });
    } catch (err) {
      showToast(extractApiError(err, 'Unable to load bank history.'), 'error');
    }
  };

  return (
    <AdminLayout
      title="Bank Management"
      subtitle="Inspect user-locked bank accounts, masked account details, and withdrawal history"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadBanks();
        }}
        className="bg-white rounded-2xl border border-slate-200 p-4 flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user name, mobile, bank name, IFSC, or BNK ID..."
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

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
              <tr>
                <th className="px-4 py-3">Account ID</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Bank & Holder</th>
                <th className="px-4 py-3">Masked Account & IFSC</th>
                <th className="px-4 py-3">Added Date</th>
                <th className="px-4 py-3">Lock Status</th>
                <th className="px-4 py-3 text-right">History</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Loading saved bank accounts...
                  </td>
                </tr>
              ) : accounts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No saved user bank accounts found.
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => (
                  <tr key={acc._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-bold text-emerald-800">{acc.accountCode}</td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">{acc.userId?.fullName || 'Investor'}</p>
                      <p className="text-[11px] text-slate-500">+91 {acc.userId?.mobileNumber}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-800 inline-flex items-center gap-1">
                        <Landmark className="w-3.5 h-3.5 text-emerald-600" />
                        {acc.bankName}
                      </p>
                      <p className="text-[11px] text-slate-500">{acc.accountHolderName}</p>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      <p className="font-bold text-slate-800">{acc.accountNumberMasked}</p>
                      <p className="text-[11px] text-slate-500">
                        IFSC: {acc.ifscCode} {acc.upiId ? `· ${acc.upiId}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(acc.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold">
                        <Lock className="w-3 h-3" /> Locked
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openUserHistory(acc.userId?._id, acc.userId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 font-bold text-slate-700"
                      >
                        <Eye className="w-3.5 h-3.5" /> View History
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bank Account History Modal */}
      {historyData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Bank & Payout History — {historyData.userInfo?.fullName}
                </h3>
                <p className="text-xs text-slate-500">+91 {historyData.userInfo?.mobileNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryData(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div>
                <h4 className="font-extrabold text-slate-800 mb-2">
                  Saved Bank Accounts ({historyData.bankAccounts.length})
                </h4>
                <div className="space-y-2">
                  {historyData.bankAccounts.map((b) => (
                    <div key={b._id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between">
                      <div>
                        <p className="font-bold text-slate-900">
                          {b.bankName} ({b.accountCode})
                        </p>
                        <p className="text-slate-600">
                          {b.accountHolderName} · {b.accountNumberMasked} · {b.ifscCode}
                        </p>
                      </div>
                      <span className="text-slate-400">{formatDate(b.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-extrabold text-slate-800 mb-2">
                  Withdrawal Requests ({historyData.withdrawals.length})
                </h4>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {historyData.withdrawals.length === 0 ? (
                    <p className="p-4 text-slate-400">No withdrawals yet.</p>
                  ) : (
                    historyData.withdrawals.map((w) => (
                      <div key={w._id} className="p-3 flex items-center justify-between">
                        <div>
                          <p className="font-mono font-bold text-slate-900">
                            {w.requestId} · {formatINR(w.amount)}
                          </p>
                          <p className="text-slate-500">
                            {w.bankSnapshot?.bankName} ({w.bankSnapshot?.accountNumberMasked})
                            {w.utrNumber ? ` · UTR ${w.utrNumber}` : ''}
                          </p>
                        </div>
                        <StatusBadge status={w.status} label={w.statusLabel} />
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
