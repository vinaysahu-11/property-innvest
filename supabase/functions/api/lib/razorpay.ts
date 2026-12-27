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
