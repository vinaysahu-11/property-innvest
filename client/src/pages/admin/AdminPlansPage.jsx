import { useEffect, useState } from 'react';
import { Plus, Pencil, Power, X } from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDate, formatINR } from '../../utils/format';

const DURATION_PRESETS = [7, 10, 15, 20, 30, 45, 60, 90, 120];

const EMPTY_PLAN = {
  name: '',
  subtitle: 'Configured Property Investment Plan',
  category: 'Residential',
  location: '',
  imageUrl: '/images/properties/smart-villa.jpg',
  investmentAmount: '1500',
  minInvestment: '1500',
  maxInvestment: '50000',
  durationDays: '30',
  expectedDailyReturn: '58',
  expectedTotalReturn: '1740',
  totalUnitsAvailable: '500',
  isFeatured: false,
  propertyOverview: '',
  legalDisclosure:
    'Projected rental yield figures are estimates based on approved tenancy contracts and recorded platform revenue.',
};

export default function AdminPlansPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState('plans');
  const [plans, setPlans] = useState([]);
  const [investments, setInvestments] = useState([]);
  const [invStatus, setInvStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_PLAN);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [plansRes, invRes] = await Promise.all([
        adminApi.get('/plans'),
        adminApi.get('/investments', { params: { status: invStatus } }),
      ]);
      setPlans(plansRes.data.plans || []);
      setInvestments(invRes.data.investments || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to load plans & investments.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [invStatus]);

  const handleDailyOrDurationChange = (nextDaily, nextDuration) => {
    const d = Number(nextDaily) || 0;
    const dur = Number(nextDuration) || 1;
    setForm((prev) => ({
      ...prev,
      expectedDailyReturn: String(nextDaily),
      durationDays: String(nextDuration),
      expectedTotalReturn: String(Math.round(d * dur)),
    }));
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_PLAN);
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditingId(p._id);
    setForm({
      name: p.name,
      subtitle: p.subtitle || '',
      category: p.category,
      location: p.location,
      imageUrl: p.imageUrl,
      investmentAmount: String(p.investmentAmount),
      minInvestment: String(p.minInvestment || p.investmentAmount),
      maxInvestment: String(p.maxInvestment || p.investmentAmount * 10),
      durationDays: String(p.durationDays),
      expectedDailyReturn: String(p.expectedDailyReturn),
      expectedTotalReturn: String(p.expectedTotalReturn),
      totalUnitsAvailable: String(p.totalUnitsAvailable || 500),
      isFeatured: Boolean(p.isFeatured),
      propertyOverview: p.propertyOverview || '',
      legalDisclosure: p.legalDisclosure || EMPTY_PLAN.legalDisclosure,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        investmentAmount: Number(form.investmentAmount),
        minInvestment: Number(form.minInvestment),
        maxInvestment: Number(form.maxInvestment),
        durationDays: Number(form.durationDays),
        expectedDailyReturn: Number(form.expectedDailyReturn),
        expectedTotalReturn: Number(form.expectedTotalReturn),
        totalUnitsAvailable: Number(form.totalUnitsAvailable),
      };

      if (editingId) {
        const { data } = await adminApi.put(`/plans/${editingId}`, payload);
        showToast(data.message, 'success');
      } else {
        const { data } = await adminApi.post('/plans', payload);
        showToast(data.message, 'success');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to save plan.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (plan) => {
    try {
      const { data } = await adminApi.patch(`/plans/${plan._id}/toggle`);
      showToast(data.message, 'success');
      await loadData();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to toggle plan status.'), 'error');
    }
  };

  return (
    <AdminLayout
      title="Investment Plan Management"
      subtitle="Configure investment tenures, documented payout terms, and monitor active/matured plans"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
        >
          <Plus className="w-4 h-4" /> Create Plan
        </button>
      }
    >
      {/* Tabs */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => setTab('plans')}
            className={`px-4 py-2 rounded-lg text-xs font-bold ${
              tab === 'plans' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Investment Plans ({plans.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('investments')}
            className={`px-4 py-2 rounded-lg text-xs font-bold ${
              tab === 'investments' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            User Investments ({investments.length})
          </button>
        </div>

        {tab === 'investments' && (
          <select
            value={invStatus}
            onChange={(e) => setInvStatus(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold"
          >
            <option value="all">All Investments</option>
            <option value="active">Active</option>
            <option value="matured">Completed / Matured</option>
          </select>
        )}
      </div>

      {tab === 'plans' ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
                <tr>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Min / Max / Ticket</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Documented Payout</th>
                  <th className="px-4 py-3">Sold</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-400">Loading plans...</td>
                  </tr>
                ) : (
                  plans.map((p) => (
                    <tr key={p._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-extrabold text-slate-900">{p.name}</p>
                        <p className="text-[11px] text-slate-500">{p.location} · {p.category}</p>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">
                        {formatINR(p.minInvestment || p.investmentAmount)} – {formatINR(p.maxInvestment || p.investmentAmount * 10)}
                        <span className="block text-emerald-700 font-extrabold">Plan: {formatINR(p.investmentAmount)}</span>
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-800">{p.durationDays} Days</td>
                      <td className="px-4 py-3">
                        <span className="font-bold text-emerald-700">{formatINR(p.expectedDailyReturn)} / day</span>
                        <span className="block text-[11px] text-slate-500">Total: {formatINR(p.expectedTotalReturn)}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold">{p.unitsSold} / {p.totalUnitsAvailable}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={p.isActive ? 'active' : 'cancelled'} />
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 font-bold"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggle(p)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold ${
                            p.isActive ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" /> {p.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
                <tr>
                  <th className="px-4 py-3">Investor</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Settled Yield</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {investments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">No investments found.</td>
                  </tr>
                ) : (
                  investments.map((inv) => (
                    <tr key={inv._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {inv.userId?.fullName || 'Investor'}
                        <span className="block text-[11px] text-slate-400">{inv.userId?.mobileNumber}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{inv.planSnapshot?.name}</td>
                      <td className="px-4 py-3 font-extrabold text-slate-900">{formatINR(inv.investedAmount)}</td>
                      <td className="px-4 py-3 font-extrabold text-emerald-700">
                        {formatINR(inv.totalYieldCredited || 0)} ({inv.daysCredited}/{inv.planSnapshot?.durationDays}d)
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {formatDate(inv.startDate)} → {formatDate(inv.maturityDate)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={inv.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Plan Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                {editingId ? 'Edit Investment Plan' : 'Create Investment Plan'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Plan Name</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Location</label>
                  <input
                    type="text"
                    required
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Plan Ticket Amount (₹)</label>
                  <input
                    type="number"
                    min={100}
                    required
                    value={form.investmentAmount}
                    onChange={(e) => setForm({ ...form, investmentAmount: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  >
                    <option value="Residential">Residential</option>
                    <option value="Commercial">Commercial</option>
                    <option value="Logistics">Logistics</option>
                    <option value="Mixed-Use">Mixed-Use</option>
                    <option value="Featured">Featured</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Minimum Investment (₹)</label>
                  <input
                    type="number"
                    min={100}
                    required
                    value={form.minInvestment}
                    onChange={(e) => setForm({ ...form, minInvestment: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Maximum Investment (₹)</label>
                  <input
                    type="number"
                    min={100}
                    required
                    value={form.maxInvestment}
                    onChange={(e) => setForm({ ...form, maxInvestment: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  />
                </div>
              </div>

              {/* Duration Presets (7, 15, 30, etc.) */}
              <div>
                <label className="block font-bold text-slate-600 mb-1.5">Duration (Days)</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {DURATION_PRESETS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleDailyOrDurationChange(form.expectedDailyReturn, d)}
                      className={`px-3 py-1 rounded-lg font-bold border ${
                        Number(form.durationDays) === d
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {d} Days
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.durationDays}
                  onChange={(e) => handleDailyOrDurationChange(form.expectedDailyReturn, e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Configured Daily Distribution (₹)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={form.expectedDailyReturn}
                    onChange={(e) => handleDailyOrDurationChange(e.target.value, form.durationDays)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Documented Total Return (₹)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={form.expectedTotalReturn}
                    onChange={(e) => setForm({ ...form, expectedTotalReturn: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Documented Return Terms / Legal Disclosure</label>
                <textarea
                  rows={2}
                  value={form.legalDisclosure}
                  onChange={(e) => setForm({ ...form, legalDisclosure: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium outline-none"
                />
              </div>

              <label className="flex items-center gap-2 font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isFeatured}
                  onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                  className="rounded text-emerald-600"
                />
                <span>Feature this plan on User Home dashboard</span>
              </label>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingId ? 'Update Plan' : 'Create Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
