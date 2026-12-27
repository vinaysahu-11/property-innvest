import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Building2, Lock, Phone, ArrowRight, ShieldCheck, Eye, EyeOff } from 'lucide-react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useAdminAuth } from '../context/AdminAuthContext';
import { useToast } from '../context/ToastContext';
import { extractApiError } from '../utils/format';

export default function LoginPage() {
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const { loginSuccess, logout } = useAuth();
  const { adminLoginSuccess, adminLogout } = useAdminAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || '/';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanMobile = mobileNumber.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post('/auth/login', { mobileNumber: cleanMobile, password });
      if (data?.user?.role === 'admin' || data?.admin?.role === 'admin') {
        logout();
        adminLoginSuccess(data.token, data.admin || data.user);
        showToast('Welcome back!', 'success');
        navigate(from.startsWith('/admin') ? from : '/admin', { replace: true });
      } else {
        adminLogout();
        loginSuccess(data.token, data.user);
        showToast('Welcome back to PropVault Realty!', 'success');
        navigate(from.startsWith('/admin') ? '/' : from, { replace: true });
      }
    } catch (err) {
      setError(
        extractApiError(
          err,
          'Incorrect mobile number or password. Please double-check your details and try again.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface-canvas flex flex-col">
      {/* Deep emerald-teal dotted header */}
      <div className="hero-gradient hero-dots pt-10 pb-20 px-5 text-white">
        <div className="max-w-md mx-auto">
          <div className="inline-flex items-center gap-2.5 bg-white/10 backdrop-blur border border-white/20 px-3.5 py-1.5 rounded-full">
            <Building2 className="w-4 h-4 text-emerald-300" />
            <span className="text-xs font-bold tracking-wide">PropVault Realty</span>
          </div>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight">Welcome Back</h1>
          <p className="mt-1.5 text-sm text-emerald-100/90">
            Sign in with your registered mobile number and password to manage your property portfolio.
          </p>
        </div>
      </div>

      {/* Overlapping Auth Card */}
      <div className="flex-1 px-4 -mt-12 pb-10">
        <div className="max-w-md mx-auto bg-white rounded-[28px] shadow-float border border-emerald-100 p-6 sm:p-7">
          {error && (
            <div className="mb-4 rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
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
                  placeholder="Enter 10-digit mobile number"
                  className="w-full pl-16 pr-10 py-3.5 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 focus:ring-2 focus:ring-emerald-200/60 outline-none text-sm font-semibold text-slate-900"
                />
                <Phone className="w-4 h-4 text-slate-400 absolute right-3.5" />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-bold text-brand-700 hover:text-brand-900"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative flex items-center">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-11 py-3.5 rounded-2xl bg-surface-soft border border-emerald-100 focus:border-brand-600 focus:ring-2 focus:ring-emerald-200/60 outline-none text-sm font-semibold text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3.5 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full btn-primary-gradient text-white font-extrabold text-sm py-3.5 rounded-full shadow-md flex items-center justify-center gap-2 disabled:opacity-60 active:scale-[0.99] transition-transform"
            >
              <span>{submitting ? 'Signing in...' : 'Sign In Securely'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">New to PropVault Realty?</span>
            <Link
              to="/register"
              className="font-extrabold text-brand-800 hover:text-brand-950 underline underline-offset-4"
            >
              Create an Account
            </Link>
          </div>

          <div className="mt-4 flex items-center justify-center text-[11px] font-medium text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Encrypted &amp; Protected Session</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
