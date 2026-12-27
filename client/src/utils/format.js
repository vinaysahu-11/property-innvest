export function formatINR(amount = 0, decimals = 0) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function maskMobile(mobile = '') {
  const str = String(mobile);
  if (str.length < 7) return str;
  return `+91 ${str.slice(0, 3)}****${str.slice(-3)}`;
}

export function extractApiError(err, fallback = 'Something went wrong. Please try again.') {
  const serverMessage = err?.response?.data?.message;
  if (
    typeof serverMessage === 'string' &&
    serverMessage.trim() &&
    !/request failed with status code|axioserror|econnrefused|etimedout/i.test(serverMessage)
  ) {
    return serverMessage.trim();
  }
  if (!err?.response) {
    return 'Unable to connect right now. Please check your internet connection and try again.';
  }
  if (err.response.status === 401) {
    return fallback;
  }
  if (err.response.status >= 500) {
    return 'We are experiencing a temporary issue. Please try again in a moment.';
  }
  return fallback;
}

export function calculateRechargeFees(baseAmount, feePercent = 2, gstPercent = 18) {
  const basePaise = Math.max(0, Math.round((Number(baseAmount) || 0) * 100));
  const effectiveRate = (feePercent / 100) * (1 + gstPercent / 100);

  if (basePaise <= 0 || effectiveRate <= 0) {
    return {
      amount: basePaise / 100,
      transactionFee: 0,
      gstAmount: 0,
      totalFee: 0,
      payableAmount: basePaise / 100,
      netSettlementAmount: basePaise / 100,
    };
  }

  let payablePaise = Math.ceil(basePaise / (1 - effectiveRate));
  const computeDeductions = (grossP) => {
    const feeP = Math.round((grossP * feePercent) / 100);
    const gstP = Math.round((feeP * gstPercent) / 100);
    return { feeP, gstP, totalFeeP: feeP + gstP };
  };

  let { feeP, gstP, totalFeeP } = computeDeductions(payablePaise);
  while (payablePaise - totalFeeP < basePaise) {
    payablePaise += 1;
    ({ feeP, gstP, totalFeeP } = computeDeductions(payablePaise));
  }

  return {
    amount: basePaise / 100,
    transactionFee: feeP / 100,
    gstAmount: gstP / 100,
    totalFee: totalFeeP / 100,
    payableAmount: payablePaise / 100,
    netSettlementAmount: (payablePaise - totalFeeP) / 100,
  };
}
