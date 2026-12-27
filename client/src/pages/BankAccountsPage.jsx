import { useEffect, useState } from 'react';
import { ArrowLeft, Landmark, Lock, Plus, ShieldCheck } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import useSafeBack from '../hooks/useSafeBack';
import { extractApiError, formatDate } from '../utils/format';

export default function BankAccountsPage() {
  const handleBack = useSafeBack('/account');
  const { refreshUser } = useAuth();
  const { showToast } = useToast();

  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [accountHolderName, setAccountHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAccounts = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/users/bank-accounts');
      setAccounts(data.bankAccounts || []);
    } catch (err) {
      showToast(extractApiError(err, 'Unable to load saved bank accounts.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  const handleAddBank = async (e) => {
    e.preventDefault();
    if (accountNumber !== confirmAccountNumber) {
      showToast('Account Number and Confirm Account Number must match.', 'error');
      return;
    }

    setSaving(true);
    try {
      const { data } = await api.post('/users/bank-accounts', {
        accountHolderName,
        bankName,
        accountNumber,
        confirmAccountNumber,
        ifscCode,
        upiId,
      });
      showToast(data.message, 'success');
      setAccountHolderName('');
      setBankName('');
      setAccountNumber('');
      setConfirmAccountNumber('');
      setIfscCode('');
      setUpiId('');
      await Promise.all([loadAccounts(), refreshUser()]);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to add bank account.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <header className="hero-gradient hero-dots pt-5 pb-14 px-4 sm:px-6 text-white rounded-b-[32px]">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={handleBack}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-base font-extrabold">Bank Account Management</span>
          <Landmark className="w-5 h-5 text-emerald-300" />
        </div>
      </header>

      <div className="px-4 sm:px-6 -mt-10 space-y-5">
        {/* Saved Locked Bank Accounts List */}
        <section className="space-y-3">
          <div className="bg-white rounded-[24px] shadow-float border border-emerald-100 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Saved Bank Accounts ({accounts.length})
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                <Lock className="w-3 h-3" /> Immutable
              </span>
            </div>

            {loading ? (
              <div className="h-24 rounded-2xl bg-surface-soft animate-pulse" />
            ) : accounts.length === 0 ? (
              <div className="rounded-2xl bg-surface-soft border border-dashed border-emerald-200 p-6 text-center">
                <Landmark className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="mt-2 text-sm font-bold text-slate-800">No bank accounts saved yet</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Add your bank account below to enable withdrawal requests.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="rounded-2xl bg-surface-soft border border-emerald-200/80 p-4 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-800 text-white font-mono text-[10px] font-bold">
                          {acc.accountCode}
                        </span>
                        <h3 className="mt-1.5 text-sm font-extrabold text-slate-900">
                          {acc.bankName}
                        </h3>
                        <p className="text-xs font-semibold text-slate-600">
                          {acc.accountHolderName}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 text-white text-[10px] font-bold">
                        <Lock className="w-2.5 h-2.5" /> Locked
                      </span>
                    </div>

                    <div className="pt-2 border-t border-emerald-200/60 text-xs space-y-0.5">
                      <p className="font-mono font-bold text-slate-800">
                        A/C: {acc.accountNumberMasked}
                      </p>
                      <p className="text-slate-600">
                        IFSC: <span className="font-mono font-semibold">{acc.ifscCode}</span>
                        {acc.upiId ? ` · UPI: ${acc.upiId}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Added {formatDate(acc.createdAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Add New Bank Account Form */}
        <form
          onSubmit={handleAddBank}
          className="bg-white rounded-[26px] shadow-card border border-emerald-100 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-800 text-white flex items-center justify-center">
              <Plus className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Add New Bank Account</h2>
              <p className="text-xs text-slate-500">
                You may add multiple bank accounts; saved accounts cannot be modified or deleted
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                Account Holder Name
              </label>
              <input
                type="text"
                required
                value={accountHolderName}
                onChange={(e) => setAccountHolderName(e.target.value)}
                placeholder="Name as on bank account"
                className="w-full px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                Bank Name
              </label>
              <input
                type="text"
                required
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="e.g. HDFC Bank / SBI"
                className="w-full px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                Account Number
              </label>
              <input
                type="password"
                inputMode="numeric"
                required
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ''))}
                placeholder="8 to 18 digits"
                className="w-full px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                Confirm Account Number
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={confirmAccountNumber}
                onChange={(e) => setConfirmAccountNumber(e.target.value.replace(/\D/g, ''))}
                placeholder="Re-enter account number"
                className="w-full px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                IFSC Code
              </label>
              <input
                type="text"
                maxLength={11}
                required
                value={ifscCode}
                onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                placeholder="e.g. HDFC0001234"
                className="w-full px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold uppercase"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                UPI ID (Optional)
              </label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="yourname@upi"
                className="w-full px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full btn-primary-gradient text-white font-extrabold text-sm py-3.5 rounded-full shadow-md inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Lock className="w-4 h-4" />
            <span>{saving ? 'Saving & Locking...' : 'Save & Lock Bank Account'}</span>
          </button>
        </form>
      </div>
    </AppShell>
  );
}
