import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Building2, Lock, Phone, User, KeyRound, Gift, ArrowRight } from 'lucide-react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { extractApiError } from '../utils/format';

export default function RegisterPage() {
  const [searchParams] = useSearchParams();
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryPin, setRecoveryPin] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const { loginSuccess } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    const refParam = searchParams.get('ref');
    if (refParam) {
      setReferralCode(refParam.trim().toUpperCase());
    }
  }, [searchParams]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post('/auth/register', {
        fullName,
        mobileNumber,
        password,
        recoveryPin,
        referralCode,
      });
      loginSuccess(data.token, data.user);
      showToast('Account created! ₹50 signup bonus credited to Bonus Ledger.', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      setError(extractApiError(err, 'Registration failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface-canvas flex flex-col">
      <div className="hero-gradient hero-dots pt-9 pb-20 px-5 text-white">
        <div className="max-w-md mx-auto">
          <div className="inline-flex items-center gap-2.5 bg-white/10 backdrop-blur border border-white/20 px-3.5 py-1.5 rounded-full">
            <Building2 className="w-4 h-4 text-emerald-300" />
            <span className="text-xs font-bold tracking-wide">PropVault Realty</span>
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight">Create Investor Account</h1>
          <p className="mt-1.5 text-sm text-emerald-100/90">
            Register using your mobile number and start building your real-estate portfolio.
          </p>
        </div>
      </div>

      <div className="flex-1 px-4 -mt-12 pb-10">
        <div className="max-w-md mx-auto bg-white rounded-[28px] shadow-float border border-emerald-100 p-6 sm:p-7">
          {error && (
            <div className="mb-4 rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div className="mb-4 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center gap-3 text-xs text-emerald-950">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Gift className="w-4 h-4" />
            </div>
            <div>
              <p className="font-extrabold">₹50 Promotional Signup Bonus</p>
              <p className="text-[11px] text-emerald-800">
                Credited immediately to your separate Bonus Ledger on registration.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                Full Name
              </label>
              <div className="relative flex items-center">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 focus:ring-2 focus:ring-emerald-200/60 outline-none text-sm font-semibold text-slate-900"
                />
              </div>
            </div>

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
                  className="w-full pl-16 pr-10 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 focus:ring-2 focus:ring-emerald-200/60 outline-none text-sm font-semibold text-slate-900"
                />
                <Phone className="w-4 h-4 text-slate-400 absolute right-3.5" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Password
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 chars"
                    className="w-full pl-10 pr-3 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Confirm
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="w-full pl-10 pr-3 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                Security Recovery PIN (4–6 Digits)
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
                  placeholder="Used to reset forgotten password"
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Keep this PIN safe — no OTP/email is needed for recovery.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                Invite / Referral Code (Optional)
              </label>
              <div className="relative flex items-center">
                <Gift className="w-4 h-4 text-slate-400 absolute left-3.5" />
                <input
                  type="text"
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                  placeholder="e.g. 10374"
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-sm font-semibold uppercase"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full btn-primary-gradient text-white font-extrabold text-sm py-3.5 rounded-full shadow-md flex items-center justify-center gap-2 disabled:opacity-60 mt-2"
            >
              <span>{submitting ? 'Creating Account...' : 'Register & Continue'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Already have an account?</span>
            <Link to="/login" className="font-extrabold text-brand-800 underline underline-offset-4">
              Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
