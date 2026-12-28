import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ShieldCheck, Zap, AlertCircle, CreditCard, RefreshCw } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import StatusBadge from '../components/common/StatusBadge';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import useSafeBack from '../hooks/useSafeBack';
import { extractApiError, formatDateTime, formatINR, calculateRechargeFees } from '../utils/format';

export default function RechargePage() {
  const handleBack = useSafeBack('/');
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [amount, setAmount] = useState(() => (user?.unrestrictedDeposit ? '1' : '250'));
  const [hasEditedAmount, setHasEditedAmount] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [syncingOrderId, setSyncingOrderId] = useState(null);
  const [gatewayAlert, setGatewayAlert] = useState(null);
  const activeOrderIdRef = useRef(null);
  const handlerInvokedRef = useRef(false);

  const { data: config = null } = useQuery({
    queryKey: ['recharge-config', user?._id || ''],
    queryFn: () => api.get('/recharge/config').then((r) => r.data),
  });

  const isUnrestricted = Boolean(config?.rules?.IS_UNRESTRICTED ?? user?.unrestrictedDeposit);
  const minDeposit = config?.rules?.MIN_AMOUNT ?? (isUnrestricted ? 1 : 250);
  const maxDeposit = isUnrestricted ? null : (config?.rules?.MAX_AMOUNT ?? 500000);

  useEffect(() => {
    if (!hasEditedAmount) {
      setAmount(String(minDeposit));
    }
  }, [minDeposit, hasEditedAmount]);

  const { data: historyData } = useQuery({
    queryKey: ['recharge-history'],
    queryFn: () => api.get('/recharge/history').then((r) => r.data),
  });

  const history = historyData?.orders || [];
  const loadData = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['recharge-history'] }),
        queryClient.invalidateQueries({ queryKey: ['wallet'] }),
        queryClient.invalidateQueries({ queryKey: ['wallet-transactions'] }),
      ]),
    [queryClient]
  );

  const syncOrderWithServer = useCallback(
    async (orderId, failureMeta = null, { silent = false } = {}) => {
      if (!orderId) return false;
      setSyncingOrderId(orderId);
      try {
        const { data } = await api.post(`/recharge/orders/${orderId}/sync`, {
          ...(failureMeta ? { failureMeta } : {}),
        });
        activeOrderIdRef.current = null;
        setGatewayAlert(null);
        showToast(data.message, 'success');
        await Promise.all([refreshUser(), loadData()]);
        return true;
      } catch (err) {
        const payload = err?.response?.data || {};
        const paymentStatus = payload.paymentStatus;
        if (paymentStatus === 'failed' || payload.code === 'RAZORPAY_DOMAIN_MISMATCH') {
          activeOrderIdRef.current = null;
          setGatewayAlert({
            title: payload.isDomainMismatch
              ? 'Razorpay Domain Whitelist Required'
              : 'Razorpay Payment Failed',
            message: payload.message || extractApiError(err, 'Payment was blocked at Razorpay.'),
            reason: payload.reason || '',
          });
          if (!silent) {
            showToast(payload.message || 'Payment failed at Razorpay gateway.', 'error');
          }
          await loadData();
        } else if (!silent) {
          showToast(
            extractApiError(err, 'Payment is not captured in Razorpay yet.'),
            'info'
          );
          await loadData();
        }
        return false;
      } finally {
        setSyncingOrderId(null);
      }
    },
    [loadData, refreshUser, showToast]
  );

  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && activeOrderIdRef.current && !handlerInvokedRef.current) {
        syncOrderWithServer(activeOrderIdRef.current, null, { silent: true });
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [syncOrderWithServer]);

  const ensureRazorpayLoaded = () =>
    new Promise((resolve) => {
      if (typeof window.Razorpay === 'function') {
        resolve(true);
        return;
      }
      const existing = document.querySelector('script[src*="checkout.razorpay.com"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(typeof window.Razorpay === 'function'), { once: true });
        existing.addEventListener('error', () => resolve(false), { once: true });
        setTimeout(() => resolve(typeof window.Razorpay === 'function'), 4000);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(typeof window.Razorpay === 'function');
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });

  const handleRecharge = async (e) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    const min = minDeposit;
    const max = maxDeposit;

    if (!Number.isFinite(numericAmount) || numericAmount < min || (max !== null && numericAmount > max)) {
      showToast(
        max === null
          ? `Minimum deposit is ₹${min.toLocaleString('en-IN')}.`
          : `Minimum deposit is ₹${min.toLocaleString('en-IN')}. Enter between ₹${min} and ₹${max.toLocaleString('en-IN')}.`,
        'error'
      );
      return;
    }

    setProcessing(true);
    setGatewayAlert(null);
    handlerInvokedRef.current = false;
    try {
      const [sdkReady, orderRes] = await Promise.all([
        ensureRazorpayLoaded(),
        api.post('/recharge/create-order', { amount: numericAmount }),
      ]);
      const { data } = orderRes;
      activeOrderIdRef.current = data.order.id;
      loadData();

      if (!sdkReady || typeof window.Razorpay !== 'function') {
        showToast('Razorpay Checkout SDK could not load. Check your internet connection.', 'error');
        setProcessing(false);
        return;
      }

      const options = {
        key: data.keyId,
        amount: data.order.amount,
        currency: data.order.currency,
        name: 'PropVault Realty',
        description: `Wallet Credit ${formatINR(numericAmount)} (+ ${feePercent}% fee & ${gstOnFeePercent}% GST)`,
        order_id: data.order.id,
        prefill: data.prefill,
        theme: { color: '#065F46' },
        handler: async (response) => {
          handlerInvokedRef.current = true;
          try {
            const verifyRes = await api.post('/recharge/verify', {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            activeOrderIdRef.current = null;
            setGatewayAlert(null);
            showToast(verifyRes.data.message, 'success');
            await Promise.all([refreshUser(), loadData()]);
          } catch (verifyErr) {
            const synced = await syncOrderWithServer(data.order.id, null, { silent: true });
            if (!synced) {
              showToast(
                extractApiError(verifyErr, 'Payment signature verification failed.'),
                'error'
              );
            }
          } finally {
            setProcessing(false);
          }
        },
        modal: {
          ondismiss: async () => {
            setProcessing(false);
            if (!handlerInvokedRef.current && data?.order?.id) {
              const settled = await syncOrderWithServer(data.order.id, null, { silent: true });
              if (!settled && activeOrderIdRef.current === data.order.id) {
                showToast('Payment window closed. Tap "Check Status" if money was debited.', 'info');
                activeOrderIdRef.current = null;
              }
            }
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', async (resp) => {
        handlerInvokedRef.current = true;
        setProcessing(false);
        const errInfo = resp?.error || {};
        await syncOrderWithServer(
          data.order.id,
          {
            description: errInfo.description,
            reason: errInfo.reason,
            code: errInfo.code,
            paymentId: errInfo?.metadata?.payment_id,
          },
          { silent: false }
        );
      });
      rzp.open();
    } catch (err) {
      setProcessing(false);
      showToast(extractApiError(err, 'Unable to initiate Razorpay checkout.'), 'error');
      await loadData();
    }
  };

  const quickAmounts =
    config?.rules?.QUICK_AMOUNTS ||
    (isUnrestricted ? [1, 10, 50, 100, 500, 1999] : [250, 399, 599, 999, 1999, 4999]);
  const feePercent = config?.rules?.FEE_PERCENT ?? 2;
  const gstOnFeePercent = config?.rules?.GST_ON_FEE_PERCENT ?? 18;
  const parsedAmount = Math.max(0, Math.round(Number(amount) || 0));
  const {
    transactionFee: feeAmount,
    gstAmount,
    totalFee,
    payableAmount,
    netSettlementAmount,
  } = calculateRechargeFees(parsedAmount, feePercent, gstOnFeePercent);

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
          <span className="text-base font-extrabold">Wallet Recharge</span>
          <CreditCard className="w-5 h-5 text-emerald-300" />
        </div>
      </header>

      <div className="px-4 sm:px-6 -mt-12 space-y-5">
        {config && !config.razorpayConfigured && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-950 shadow-card">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold">Razorpay API Keys Not Yet Configured</p>
              <p className="mt-1 leading-relaxed text-amber-900">
                Server-side signature verification is active and ready. Add your Razorpay Test/Live{' '}
                <code className="bg-amber-100 px-1 rounded font-bold">RAZORPAY_KEY_ID</code> and{' '}
                <code className="bg-amber-100 px-1 rounded font-bold">RAZORPAY_KEY_SECRET</code> in{' '}
                <code className="bg-amber-100 px-1 rounded font-bold">Supabase Edge Function secrets</code> to open live
                Razorpay Checkout.
              </p>
            </div>
          </div>
        )}

        {gatewayAlert && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-rose-950 shadow-card">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-extrabold">{gatewayAlert.title}</p>
              <p className="mt-1 leading-relaxed text-rose-900">{gatewayAlert.message}</p>
              {gatewayAlert.reason && gatewayAlert.reason !== gatewayAlert.message && (
                <p className="mt-1 text-[11px] font-semibold text-rose-700">
                  Gateway details: {gatewayAlert.reason}
                </p>
              )}
            </div>
          </div>
        )}

        <form
          onSubmit={handleRecharge}
          className="bg-white rounded-[26px] shadow-float border border-emerald-100 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Current Balance
            </span>
            <span className="text-base font-extrabold text-emerald-800">
              {formatINR(user?.walletBalance || 0, 2)}
            </span>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                Enter Recharge Amount (Min ₹{minDeposit}
                {isUnrestricted ? ' · Unlimited' : ''})
              </label>
              {isUnrestricted && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold uppercase">
                  No Limit Mode
                </span>
              )}
            </div>
            <div className="relative flex items-center">
              <span className="absolute left-4 text-2xl font-extrabold text-emerald-800">₹</span>
              <input
                type="number"
                min={minDeposit}
                {...(maxDeposit !== null ? { max: maxDeposit } : {})}
                required
                value={amount}
                onChange={(e) => {
                  setHasEditedAmount(true);
                  setAmount(e.target.value);
                }}
                className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-surface-soft border border-emerald-200 focus:border-brand-700 outline-none text-2xl font-extrabold text-slate-900"
              />
            </div>
            <p className="mt-1.5 text-[11px] font-semibold text-emerald-700">
              {isUnrestricted
                ? 'Authorized unrestricted account: Deposit any amount starting from ₹1 with no platform cap · Credited strictly after server verification.'
                : `Minimum verified Razorpay deposit: ${formatINR(minDeposit)} · Credited strictly after server verification.`}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {quickAmounts.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  setHasEditedAmount(true);
                  setAmount(String(val));
                }}
                className={`py-2.5 rounded-xl text-xs font-extrabold border transition-all ${
                  Number(amount) === val
                    ? 'btn-primary-gradient text-white border-transparent shadow-sm'
                    : 'bg-surface-soft text-slate-700 border-emerald-100 hover:border-emerald-300'
                }`}
              >
                +{formatINR(val)}
              </button>
            ))}
          </div>

          {/* Transparent Gross-Up Fee & GST Breakdown */}
          <div className="bg-surface-soft rounded-2xl border border-emerald-100 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span className="font-medium">Wallet Credit (Net Bank Settlement)</span>
              <span className="font-bold text-slate-900">{formatINR(netSettlementAmount, 2)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span className="font-medium">Razorpay Fee ({feePercent}% on payable)</span>
              <span className="font-bold text-slate-800">{formatINR(feeAmount, 2)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span className="font-medium">GST ({gstOnFeePercent}% on fee)</span>
              <span className="font-bold text-slate-800">{formatINR(gstAmount, 2)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-500 text-[11px]">
              <span>Total Gateway Fee + GST</span>
              <span className="font-semibold">{formatINR(totalFee, 2)}</span>
            </div>
            <div className="pt-2 border-t border-emerald-200/80 flex items-center justify-between text-sm">
              <span className="font-extrabold text-emerald-950">Total Payable via Razorpay</span>
              <span className="font-extrabold text-emerald-800">{formatINR(payableAmount, 2)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 rounded-xl p-3">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Wallet credits happen strictly after backend HMAC-SHA256 Razorpay signature verification.
            </span>
          </div>

          <button
            type="submit"
            disabled={processing}
            className="w-full btn-primary-gradient text-white font-extrabold text-sm sm:text-base py-3.5 rounded-full shadow-md flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Zap className="w-4 h-4 fill-white" />
            <span>{processing ? 'Launching Razorpay...' : `Pay ${formatINR(payableAmount, 2)} via Razorpay`}</span>
          </button>
        </form>

        {/* Recharge History */}
        <section>
          <h2 className="text-sm font-extrabold text-slate-900 mb-2.5">Recent Recharge Records</h2>
          <div className="bg-white rounded-[24px] shadow-card border border-emerald-100 divide-y divide-slate-100">
            {history.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No recharge orders yet.
              </div>
            ) : (
              history.map((ord) => (
                <div key={ord._id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900">
                      {formatINR(ord.amount)}
                      {ord.payableAmount > ord.amount && (
                        <span className="ml-1.5 text-[11px] font-semibold text-slate-500">
                          (Paid {formatINR(ord.payableAmount, 2)})
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      Order: {ord.razorpayOrderId}
                    </p>
                    {ord.failureReason && (
                      <p className="text-[11px] font-semibold text-rose-600 mt-0.5">
                        {ord.failureReason}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-400">{formatDateTime(ord.createdAt)}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <StatusBadge status={ord.status} />
                    {ord.status !== 'paid' && (
                      <button
                        type="button"
                        disabled={syncingOrderId === ord.razorpayOrderId}
                        onClick={() => syncOrderWithServer(ord.razorpayOrderId, null, { silent: false })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${syncingOrderId === ord.razorpayOrderId ? 'animate-spin' : ''}`}
                        />
                        <span>{syncingOrderId === ord.razorpayOrderId ? 'Checking...' : 'Check Status'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
