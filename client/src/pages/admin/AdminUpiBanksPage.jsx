import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  ImagePlus,
  Landmark,
  Power,
  QrCode,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import adminApi from '../../api/adminAxios';
import { extractApiError, formatDateTime, formatINR } from '../../utils/format';

export default function AdminUpiBanksPage() {
  const { showToast } = useToast();
  const [banks, setBanks] = useState([]);
  const [activeBank, setActiveBank] = useState(null);
  const [paymentSettings, setPaymentSettings] = useState(null);
  const [forms, setForms] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingSlot, setSavingSlot] = useState(null);
  const [uploadingSlot, setUploadingSlot] = useState(null);
  const [activatingSlot, setActivatingSlot] = useState(null);

  const syncFromPayload = useCallback((data) => {
    const list = Array.isArray(data?.banks) ? data.banks : [];
    setBanks(list);
    setActiveBank(data?.activeBank || null);
    setPaymentSettings(data?.paymentSettings || null);
    const nextForms = {};
    list.forEach((b) => {
      nextForms[b.slotNumber] = {
        displayName: b.displayName || `Bank ${b.slotNumber}`,
        bankName: b.bankName || '',
        accountHolder: b.accountHolder || '',
        upiId: b.upiId || '',
        isEnabled: Boolean(b.isEnabled),
      };
    });
    setForms(nextForms);
  }, []);

  const loadBanks = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      try {
        const res = await adminApi.get('/upi-banks');
        syncFromPayload(res.data);
      } catch (err) {
        showToast(extractApiError(err, 'Failed to load UPI bank accounts.'), 'error');
      } finally {
        setLoading(false);
      }
    },
    [syncFromPayload]
  );

  useEffect(() => {
    loadBanks();
  }, [loadBanks]);

  const updateFormField = (slot, key, value) => {
    setForms((prev) => ({
      ...prev,
      [slot]: {
        ...(prev[slot] || {}),
        [key]: value,
      },
    }));
  };

  const handleSaveSlot = async (slot) => {
    const form = forms[slot];
    if (!form) return;
    setSavingSlot(slot);
    try {
      const res = await adminApi.put(`/upi-banks/${slot}`, {
        displayName: form.displayName,
        bankName: form.bankName,
        accountHolder: form.accountHolder,
        upiId: form.upiId,
        isEnabled: Boolean(form.isEnabled),
      });
      syncFromPayload(res.data);
      showToast(res.data?.message || `Bank ${slot} configuration saved.`, 'success');
    } catch (err) {
      showToast(extractApiError(err, `Failed to save Bank ${slot}.`), 'error');
    } finally {
      setSavingSlot(null);
    }
  };

  const handleToggleEnabled = async (bank) => {
    const slot = bank.slotNumber;
    const form = forms[slot] || {};
    const nextEnabled = !form.isEnabled;

    if (nextEnabled && (!String(form.bankName || '').trim() || !String(form.accountHolder || '').trim() || !String(form.upiId || '').trim())) {
      showToast('Fill in Bank Name, Account Holder Name, and UPI ID before activating.', 'error');
      return;
    }

    setSavingSlot(slot);
    try {
      const res = await adminApi.put(`/upi-banks/${slot}`, {
        displayName: form.displayName || bank.displayName,
        bankName: form.bankName ?? bank.bankName,
        accountHolder: form.accountHolder ?? bank.accountHolder,
        upiId: form.upiId ?? bank.upiId,
        isEnabled: nextEnabled,
      });
      syncFromPayload(res.data);
      showToast(nextEnabled ? `Bank ${slot} enabled.` : `Bank ${slot} marked Inactive.`, 'success');
    } catch (err) {
      showToast(extractApiError(err, `Unable to update Bank ${slot} status.`), 'error');
    } finally {
      setSavingSlot(null);
    }
  };

  const handleUploadQr = async (slot, file) => {
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      showToast('Only PNG, JPG, or WebP QR images are supported.', 'error');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      showToast('QR code image must be smaller than 4 MB.', 'error');
      return;
    }

    const fd = new FormData();
    fd.append('file', file);
    setUploadingSlot(slot);
    try {
      const res = await adminApi.post(`/upi-banks/${slot}/qr`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      syncFromPayload(res.data);
      showToast(res.data?.message || `Bank ${slot} QR code updated.`, 'success');
    } catch (err) {
      showToast(extractApiError(err, `Failed to upload QR for Bank ${slot}.`), 'error');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleActivateSlot = async (slot) => {
    const bank = banks.find((b) => b.slotNumber === slot);
    const form = forms[slot] || bank || {};
    const displayName = String(form.displayName || `Bank ${slot}`).trim();
    const bankName = String(form.bankName ?? bank?.bankName ?? '').trim();
    const accountHolder = String(form.accountHolder ?? bank?.accountHolder ?? '').trim();
    const upiId = String(form.upiId ?? bank?.upiId ?? '').trim();

    if (!bankName || !accountHolder || !upiId) {
      showToast('Enter and save Bank Name, Account Holder Name, and UPI ID before activating.', 'error');
      return;
    }

    setActivatingSlot(slot);
    try {
      const needsSaveOrEnable =
        !bank?.isEnabled ||
        displayName !== (bank?.displayName || '') ||
        bankName !== (bank?.bankName || '') ||
        accountHolder !== (bank?.accountHolder || '') ||
        upiId !== (bank?.upiId || '');

      if (needsSaveOrEnable) {
        await adminApi.put(`/upi-banks/${slot}`, {
          displayName,
          bankName,
          accountHolder,
          upiId,
          isEnabled: true,
        });
      }

      const res = await adminApi.post(`/upi-banks/${slot}/activate`);
      syncFromPayload(res.data);
      showToast(res.data?.message || `Switched active receiving account to Bank ${slot}.`, 'success');
    } catch (err) {
      showToast(extractApiError(err, `Unable to activate Bank ${slot}.`), 'error');
    } finally {
      setActivatingSlot(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Three-Bank UPI Management & Switcher</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure all three receiving UPI bank accounts and switch the active payment receiver anytime without redeployment.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadBanks()}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-2"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Banks</span>
        </button>
      </div>

      {/* Active Payment Account Banner & Switcher */}
      <div className="bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 text-white rounded-2xl p-5 sm:p-6 shadow-md border border-emerald-800/60">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <Landmark className="w-6 h-6 text-emerald-300" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/30 text-[10px] font-extrabold uppercase tracking-wider text-emerald-200">
                <Sparkles className="w-3 h-3" />
                <span>Active Payment Account</span>
              </div>
              {activeBank ? (
                <>
                  <h2 className="text-lg font-extrabold mt-2">
                    {activeBank.displayName} — {activeBank.bankName}
                  </h2>
                  <p className="text-xs text-emerald-100/90 mt-0.5">
                    Account Holder: <span className="font-bold text-white">{activeBank.accountHolder}</span> · UPI ID:{' '}
                    <span className="font-mono font-bold text-emerald-200">{activeBank.upiId}</span>
                  </p>
                  {paymentSettings?.updatedAt && (
                    <p className="text-[11px] text-emerald-200/75 mt-1">
                      Last switched: {formatDateTime(paymentSettings.updatedAt)} · Historical requests retain their original receiving bank.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <h2 className="text-lg font-extrabold mt-2 text-amber-200">No Active Receiving Bank Configured</h2>
                  <p className="text-xs text-emerald-100/80 mt-0.5">
                    Configure and save at least one bank slot below, enable it, upload its QR code, and select it as the Active Payment Account.
                  </p>
                </>
              )}
            </div>
          </div>

          {activeBank?.qrImageUrl && (
            <div className="bg-white rounded-xl p-2 shrink-0 self-start lg:self-center shadow-sm">
              <img
                src={activeBank.qrImageUrl}
                alt={`${activeBank.displayName} QR`}
                className="w-20 h-20 object-contain rounded-lg"
              />
            </div>
          )}
        </div>

        {/* One-Click Bank Switcher */}
        <div className="mt-5 pt-4 border-t border-white/15">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/90 mb-2.5">
            Instant Receiving Account Switch (Only 1 bank receives new payments at a time)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {banks.map((b) => {
              const isActivating = activatingSlot === b.slotNumber;
              return (
                <button
                  key={b.id}
                  type="button"
                  disabled={isActivating || b.isActive || !b.isConfigured}
                  onClick={() => handleActivateSlot(b.slotNumber)}
                  className={`text-left px-4 py-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                    b.isActive
                      ? 'bg-white text-emerald-950 border-white shadow-sm cursor-default'
                      : b.isConfigured
                      ? 'bg-white/10 hover:bg-white/20 text-white border-white/20'
                      : 'bg-white/5 text-emerald-200/50 border-white/10 cursor-not-allowed'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold truncate">{b.displayName}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                          b.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : b.isEnabled
                            ? 'bg-emerald-400/20 text-emerald-200'
                            : 'bg-slate-900/30 text-slate-300'
                        }`}
                      >
                        {b.isActive ? 'Receiving Now' : b.isEnabled ? 'Standby' : 'Inactive'}
                      </span>
                    </div>
                    <p
                      className={`text-[11px] truncate mt-0.5 ${
                        b.isActive ? 'text-slate-600 font-semibold' : 'text-emerald-100/80'
                      }`}
                    >
                      {b.isConfigured ? `${b.bankName} · ${b.upiId}` : 'Not configured yet'}
                    </p>
                  </div>
                  {b.isActive ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <span className="text-[11px] font-extrabold shrink-0">
                      {isActivating ? 'Switching...' : `Select Bank ${b.slotNumber}`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Three Configurable Bank Account Cards */}
      {loading && banks.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((slot) => (
            <div key={slot} className="h-96 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {banks.map((bank) => {
            const slot = bank.slotNumber;
            const form = forms[slot] || {
              displayName: bank.displayName || `Bank ${slot}`,
              bankName: bank.bankName || '',
              accountHolder: bank.accountHolder || '',
              upiId: bank.upiId || '',
              isEnabled: Boolean(bank.isEnabled),
            };
            const isSaving = savingSlot === slot;
            const isUploading = uploadingSlot === slot;
            const isActivating = activatingSlot === slot;

            return (
              <div
                key={bank.id}
                className={`bg-white rounded-2xl border shadow-sm flex flex-col overflow-hidden transition-all ${
                  bank.isActive
                    ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                    : 'border-slate-200'
                }`}
              >
                {/* Card Header */}
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center font-extrabold text-sm shrink-0 ${
                        bank.isActive
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      B{slot}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-extrabold text-slate-900 truncate">
                        Bank Account {slot}
                      </h3>
                      <p className="text-[11px] text-slate-500 truncate">
                        {bank.isActive ? 'Currently Active Receiver' : form.isEnabled ? 'Enabled (Standby)' : 'Inactive'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => handleToggleEnabled(bank)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 border transition-colors ${
                      form.isEnabled
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                        : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    <Power className="w-3 h-3" />
                    <span>{form.isEnabled ? 'Active' : 'Inactive'}</span>
                  </button>
                </div>

                {/* Form Fields */}
                <div className="p-5 space-y-3.5 text-xs flex-1">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Account Display Name</label>
                    <input
                      type="text"
                      value={form.displayName}
                      onChange={(e) => updateFormField(slot, 'displayName', e.target.value)}
                      placeholder={`Bank ${slot}`}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Bank Name</label>
                    <input
                      type="text"
                      value={form.bankName}
                      onChange={(e) => updateFormField(slot, 'bankName', e.target.value)}
                      placeholder="e.g. HDFC Bank / SBI / ICICI"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Account Holder Name</label>
                    <input
                      type="text"
                      value={form.accountHolder}
                      onChange={(e) => updateFormField(slot, 'accountHolder', e.target.value)}
                      placeholder="Exact payee name"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">UPI ID</label>
                    <input
                      type="text"
                      value={form.upiId}
                      onChange={(e) => updateFormField(slot, 'upiId', e.target.value)}
                      placeholder="e.g. merchant@okaxis"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono font-bold text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Account Status</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => updateFormField(slot, 'isEnabled', true)}
                        className={`py-2 px-3 rounded-xl border text-xs font-extrabold transition-colors ${
                          form.isEnabled
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-emerald-50'
                        }`}
                      >
                        Active
                      </button>
                      <button
                        type="button"
                        onClick={() => updateFormField(slot, 'isEnabled', false)}
                        className={`py-2 px-3 rounded-xl border text-xs font-extrabold transition-colors ${
                          !form.isEnabled
                            ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        Inactive
                      </button>
                    </div>
                  </div>

                  {/* UPI QR Code Upload & Preview */}
                  <div className="pt-1">
                    <label className="block font-bold text-slate-700 mb-1.5">UPI QR Code</label>
                    <div className="flex items-center gap-3 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70">
                      <div className="w-20 h-20 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                        {bank.qrImageUrl ? (
                          <img
                            src={bank.qrImageUrl}
                            alt={`Bank ${slot} QR`}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <QrCode className="w-8 h-8 text-slate-300" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] font-bold text-slate-700">
                          {bank.qrImageUrl ? 'QR code ready for scan' : 'No QR uploaded yet'}
                        </p>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          PNG, JPG or WebP (max 4 MB)
                        </p>
                        <label className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer">
                          {isUploading ? (
                            <RefreshCw className="w-3 h-3 animate-spin" />
                          ) : bank.qrImageUrl ? (
                            <Upload className="w-3 h-3" />
                          ) : (
                            <ImagePlus className="w-3 h-3" />
                          )}
                          <span>{isUploading ? 'Uploading...' : bank.qrImageUrl ? 'Replace QR' : 'Upload QR'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            disabled={isUploading}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) handleUploadQr(slot, file);
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Quick Stats Snippet */}
                  {bank.stats && (
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center">
                      <div className="rounded-lg bg-emerald-50/80 px-2 py-1.5">
                        <p className="text-[10px] text-emerald-700 font-bold">Received</p>
                        <p className="text-xs font-extrabold text-emerald-950">
                          {formatINR(bank.stats.totalReceived || 0)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 px-2 py-1.5">
                        <p className="text-[10px] text-slate-500 font-bold">Verified</p>
                        <p className="text-xs font-extrabold text-slate-900">
                          {bank.stats.verifiedCount || 0}
                        </p>
                      </div>
                      <div className="rounded-lg bg-amber-50/80 px-2 py-1.5">
                        <p className="text-[10px] text-amber-700 font-bold">Pending</p>
                        <p className="text-xs font-extrabold text-amber-900">
                          {bank.stats.pendingCount || 0}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => handleSaveSlot(slot)}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSaving ? 'Saving...' : 'Save Bank'}</span>
                  </button>

                  {!bank.isActive ? (
                    <button
                      type="button"
                      disabled={
                        isActivating ||
                        (!bank.isConfigured &&
                          (!String(form.bankName || '').trim() ||
                            !String(form.accountHolder || '').trim() ||
                            !String(form.upiId || '').trim()))
                      }
                      onClick={() => handleActivateSlot(slot)}
                      className="flex-1 py-2.5 px-3 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>{isActivating ? 'Switching...' : `Set Active`}</span>
                    </button>
                  ) : (
                    <div className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-extrabold inline-flex items-center justify-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Active Bank</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
