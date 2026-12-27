import { useEffect, useState } from 'react';
import { Bell, Megaphone, Send, Power, Pencil, Trash2, X } from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDateTime } from '../../utils/format';

const ANNOUNCEMENT_TAGS = ['Update', 'New Property', 'Payout', 'Security'];

export default function AdminNotificationsPage() {
  const { showToast } = useToast();
  const [announcements, setAnnouncements] = useState([]);
  const [userAlerts, setUserAlerts] = useState([]);

  const [mode, setMode] = useState('announcement');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [tag, setTag] = useState('Update');
  const [targetMobile, setTargetMobile] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [sending, setSending] = useState(false);

  const [editingAnn, setEditingAnn] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadData = async () => {
    try {
      const { data } = await adminApi.get('/notifications');
      setAnnouncements(data.announcements || []);
      setUserAlerts(data.userAlerts || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to fetch notifications.'), 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSend = async (e) => {
    e.preventDefault();
    setSending(true);
    try {
      const { data } = await adminApi.post('/notifications', {
        mode,
        title,
        summary,
        tag,
        isPinned,
        targetMobile,
      });
      showToast(data.message, 'success');
      setTitle('');
      setSummary('');
      setTargetMobile('');
      await loadData();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to send notification.'), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleToggleAnn = async (id) => {
    try {
      await adminApi.patch(`/notifications/${id}/toggle`);
      await loadData();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to toggle announcement.'), 'error');
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingAnn) return;
    setSavingEdit(true);
    try {
      const { data } = await adminApi.put(`/notifications/${editingAnn._id}`, {
        title: editingAnn.title,
        summary: editingAnn.summary,
        tag: editingAnn.tag,
        isPinned: editingAnn.isPinned,
        isActive: editingAnn.isActive,
      });
      showToast(data.message || 'Announcement updated.', 'success');
      setEditingAnn(null);
      await loadData();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to update announcement.'), 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteAnn = async (ann) => {
    try {
      const { data } = await adminApi.delete(`/notifications/${ann._id}`);
      showToast(data.message || 'Announcement deleted.', 'success');
      await loadData();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to delete announcement.'), 'error');
    }
  };

  return (
    <AdminLayout
      title="Notification & Announcement Center"
      subtitle="Publish investor home announcements, targeted alerts, and promotional messages"
    >
      <form
        onSubmit={handleSend}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs"
      >
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <Send className="w-4 h-4 text-emerald-600" />
          <span>Compose Announcement or Alert</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Dispatch Type</label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold"
            >
              <option value="announcement">Public Announcement (User Home)</option>
              <option value="alert">User Alert</option>
              <option value="promo">Promotional Message</option>
            </select>
          </div>

          {mode === 'announcement' ? (
            <div>
              <label className="block font-bold text-slate-600 mb-1">Announcement Tag</label>
              <select
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold"
              >
                {ANNOUNCEMENT_TAGS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block font-bold text-slate-600 mb-1">Target Mobile (Blank = Broadcast)</label>
              <input
                type="tel"
                value={targetMobile}
                onChange={(e) => setTargetMobile(e.target.value.replace(/\D/g, ''))}
                placeholder="All active investors"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
              />
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-600 mb-1">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Headline..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">Message Body</label>
          <textarea
            rows={2}
            required
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Write announcement or alert details..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium"
          />
        </div>

        {mode === 'announcement' && (
          <label className="inline-flex items-center gap-2 font-bold text-slate-700">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
            />
            <span>Pin to top of announcements</span>
          </label>
        )}

        <div>
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm disabled:opacity-60"
          >
            <Megaphone className="w-4 h-4" />
            <span>{sending ? 'Dispatching...' : 'Publish / Send'}</span>
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 font-extrabold text-sm text-slate-900">
            Public Announcements ({announcements.length})
          </div>
          <div className="divide-y divide-slate-100">
            {announcements.map((a) => (
              <div key={a._id} className="p-4 flex items-start justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <StatusBadge status={a.isActive ? 'active' : 'cancelled'} />
                    <span className="font-bold text-emerald-700">{a.tag}</span>
                    {a.isPinned && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                        Pinned
                      </span>
                    )}
                  </div>
                  <p className="font-extrabold text-slate-900 mt-1">{a.title}</p>
                  <p className="text-slate-500 mt-0.5">{a.summary}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingAnn({ ...a })}
                    className="p-2 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700"
                    title="Edit Announcement"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleAnn(a._id)}
                    className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
                    title="Toggle Active"
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteAnn(a)}
                    className="p-2 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600"
                    title="Delete Announcement"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 font-extrabold text-sm text-slate-900">
            User Alerts & Promos ({userAlerts.length})
          </div>
          <div className="divide-y divide-slate-100">
            {userAlerts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                <Bell className="w-8 h-8 text-slate-300 mx-auto mb-1" />
                No targeted alerts sent yet.
              </div>
            ) : (
              userAlerts.map((n) => (
                <div key={n._id} className="p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="uppercase font-extrabold text-emerald-700">{n.type}</span>
                    <span className="text-slate-400">{formatDateTime(n.createdAt)}</span>
                  </div>
                  <p className="font-extrabold text-slate-900 mt-1">{n.title}</p>
                  <p className="text-slate-600 mt-0.5">{n.message}</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Recipient: {n.targetUserId ? `${n.targetUserId.fullName} (${n.targetUserId.mobileNumber})` : 'All Users'}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {editingAnn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">Edit Announcement</h3>
              <button
                type="button"
                onClick={() => setEditingAnn(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block font-bold text-slate-600 mb-1">Tag</label>
              <select
                value={editingAnn.tag}
                onChange={(e) => setEditingAnn((prev) => ({ ...prev, tag: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold"
              >
                {ANNOUNCEMENT_TAGS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-600 mb-1">Title</label>
              <input
                type="text"
                required
                value={editingAnn.title}
                onChange={(e) => setEditingAnn((prev) => ({ ...prev, title: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-600 mb-1">Message Body</label>
              <textarea
                rows={3}
                required
                value={editingAnn.summary}
                onChange={(e) => setEditingAnn((prev) => ({ ...prev, summary: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium"
              />
            </div>

            <div className="flex items-center gap-5">
              <label className="inline-flex items-center gap-2 font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(editingAnn.isPinned)}
                  onChange={(e) => setEditingAnn((prev) => ({ ...prev, isPinned: e.target.checked }))}
                />
                <span>Pin to top</span>
              </label>
              <label className="inline-flex items-center gap-2 font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(editingAnn.isActive)}
                  onChange={(e) => setEditingAnn((prev) => ({ ...prev, isActive: e.target.checked }))}
                />
                <span>Active</span>
              </label>
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setEditingAnn(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm disabled:opacity-60"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AdminLayout>
  );
}
