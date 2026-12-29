import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  ImagePlus,
  Landmark,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import api from '../api/axios';
import AppShell from '../components/layout/AppShell';
import StatusBadge from '../components/common/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { extractApiError, formatDateTime, formatINR } from '../utils/format';

const QUICK_FALLBACK = [250, 500, 1000, 2500, 5000, 10000];
const OWNER_QUICK_AMOUNTS = [1, 10, 50, 100, 500, 1000];

const UPI_APPS = [
  { key: 'gpay', label: 'Google Pay', bg: 'bg-slate-900 text-white hover:bg-slate-800' },
  { key: 'phonepe', label: 'PhonePe', bg: 'bg-indigo-700 text-white hover:bg-indigo-800' },
  { key: 'paytm', label: 'Paytm', bg: 'bg-sky-600 text-white hover:bg-sky-700' },
  { key: 'bhim', label: 'BHIM', bg: 'bg-emerald-700 text-white hover:bg-emerald-800' },
];

export default function RechargePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();
  const { showToast } = useToast();

  const urlPlanId = searchParams.get('planId') || '';

  const [paymentMode, setPaymentMode] = useState(urlPlanId ? 'plan' : 'wallet');
  const [selectedPlanId, setSelectedPlanId] = useState(urlPlanId);
  const [amount, setAmount] = useState('500');
  const [activeIntent, setActiveIntent] = useState(null);
  const [creatingIntent, setCreatingIntent] = useState(false);

  // Proof submission state
  const [utrNumber, setUtrNumber] = useState('');
  const [screenshotFile, setScreenshotFile] = useState(null);
  const [screenshotPreview, setScreenshotPreview] = useState('');
  const [submittingProof, setSubmittingProof] = useState(false);
  const fileInputRef = useRef(null);

  // History filter & modal
  const [historyFilter, setHistoryFilter] = useState('all');
  const [proofPreviewModal, setProofPreviewModal] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');

  const { data: config = null, isLoading: loadingConfig, refetch: refetchConfig } = useQuery({
    queryKey: ['recharge-config'],
    queryFn: () => api.get('/recharge/config').then((r) => r.data),
    staleTime: 20_000,
  });

  const { data: history = null, isLoading: loadingHistory, refetch: refetchHistory } = useQuery({
    queryKey: ['recharge-history'],
    queryFn: () => api.get('/recharge/history').then((r) => r.data),
    staleTime: 10_000,
  });

  const plans = useMemo(() => config?.plans || [], [config]);
  const selectedPlan = useMemo(
    () => plans.find((p) => String(p._id) === String(selectedPlanId)) || null,
    [plans, selectedPlanId]
  );

  // Sync URL planId query param when user navigates from a property card / modal
  useEffect(() => {
    if (urlPlanId) {
      setPaymentMode('plan');
      setSelectedPlanId(urlPlanId);
    }
  }, [urlPlanId]);

  // Restore any initiated open UPI request so users who refresh keep their locked bank details
  useEffect(() => {
    const pending = history?.pendingIntents?.[0] || null;
    if (pending && !activeIntent) {
      setActiveIntent(pending);
      if (pending.planId) {
        setPaymentMode('plan');
        setSelectedPlanId(String(pending.planId));
      }
      setAmount(String(pending.amount));
    }
  }, [history?.pendingIntents, activeIntent]);

  // Clean up object URLs on screenshot replace/unmount
  useEffect(() => {
    return () => {
      if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    };
  }, [screenshotPreview]);

  const rules = config?.rules || {};
  const isUnrestricted = Boolean(rules.IS_UNRESTRICTED);
  const minDeposit = Number(rules.MIN_AMOUNT || 250);
  const maxDeposit = Number(rules.MAX_AMOUNT || 500000);
  const activeBank = config?.activeBank || null;

  const quickAmounts = useMemo(() => {
    if (isUnrestricted) return OWNER_QUICK_AMOUNTS;
    return Array.isArray(rules.QUICK_AMOUNTS) && rules.QUICK_AMOUNTS.length
      ? rules.QUICK_AMOUNTS
      : QUICK_FALLBACK;
  }, [isUnrestricted, rules.QUICK_AMOUNTS]);

  // Auto-set default amount cleanly for standard / unrestricted users when in wallet mode
  useEffect(() => {
    if (config && paymentMode === 'wallet' && !activeIntent && amount === '500' && minDeposit > 500) {
      setAmount(String(minDeposit));
    }
  }, [config, paymentMode, activeIntent, amount, minDeposit]);

  const numericAmount = useMemo(() => {
    if (paymentMode === 'plan' && selectedPlan) {
      return Number(selectedPlan.investmentAmount || 0);
    }
    const n = Number(amount);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }, [paymentMode, selectedPlan, amount]);

  const loadAll = useCallback(async () => {
    await Promise.all([
      refetchConfig(),
      refetchHistory(),
      refreshUser().catch(() => null),
    ]);
    queryClient.invalidateQueries({ queryKey: ['wallet'] });
    queryClient.invalidateQueries({ queryKey: ['home'] });
  }, [refetchConfig, refetchHistory, refreshUser, queryClient]);

  const handleBack = () => {
    if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const handleCopy = async (text, key, label) => {
    try {
      await navigator.clipboard.writeText(String(text || ''));
      setCopiedKey(key);
      showToast(`${label} copied.`, 'success');
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      showToast('Copy failed. Please select and copy manually.', 'error');
    }
  };

  const handleInitiatePayment = async (e) => {
    e.preventDefault();
    if (paymentMode === 'plan' && !selectedPlan) {
      showToast('Please select a property plan first.', 'error');
      return;
    }
    if (numericAmount < minDeposit || numericAmount > maxDeposit) {
      showToast(
        isUnrestricted
          ? `Amount must be between ₹${minDeposit} and ${formatINR(maxDeposit)}.`
          : `Minimum deposit is ${formatINR(minDeposit)} and maximum is ${formatINR(maxDeposit)}.`,
        'error'
      );
      return;
    }

    setCreatingIntent(true);
    try {
      const payload =
        paymentMode === 'plan' && selectedPlan
          ? { planId: selectedPlan._id, amount: selectedPlan.investmentAmount }
          : { amount: numericAmount };

      const { data } = await api.post('/recharge/manual-requests', payload);
      setActiveIntent(data.intent);
      setUtrNumber('');
      setScreenshotFile(null);
      if (screenshotPreview) {
        URL.revokeObjectURL(screenshotPreview);
        setScreenshotPreview('');
      }
      showToast('Active UPI payment details locked. Complete UPI transfer and submit UTR.', 'success');
      refetchHistory();
    } catch (err) {
      showToast(extractApiError(err, 'Unable to initiate UPI payment right now.'), 'error');
    } finally {
      setCreatingIntent(false);
    }
  };

  const handleCancelIntent = async () => {
    if (!activeIntent?._id) {
      setActiveIntent(null);
      return;
    }
    try {
      await api.post(`/recharge/manual-requests/${activeIntent._id}/cancel`);
    } catch {
      // Ignore cancel errors and reset local state cleanly
    } finally {
      setActiveIntent(null);
      setUtrNumber('');
      setScreenshotFile(null);
      if (screenshotPreview) {
        URL.revokeObjectURL(screenshotPreview);
        setScreenshotPreview('');
      }
      refetchHistory();
    }
  };

  const handleScreenshotChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      showToast('Please select a PNG, JPG, or WebP payment screenshot.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Screenshot must be smaller than 5 MB.', 'error');
      return;
    }
    if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    setScreenshotFile(file);
    setScreenshotPreview(URL.createObjectURL(file));
  };

  const handleSubmitProof = async (e) => {
    e.preventDefault();
    if (!activeIntent?._id) return;
    const cleanedUtr = utrNumber.trim().replace(/\s+/g, '');
    if (cleanedUtr.length < 6 || cleanedUtr.length > 35 || !/^[A-Za-z0-9-]+$/.test(cleanedUtr)) {
      showToast('Enter a valid 6–35 character alphanumeric UTR / UPI reference number.', 'error');
      return;
    }
    if (!screenshotFile) {
      showToast('Please upload your payment screenshot before submitting.', 'error');
      return;
    }

    const fd = new FormData();
    fd.append('intentId', activeIntent._id);
    fd.append('utrNumber', cleanedUtr);
    fd.append('screenshot', screenshotFile);

    setSubmittingProof(true);
    try {
      const { data } = await api.post('/recharge/manual-payments', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      showToast(
        data?.message || 'Payment submitted! Status: Payment Pending verification.',
        'success'
      );
      setActiveIntent(null);
      setUtrNumber('');
      setScreenshotFile(null);
      if (screenshotPreview) {
        URL.revokeObjectURL(screenshotPreview);
        setScreenshotPreview('');
      }
      if (urlPlanId) setSearchParams({});
      await loadAll();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to submit payment proof.'), 'error');
    } finally {
      setSubmittingProof(false);
    }
  };

  const manualPayments = useMemo(() => history?.manualPayments || [], [history]);
  const legacyOrders = useMemo(() => history?.legacyOrders || [], [history]);

  const filteredManualPayments = useMemo(() => {
    if (historyFilter === 'all') return manualPayments;
    return manualPayments.filter((p) => p.status === historyFilter);
  }, [manualPayments, historyFilter]);

  return (
    <AppShell>
      <header className="hero-gradient hero-dots pt-5 pb-16 px-4 sm:px-6 text-white rounded-b-[32px]">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={handleBack}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-base font-extrabold">Direct UPI Payment</span>
          <button
            type="button"
            onClick={loadAll}
            title="Refresh payment details"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          >
            <RefreshCw className={`w-4 h-4 ${loadingConfig || loadingHistory ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      <div className="px-4 sm:px-6 -mt-12 space-y-5 pb-6">
        {/* Alert if Admin hasn't enabled/selected an active bank yet */}
        {config && !activeBank && !activeIntent && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-950 shadow-card">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold">Receiving UPI Account Unavailable</p>
              <p className="mt-1 leading-relaxed text-amber-900">
                No receiving bank account is currently active. Please check back shortly or contact support.
              </p>
            </div>
          </div>
        )}

        {/* Step 1: Select Recharge or Property Plan & Generate Locked UPI Intent */}
        {!activeIntent ? (
          <form
            onSubmit={handleInitiatePayment}
            className="bg-white rounded-[24px] p-5 shadow-card border border-emerald-100 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMode('wallet');
                    setSearchParams({});
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
                    paymentMode === 'wallet'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Wallet Recharge
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('plan')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
                    paymentMode === 'plan'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Pay for Plan
                </button>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
                0% Fee · UPI
              </span>
            </div>

            {paymentMode === 'plan' ? (
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-600">Select Property Plan</label>
                <select
                  value={selectedPlanId}
                  onChange={(e) => {
                    setSelectedPlanId(e.target.value);
                    if (e.target.value) setSearchParams({ planId: e.target.value });
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:border-emerald-500"
                >
                  <option value="">Choose an investment plan...</option>
                  {plans.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.planName} — {formatINR(p.investmentAmount)} ({p.durationDays} Days · Return {formatINR(p.totalReturn)})
                    </option>
                  ))}
                </select>

                {selectedPlan && (
                  <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200 p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-emerald-800 text-xs font-extrabold">
                        <Building2 className="w-4 h-4 shrink-0" />
                        <span className="truncate">{selectedPlan.planName}</span>
                      </div>
                      <p className="text-[11px] text-emerald-700 mt-0.5">
                        {selectedPlan.durationDays} Days · Projected total {formatINR(selectedPlan.totalReturn)} · Activates automatically on verification
                      </p>
                    </div>
                    <span className="text-base font-extrabold text-emerald-950 shrink-0">
                      {formatINR(selectedPlan.investmentAmount)}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Enter Recharge Amount
                  </span>
                  {isUnrestricted && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                      Unrestricted ₹1+
                    </span>
                  )}
                </div>

                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-extrabold text-slate-400">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={minDeposit}
                    max={maxDeposit}
                    step="1"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full pl-10 pr-4 py-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-2xl font-extrabold text-slate-900 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  {isUnrestricted
                    ? 'Special unrestricted deposit mode active (minimum ₹1).'
                    : `Minimum verified UPI deposit: ${formatINR(minDeposit)} · 0% gateway fee.`}
                </p>

                <div className="grid grid-cols-3 gap-2 mt-3">
                  {quickAmounts.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setAmount(String(q))}
                      className={`py-2.5 rounded-xl text-xs font-extrabold border transition-all ${
                        Number(amount) === q
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
                      }`}
                    >
                      {formatINR(q)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Preview currently active bank name */}
            {activeBank && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <Landmark className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Active Receiving Account</p>
                    <p className="font-extrabold text-slate-900 truncate">
                      {activeBank.bankName} · {activeBank.upiId}
                    </p>
                  </div>
                </div>
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
              </div>
            )}

            <button
              type="submit"
              disabled={creatingIntent || loadingConfig || !activeBank || numericAmount < minDeposit}
              className="w-full py-3.5 rounded-2xl btn-dark-gradient disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md"
            >
              <QrCode className="w-4 h-4" />
              <span>
                {loadingConfig
                  ? 'Loading Active UPI Bank...'
                  : creatingIntent
                  ? 'Preparing Payment Details...'
                  : `Show QR & Pay ${formatINR(numericAmount, 2)} via UPI`}
              </span>
            </button>
          </form>
        ) : (
          /* Step 2: Locked Active Bank QR, UPI ID, Apps & Proof Submission */
          <div className="space-y-4">
            <div className="bg-white rounded-[24px] p-5 shadow-card border border-emerald-200 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold uppercase">
                    <Landmark className="w-3 h-3" />
                    <span>{activeIntent.bankDisplayName} · Active Receiver Locked</span>
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900 mt-1.5">
                    Pay Exact Amount: {formatINR(activeIntent.amount, 2)}
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono">
                    Ref: {activeIntent.requestCode}
                    {activeIntent.planName ? ` · Plan: ${activeIntent.planName}` : ' · Wallet Recharge'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCancelIntent}
                  className="text-[11px] font-bold text-slate-500 hover:text-rose-600 px-2 py-1 rounded-lg bg-slate-100"
                >
                  Cancel
                </button>
              </div>

              {/* QR Code Display */}
              <div className="rounded-2xl bg-gradient-to-b from-emerald-50/70 to-white border border-emerald-100 p-4 flex flex-col items-center text-center">
                {activeIntent.qrImageUrl ? (
                  <div className="p-2.5 bg-white rounded-2xl shadow-sm border border-slate-200">
                    <img
                      src={activeIntent.qrImageUrl}
                      alt={`${activeIntent.bankName} UPI QR`}
                      className="w-48 h-48 object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-40 h-40 rounded-2xl bg-slate-100 flex flex-col items-center justify-center text-slate-400 text-xs p-3">
                    <QrCode className="w-10 h-10 mb-1" />
                    <span>Pay directly via UPI ID below</span>
                  </div>
                )}

                <div className="mt-3 w-full space-y-2 text-left text-xs">
                  <div className="flex items-center justify-between bg-slate-50 rounded-xl px-3 py-2 border border-slate-200">
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Bank & Account Holder</p>
                      <p className="font-extrabold text-slate-900">
                        {activeIntent.bankName} · {activeIntent.accountHolder}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 bg-emerald-50/80 rounded-xl px-3 py-2 border border-emerald-200">
                    <div className="min-w-0">
                      <p className="text-[10px] text-emerald-700 font-bold uppercase">Official UPI ID</p>
                      <p className="font-mono font-extrabold text-emerald-950 truncate">
                        {activeIntent.receivingUpiId}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(activeIntent.receivingUpiId, 'upi', 'UPI ID')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedKey === 'upi' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'upi' ? 'Copied' : 'Copy UPI ID'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Dynamic UPI App Deep Links */}
              <div>
                <p className="text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Open Your UPI App ({formatINR(activeIntent.amount, 2)} pre-filled)</span>
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {UPI_APPS.map((app) => (
                    <a
                      key={app.key}
                      href={activeIntent.upiLinks?.[app.key] || activeIntent.upiLinks?.standard || '#'}
                      className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm transition-colors ${app.bg}`}
                    >
                      <span>{app.label}</span>
                      <ExternalLink className="w-3 h-3 opacity-80" />
                    </a>
                  ))}
                </div>
                <a
                  href={activeIntent.upiLinks?.standard || '#'}
                  className="mt-2 w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <span>Other Compatible UPI App</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {/* Clear Payment Instructions */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-[11px] text-slate-600 space-y-1">
                <p className="font-extrabold text-slate-800">Payment Instructions:</p>
                <p>1. Scan the QR code above or tap your preferred UPI app button.</p>
                <p>2. Complete payment of the exact amount <strong>{formatINR(activeIntent.amount, 2)}</strong>.</p>
                <p>3. Copy the 12-digit UTR / UPI Reference ID from your payment receipt.</p>
                <p>4. Enter the UTR below, upload your payment screenshot, and submit for admin verification.</p>
              </div>
            </div>

            {/* Submit UTR & Screenshot Proof Form */}
            <form
              onSubmit={handleSubmitProof}
              className="bg-white rounded-[24px] p-5 shadow-card border border-emerald-100 space-y-4"
            >
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Submit UTR & Screenshot Proof</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Credits are approved after independent bank credit verification by Admin.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  UTR / UPI Reference Number *
                </label>
                <input
                  type="text"
                  required
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value.toUpperCase())}
                  placeholder="Enter 12-digit UTR / Reference ID"
                  className="w-full px-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-extrabold text-slate-900 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Upload Payment Screenshot *
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleScreenshotChange}
                  className="hidden"
                />

                {!screenshotPreview ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-6 px-4 rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50/40 hover:bg-emerald-50 flex flex-col items-center justify-center gap-1.5 text-xs font-bold text-emerald-800 transition-colors"
                  >
                    <ImagePlus className="w-6 h-6 text-emerald-600" />
                    <span>Tap to upload UPI payment screenshot</span>
                    <span className="text-[10px] font-medium text-slate-500">PNG, JPG or WebP (max 5 MB)</span>
                  </button>
                ) : (
                  <div className="p-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 flex items-center gap-3">
                    <img
                      src={screenshotPreview}
                      alt="Selected payment proof"
                      className="w-16 h-16 object-cover rounded-xl border border-white shadow-sm shrink-0"
                    />
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="font-extrabold text-slate-900 truncate">{screenshotFile?.name}</p>
                      <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                        Screenshot ready for verification
                      </p>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 underline"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Change Image</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-start gap-2 rounded-xl bg-emerald-50/80 border border-emerald-100 px-3 py-2.5 text-[11px] text-emerald-900">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Your screenshot is stored privately for admin audit only. Unique UTR protection prevents duplicate claims.
                </span>
              </div>

              <button
                type="submit"
                disabled={submittingProof}
                className="w-full py-3.5 rounded-2xl btn-dark-gradient disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{submittingProof ? 'Submitting for Verification...' : 'Submit Payment for Verification'}</span>
              </button>
            </form>
          </div>
        )}

        {/* User Payment History Section */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">Payment History</h2>
            <div className="flex flex-wrap gap-1">
              {[
                { key: 'all', label: 'All' },
                { key: 'pending', label: 'Pending' },
                { key: 'verified', label: 'Verified' },
                { key: 'rejected', label: 'Rejected' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setHistoryFilter(tab.key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold transition-colors ${
                    historyFilter === tab.key
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loadingHistory && manualPayments.length === 0 ? (
            <div className="bg-white rounded-[24px] p-6 text-center text-xs text-slate-400 border border-emerald-100">
              Loading payment history...
            </div>
          ) : filteredManualPayments.length === 0 ? (
            <div className="bg-white rounded-[24px] p-6 text-center text-xs text-slate-400 border border-emerald-100">
              {historyFilter === 'all'
                ? 'No UPI payment submissions yet.'
                : `No ${historyFilter} UPI payments found.`}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredManualPayments.map((p) => (
                <div
                  key={p._id}
                  className="bg-white rounded-2xl p-4 shadow-card border border-emerald-100 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-900">
                        {formatINR(p.amount, 2)}
                        {p.planName && (
                          <span className="ml-2 text-xs font-bold text-emerald-700">· {p.planName}</span>
                        )}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                        Txn: {p.transactionId} · UTR: {p.utrNumber}
                      </p>
                    </div>
                    <StatusBadge status={p.status} label={p.statusLabel} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-600">
                    <div>
                      <span className="text-slate-400 block">Bank Name</span>
                      <span className="font-bold text-slate-800">{p.bankName || p.bankDisplayName}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Submitted</span>
                      <span className="font-semibold text-slate-800">{formatDateTime(p.createdAt)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Verification Date</span>
                      <span className="font-semibold text-slate-800">
                        {p.verifiedAt ? formatDateTime(p.verifiedAt) : 'Pending Admin Review'}
                      </span>
                    </div>
                    {p.screenshotUrl && (
                      <div className="flex items-end justify-end">
                        <button
                          type="button"
                          onClick={() => setProofPreviewModal(p)}
                          className="text-emerald-700 font-bold underline"
                        >
                          View Uploaded Proof
                        </button>
                      </div>
                    )}
                  </div>

                  {p.status === 'rejected' && p.rejectionReason && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-semibold text-rose-700">
                      Reason: {p.rejectionReason}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Preserved Historical Razorpay Records */}
          {legacyOrders.length > 0 && (
            <div className="pt-2 space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Historical Gateway Records (Archived)
              </p>
              {legacyOrders.map((ord) => (
                <div
                  key={ord._id}
                  className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-800">{formatINR(ord.amount)}</p>
                    <p className="text-[11px] font-mono text-slate-400 truncate">
                      Order: {ord.razorpayOrderId}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">{formatDateTime(ord.createdAt)}</p>
                  </div>
                  <StatusBadge status={ord.status} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Private Screenshot Modal */}
      {proofPreviewModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          onClick={() => setProofPreviewModal(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div>
                <p className="text-xs font-extrabold text-slate-900">{proofPreviewModal.transactionId}</p>
                <p className="text-[11px] font-mono text-slate-500">UTR: {proofPreviewModal.utrNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setProofPreviewModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex items-center justify-center max-h-[70vh] overflow-auto">
              <img
                src={proofPreviewModal.screenshotUrl}
                alt="Uploaded payment proof"
                className="max-h-[62vh] w-auto rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
