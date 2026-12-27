import { useState } from 'react';
import { ArrowLeft, Lock, KeyRound, UserCheck } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import useSafeBack from '../hooks/useSafeBack';
import { extractApiError } from '../utils/format';

export default function SecurityPage() {
  const handleBack = useSafeBack('/account');
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [pinPassword, setPinPassword] = useState('');
  const [newRecoveryPin, setNewRecoveryPin] = useState('');

  const [savingName, setSavingName] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [savingPin, setSavingPin] = useState(false);

  const handleUpdateName = async (e) => {
    e.preventDefault();
    setSavingName(true);
    try {
      const { data } = await api.put('/users/profile', { fullName });
      showToast(data.message, 'success');
      await refreshUser();
    } catch (err) {
      showToast(extractApiError(err, 'Failed to update profile name.'), 'error');
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast('New passwords do not match.', 'error');
      return;
    }
    setSavingPwd(true);
    try {
      const { data } = await api.put('/users/change-password', {
        currentPassword,
        newPassword,
      });
      showToast(data.message, 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      showToast(extractApiError(err, 'Failed to change password.'), 'error');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleChangePin = async (e) => {
    e.preventDefault();
    setSavingPin(true);
    try {
      const { data } = await api.put('/users/change-recovery-pin', {
        currentPassword: pinPassword,
        newRecoveryPin,
      });
      showToast(data.message, 'success');
      setPinPassword('');
      setNewRecoveryPin('');
    } catch (err) {
      showToast(extractApiError(err, 'Failed to update Recovery PIN.'), 'error');
    } finally {
      setSavingPin(false);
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
          <span className="text-base font-extrabold">Profile & Security</span>
          <Lock className="w-5 h-5 text-emerald-300" />
        </div>
      </header>

      <div className="px-4 sm:px-6 -mt-10 space-y-5">
        <form
          onSubmit={handleUpdateName}
          className="bg-white rounded-[26px] shadow-float border border-emerald-100 p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-slate-900 font-extrabold text-sm">
            <UserCheck className="w-4 h-4 text-emerald-700" />
            <span>Profile Display Name</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="flex-1 px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 outline-none text-sm font-semibold"
            />
            <button
              type="submit"
              disabled={savingName}
              className="px-5 py-3 rounded-2xl btn-primary-gradient text-white text-xs font-extrabold"
            >
              {savingName ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>

        <form
          onSubmit={handleChangePassword}
          className="bg-white rounded-[26px] shadow-card border border-emerald-100 p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2 text-slate-900 font-extrabold text-sm">
            <Lock className="w-4 h-4 text-emerald-700" />
            <span>Change Password</span>
          </div>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="w-full px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 outline-none text-sm font-semibold"
          />
          <input
            type="password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 6 characters)"
            className="w-full px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 outline-none text-sm font-semibold"
          />
          <input
            type="password"
            required
            minLength={6}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            className="w-full px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 outline-none text-sm font-semibold"
          />
          <button
            type="submit"
            disabled={savingPwd}
            className="w-full btn-primary-gradient text-white font-extrabold text-sm py-3 rounded-full"
          >
            {savingPwd ? 'Updating...' : 'Update Password'}
          </button>
        </form>

        <form
          onSubmit={handleChangePin}
          className="bg-white rounded-[26px] shadow-card border border-emerald-100 p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2 text-slate-900 font-extrabold text-sm">
            <KeyRound className="w-4 h-4 text-emerald-700" />
            <span>Update Security Recovery PIN</span>
          </div>
          <input
            type="password"
            required
            value={pinPassword}
            onChange={(e) => setPinPassword(e.target.value)}
            placeholder="Current password"
            className="w-full px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 outline-none text-sm font-semibold"
          />
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            required
            value={newRecoveryPin}
            onChange={(e) => setNewRecoveryPin(e.target.value.replace(/\D/g, ''))}
            placeholder="New 4–6 digit Recovery PIN"
            className="w-full px-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 outline-none text-sm font-semibold"
          />
          <button
            type="submit"
            disabled={savingPin}
            className="w-full btn-dark-gradient text-white font-extrabold text-sm py-3 rounded-full"
          >
            {savingPin ? 'Updating...' : 'Update Recovery PIN'}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
