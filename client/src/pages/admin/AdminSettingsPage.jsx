import { useEffect, useState } from 'react';
import { Download, Lock, UserCheck, History, Trash2, AlertTriangle } from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import adminApi from '../../api/adminAxios';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDateTime } from '../../utils/format';

export default function AdminSettingsPage() {
  const { admin, refreshAdmin } = useAdminAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(admin?.fullName || '');
  const [username, setUsername] = useState(admin?.username || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [logs, setLogs] = useState([]);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resettingData, setResettingData] = useState(false);

  const loadLogs = async () => {
    try {
      const { data } = await adminApi.get('/settings/audit-logs');
      setLogs(data.logs || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to fetch audit logs.'), 'error');
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const { data } = await adminApi.put('/settings/profile', { fullName, username });
      showToast(data.message, 'success');
      await Promise.all([refreshAdmin(), loadLogs()]);
    } catch (err) {
      showToast(extractApiError(err, 'Profile update failed.'), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSavingPwd(true);
    try {
      const { data } = await adminApi.put('/settings/change-password', {
        currentPassword,
        newPassword,
      });
      showToast(data.message, 'success');
      setCurrentPassword('');
      setNewPassword('');
      await loadLogs();
    } catch (err) {
      showToast(extractApiError(err, 'Password update failed.'), 'error');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleExportCsv = async (type) => {
    try {
      const res = await adminApi.get('/reports/export', {
        params: { type },
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `propvault_${type}_report.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast(`Exported ${type} CSV report.`, 'success');
      await loadLogs();
    } catch (err) {
      showToast(extractApiError(err, 'CSV export failed.'), 'error');
    }
  };

  const handleResetAllUserData = async (e) => {
    e.preventDefault();
    if (resetConfirmText.trim() !== 'DELETE ALL USER DATA') {
      showToast('Please type DELETE ALL USER DATA to confirm.', 'error');
      return;
    }
    setResettingData(true);
    try {
      const { data } = await adminApi.post('/settings/reset-user-data', {
        confirmationText: resetConfirmText.trim(),
        password: resetPassword,
      });
      showToast(data.message, 'success');
      setResetConfirmText('');
      setResetPassword('');
      await loadLogs();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to clean user & transaction data.'), 'error');
    } finally {
      setResettingData(false);
    }
  };

  return (
    <AdminLayout
      title="Admin Settings & Audit Logs"
      subtitle="Manage administrator security, download CSV financial reports, and inspect audit history"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Admin Profile */}
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 text-xs"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <UserCheck className="w-4 h-4 text-emerald-600" />
            <span>Administrator Profile</span>
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Admin Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
            />
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
          >
            {savingProfile ? 'Saving...' : 'Update Profile'}
          </button>
        </form>

        {/* Change Password */}
        <form
          onSubmit={handleChangePassword}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 text-xs"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Lock className="w-4 h-4 text-emerald-600" />
            <span>Security & Password</span>
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">New Password (Min 8 characters)</label>
            <input
              type="password"
              minLength={8}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
            />
          </div>
          <button
            type="submit"
            disabled={savingPwd}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
          >
            {savingPwd ? 'Updating...' : 'Change Password'}
          </button>
        </form>
      </div>

      {/* CSV Report Exports */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h2 className="text-sm font-extrabold text-slate-900">Export CSV Financial Reports</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { key: 'transactions', label: 'Transactions CSV' },
            { key: 'manual_payments', label: 'Manual UPI CSV' },
            { key: 'bank_collections', label: 'Bank Collections CSV' },
            { key: 'withdrawals', label: 'Withdrawals CSV' },
            { key: 'investments', label: 'Investments CSV' },
            { key: 'users', label: 'Users CSV' },
          ].map((rep) => (
            <button
              key={rep.key}
              type="button"
              onClick={() => handleExportCsv(rep.key)}
              className="px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-200 text-xs font-bold text-slate-800 flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              <span>{rep.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Danger Zone: Clean All User & Transaction Data */}
      <form
        onSubmit={handleResetAllUserData}
        className="bg-rose-50/70 rounded-2xl border border-rose-200 p-5 space-y-3.5 text-xs"
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-rose-950">Clean All User & Transaction Data</h2>
            <p className="text-rose-800 mt-0.5 leading-relaxed">
              Permanently deletes all investor users, wallet balances, investments, recharges, deposits,
              withdrawals, bank accounts, referrals, commissions, scratch cards, chats, and audit logs.
              Your Admin login, Property Plans, Properties, and Announcements remain intact.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="block font-bold text-rose-900 mb-1">
              Type <span className="font-mono bg-rose-100 px-1.5 py-0.5 rounded">DELETE ALL USER DATA</span>
            </label>
            <input
              type="text"
              required
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
              placeholder="DELETE ALL USER DATA"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-rose-200 font-semibold text-slate-900"
            />
          </div>
          <div>
            <label className="block font-bold text-rose-900 mb-1">Administrator Password</label>
            <input
              type="password"
              required
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="Enter Admin password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-rose-200 font-semibold text-slate-900"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={resettingData || resetConfirmText.trim() !== 'DELETE ALL USER DATA' || !resetPassword}
          className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-extrabold inline-flex items-center gap-2"
        >
          <Trash2 className="w-4 h-4" />
          <span>{resettingData ? 'Cleaning All User Data...' : 'Delete All Users & Transactions'}</span>
        </button>
      </form>

      {/* Admin Activity Logs */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2 font-extrabold text-sm text-slate-900">
          <History className="w-4 h-4 text-emerald-600" />
          <span>Administrator Activity Logs</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
              <tr>
                <th className="px-4 py-3">Admin</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Summary</th>
                <th className="px-4 py-3">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log._id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-bold text-slate-800">{log.adminIdentifier}</td>
                  <td className="px-4 py-3 font-mono text-[11px] font-bold text-emerald-700">
                    {log.action}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{log.summary}</td>
                  <td className="px-4 py-3 text-slate-500">{formatDateTime(log.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
