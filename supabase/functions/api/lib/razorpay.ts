import { getSupabaseAdmin } from './db.ts';
import { getPlatformRules } from './eligibility.ts';
import { serializeRechargeOrder } from './serializers.ts';

export function getRazorpayCredentials(): { keyId: string; keySecret: string } | null {
  const keyId = (Deno.env.get('RAZORPAY_KEY_ID') || '').trim();
  const keySecret = (Deno.env.get('RAZORPAY_KEY_SECRET') || '').trim();
  if (!keyId || !keySecret || keyId.includes('replace_with') || keySecret.includes('replace_with')) {
    return null;
  }
  return { keyId, keySecret };
}

export async function createRazorpayOrder(params: {
  amountPaise: number;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
}) {
  const creds = getRazorpayCredentials();
  if (!creds) {
    const err: any = new Error(
      'Razorpay API credentials are not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Supabase Edge Function secrets.'
    );
    err.statusCode = 503;
    err.code = 'RAZORPAY_NOT_CONFIGURED';
    throw err;
  }

  const authHeader = `Basic ${btoa(`${creds.keyId}:${creds.keySecret}`)}`;
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: params.amountPaise,
      currency: params.currency,
      receipt: params.receipt,
      notes: params.notes,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    const err: any = new Error(data?.error?.description || 'Failed to create Razorpay order.');
    err.statusCode = res.status >= 400 && res.status < 500 ? 400 : 502;
    throw err;
  }
  return { order: data, keyId: creds.keyId };
}

export async function fetchRazorpayOrderPayments(razorpayOrderId: string) {
  const creds = getRazorpayCredentials();
  if (!creds) {
    const err: any = new Error('Razorpay credentials are not configured on the server.');
    err.statusCode = 503;
    err.code = 'RAZORPAY_NOT_CONFIGURED';
    throw err;
  }
  const authHeader = `Basic ${btoa(`${creds.keyId}:${creds.keySecret}`)}`;
  const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpayOrderId)}/payments`, {
    headers: { Authorization: authHeader },
  });
  const data = await res.json();
  if (!res.ok) {
    const err: any = new Error(data?.error?.description || 'Unable to query Razorpay payments.');
    err.statusCode = 502;
    throw err;
  }
  return data;
}

export async function captureRazorpayPayment(paymentId: string, amountPaise: number, currency = 'INR') {
  const creds = getRazorpayCredentials();
  if (!creds) {
    const err: any = new Error('Razorpay credentials are not configured on the server.');
    err.statusCode = 503;
    throw err;
  }
  const authHeader = `Basic ${btoa(`${creds.keyId}:${creds.keySecret}`)}`;
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/capture`, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ amount: amountPaise, currency }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function reconcileRechargeOrderWithRazorpay(
  orderRow: Record<string, any>,
  opts: {
    reconciledByAdminId?: number | null;
    fallbackFailure?: { description?: string; reason?: string; code?: string; paymentId?: string } | null;
  } = {}
) {
  if (orderRow.status === 'paid') {
    const recharge = serializeRechargeOrder(orderRow);
    return {
      ok: true,
      alreadyPaid: true,
      status: 200,
      paymentStatus: 'captured',
      message: `₹${recharge.amount.toLocaleString('en-IN')} is already verified and credited to your wallet.`,
      recharge,
    };
  }

  const paymentsResp = await fetchRazorpayOrderPayments(orderRow.razorpay_order_id);
  const items = Array.isArray(paymentsResp?.items)
    ? [...paymentsResp.items].sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0))
    : [];

  let captured = items.find((p: any) => p.status === 'captured');
  if (!captured) {
    const authorized = items.find((p: any) => p.status === 'authorized');
    if (authorized?.id) {
      const capAmountPaise = Number(authorized.amount) || Math.round(Number(orderRow.payable_amount || orderRow.amount) * 100);
      const capRes = await captureRazorpayPayment(authorized.id, capAmountPaise, orderRow.currency || 'INR');
      if (capRes.ok && capRes.data?.status === 'captured') {
        captured = capRes.data;
      }
    }
  }

  const sb = getSupabaseAdmin();
  if (captured?.id) {
    const rules = await getPlatformRules();
    const { data: res, error } = await sb.rpc('rpc_verify_recharge_and_credit', {
      p_order_id: orderRow.razorpay_order_id,
      p_payment_id: captured.id,
      p_signature: '',
      p_flat_commission: Number(rules.commissionSettings.flatCommissionAmount ?? 15),
      p_min_deposit: Number(rules.minDepositAmount ?? 250),
      p_require_admin_approval: Boolean(rules.commissionSettings.requireAdminApproval),
      p_commission_mode: String(rules.commissionSettings.mode || 'flat_deposit'),
      p_reconciled_by_admin: opts.reconciledByAdminId ?? null,
    });

    if (error) {
      return { ok: false, status: 500, paymentStatus: 'error', message: error.message || 'Reconciliation failed.' };
    }
    if (!res?.ok) {
      return {
        ok: false,
        status: Number(res?.status || 409),
        paymentStatus: 'error',
        message: res?.message || 'Unable to verify payment.',
      };
    }

    if (orderRow.failure_reason) {
      await sb.from('recharge_orders').update({ failure_reason: '' }).eq('id', orderRow.id);
      if (res.order) res.order.failure_reason = '';
    }

    const recharge = serializeRechargeOrder(res.order);
    return {
      ok: true,
      alreadyPaid: false,
      status: 200,
      paymentStatus: 'captured',
      paymentId: captured.id,
      walletBalance: Number(res.walletBalance || 0),
      message: `₹${recharge.amount.toLocaleString('en-IN')} verified from Razorpay and credited to your wallet.`,
      recharge,
    };
  }

  const failedPayment = items.find((p: any) => p.status === 'failed');
  const rawReason =
    failedPayment?.error_description ||
    failedPayment?.error_reason ||
    opts.fallbackFailure?.description ||
    opts.fallbackFailure?.reason ||
    '';

  if (failedPayment || rawReason) {
    const cleanReason = String(rawReason || 'Payment failed at Razorpay gateway.').trim().slice(0, 240);
    const isDomainMismatch = /website does not match registered website/i.test(cleanReason);
    const nextPaymentId = failedPayment?.id || opts.fallbackFailure?.paymentId || orderRow.razorpay_payment_id || null;

    const { data: updatedRow } = await sb
      .from('recharge_orders')
      .update({
        status: 'failed',
        failure_reason: cleanReason,
        ...(nextPaymentId ? { razorpay_payment_id: nextPaymentId } : {}),
      })
      .eq('id', orderRow.id)
      .neq('status', 'paid')
      .select('*')
      .maybeSingle();

    return {
      ok: false,
      status: 400,
      paymentStatus: 'failed',
      code: isDomainMismatch ? 'RAZORPAY_DOMAIN_MISMATCH' : 'RAZORPAY_PAYMENT_FAILED',
      isDomainMismatch,
      message: isDomainMismatch
        ? 'Razorpay blocked this payment because this website domain is not whitelisted in your Razorpay Dashboard (Website / App Details).'
        : cleanReason,
      reason: cleanReason,
      recharge: serializeRechargeOrder(updatedRow || { ...orderRow, status: 'failed', failure_reason: cleanReason }),
    };
  }

  return {
    ok: false,
    status: 400,
    paymentStatus: items[0]?.status || 'created',
    message: 'No completed or captured Razorpay payment was found for this order yet.',
    recharge: serializeRechargeOrder(orderRow),
  };
}
