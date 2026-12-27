import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Lock, Phone, CheckCircle2 } from 'lucide-react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { extractApiError } from '../utils/format';

export default function ForgotPasswordPage() {
  const [mobileNumber, setMobileNumber] = useState('');
  const [recoveryPin, setRecoveryPin] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const { showToast } = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/auth/forgot-password', {
        mobileNumber,
        recoveryPin,
        newPassword,
      });
      setDone(true);
      showToast('Password reset successfully!', 'success');
      setTimeout(() => navigate('/login'), 1400);
    } catch (err) {
      setError(extractApiError(err, 'Unable to reset password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface-canvas flex flex-col">
      <div className="hero-gradient hero-dots pt-8 pb-20 px-5 text-white">
        <div className="max-w-md mx-auto">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-100 hover:text-white bg-white/10 px-3 py-1.5 rounded-full"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Sign In</span>
          </Link>
          <h1 className="mt-4 text-2xl sm:text-3xl font-extrabold tracking-tight">
            Reset Account Password
          </h1>
          <p className="mt-1.5 text-sm text-emerald-100/90">
            Verify your registered mobile number and 4–6 digit Security Recovery PIN.
          </p>
        </div>
      </div>

      <div className="flex-1 px-4 -mt-12 pb-10">
        <div className="max-w-md mx-auto bg-white rounded-[28px] shadow-float border border-emerald-100 p-6 sm:p-7">
          {done ? (
            <div className="text-center py-6 space-y-3">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900">Password Updated</h2>
              <p className="text-sm text-slate-500">Redirecting you to the login screen...</p>
            </div>
          ) : (
            <>
              {error && (
                <div className="mb-4 rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Mobile Number
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 text-sm font-bold text-emerald-800 border-r border-slate-200 pr-2.5">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, ''))}
                      placeholder="10-digit mobile number"
                      className="w-full pl-16 pr-10 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
                    />
                    <Phone className="w-4 h-4 text-slate-400 absolute right-3.5" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Security Recovery PIN
                  </label>
                  <div className="relative flex items-center">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5" />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={recoveryPin}
                      onChange={(e) => setRecoveryPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="Enter your 4–6 digit PIN"
                      className="w-full pl-10 pr-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                    New Password
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5" />
                    <input
                      type="password"
                      minLength={6}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full pl-10 pr-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Confirm New Password
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5" />
                    <input
                      type="password"
                      minLength={6}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full pl-10 pr-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full btn-primary-gradient text-white font-extrabold text-sm py-3.5 rounded-full shadow-md disabled:opacity-60"
                >
                  {submitting ? 'Updating Password...' : 'Update Password'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
