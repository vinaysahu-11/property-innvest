import { useEffect, useState } from 'react';
import { Ticket, Plus, Save } from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDate, formatINR } from '../../utils/format';

export default function AdminScratchCardsPage() {
  const { showToast } = useToast();
  const [cards, setCards] = useState([]);
  const [welcomeBonus, setWelcomeBonus] = useState('25');
  const [milestoneBonus, setMilestoneBonus] = useState('50');
  const [dailyTiers, setDailyTiers] = useState('2, 3, 5, 7, 9, 11, 13, 15, 18, 20');
  const [expiryDays, setExpiryDays] = useState('7');

  const [campaignTitle, setCampaignTitle] = useState('');
  const [campaignSubtitle, setCampaignSubtitle] = useState('');
  const [campaignReward, setCampaignReward] = useState('50');
  const [targetMobile, setTargetMobile] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [issuing, setIssuing] = useState(false);

  const loadData = async () => {
    try {
      const { data } = await adminApi.get('/scratch-cards');
      setCards(data.cards || []);
      const s = data.settings || {};
      if (s.welcomeBonus !== undefined) setWelcomeBonus(String(s.welcomeBonus));
      if (s.milestoneBonus !== undefined) setMilestoneBonus(String(s.milestoneBonus));
      if (s.expiryDays !== undefined) setExpiryDays(String(s.expiryDays));
      if (Array.isArray(s.dailyRewardTiers) && s.dailyRewardTiers.length > 0) {
        setDailyTiers(s.dailyRewardTiers.join(', '));
      }
    } catch (err) {
      showToast(extractApiError(err, 'Failed to load scratch cards.'), 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const { data } = await adminApi.put('/scratch-cards/config', {
        welcomeBonus: Number(welcomeBonus),
        milestoneBonus: Number(milestoneBonus),
        dailyRewardTiers: dailyTiers,
        expiryDays: Number(expiryDays),
      });
      showToast(data.message, 'success');
      await loadData();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to update settings.'), 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleIssueCampaign = async (e) => {
    e.preventDefault();
    setIssuing(true);
    try {
      const { data } = await adminApi.post('/scratch-cards', {
        title: campaignTitle,
        subtitle: campaignSubtitle,
        rewardAmount: Number(campaignReward),
        expiryDays: Number(expiryDays),
        targetMobile,
      });
      showToast(data.message, 'success');
      setCampaignTitle('');
      setCampaignSubtitle('');
      setTargetMobile('');
      await loadData();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to issue scratch card.'), 'error');
    } finally {
      setIssuing(false);
    }
  };

  return (
    <AdminLayout
      title="Scratch Card Management"
      subtitle="Configure promotional reward tiers and issue scratch card campaigns to investors"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Issue Campaign Card */}
        <form
          onSubmit={handleIssueCampaign}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 text-xs"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Plus className="w-4 h-4 text-emerald-600" />
            <span>Issue Promotional Scratch Card Campaign</span>
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">Reward Title</label>
            <input
              type="text"
              required
              value={campaignTitle}
              onChange={(e) => setCampaignTitle(e.target.value)}
              placeholder="e.g. Weekend Investor Bonus"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">Subtitle / Description</label>
            <input
              type="text"
              value={campaignSubtitle}
              onChange={(e) => setCampaignSubtitle(e.target.value)}
              placeholder="Optional promotional message"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-600 mb-1">Reward Value (₹)</label>
              <input
                type="number"
                min={1}
                max={5000}
                required
                value={campaignReward}
                onChange={(e) => setCampaignReward(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Target Mobile (Blank = All)</label>
              <input
                type="tel"
                value={targetMobile}
                onChange={(e) => setTargetMobile(e.target.value.replace(/\D/g, ''))}
                placeholder="All active users"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={issuing}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm disabled:opacity-60"
          >
            <Ticket className="w-4 h-4" />
            <span>{issuing ? 'Issuing...' : 'Launch Scratch Card Reward'}</span>
          </button>
        </form>

        {/* Reward Tier Configuration */}
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 text-xs"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Save className="w-4 h-4 text-emerald-600" />
            <span>Default Scratch Card Configuration</span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-600 mb-1">Welcome Bonus (₹)</label>
              <input
                type="number"
                min={0}
                value={welcomeBonus}
                onChange={(e) => setWelcomeBonus(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">First Invest (₹)</label>
              <input
                type="number"
                min={0}
                value={milestoneBonus}
                onChange={(e) => setMilestoneBonus(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Expiry (Days)</label>
              <input
                type="number"
                min={1}
                value={expiryDays}
                onChange={(e) => setExpiryDays(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">
              10-Day Daily Check-In Rewards (Day 1 → Day 10, ₹)
            </label>
            <input
              type="text"
              value={dailyTiers}
              onChange={(e) => setDailyTiers(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
            />
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold shadow-sm disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{savingSettings ? 'Saving...' : 'Save Tier Settings'}</span>
          </button>
        </form>
      </div>

      {/* Reward History Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 font-extrabold text-sm text-slate-900">
          Recent Scratch Card Issuance & Claim History
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Campaign / Title</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Reward</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Expires</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cards.map((c) => (
                <tr key={c._id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-bold text-slate-900">
                    {c.userId?.fullName || 'Investor'}
                    <span className="block text-[11px] text-slate-400">{c.userId?.mobileNumber}</span>
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-800">{c.title}</td>
                  <td className="px-4 py-3 uppercase text-[11px] font-bold text-slate-500">
                    {c.sourceType.replace('_', ' ')}
                  </td>
                  <td className="px-4 py-3 font-extrabold text-emerald-700">{formatINR(c.rewardAmount)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={c.isScratched ? 'completed' : 'pending'} />
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(c.expiresAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
