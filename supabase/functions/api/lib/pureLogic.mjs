export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const OWNER_UNRESTRICTED_MOBILE = '9770850156';

export const BUSINESS_RULES = {
  RECHARGE: {
    MIN_AMOUNT: 250,
    MAX_AMOUNT: 500000,
    CURRENCY: 'INR',
    FEE_PERCENT: 0,
    GST_ON_FEE_PERCENT: 0,
    QUICK_AMOUNTS: [250, 399, 599, 999, 1999, 4999],
  },
  SIGNUP_BONUS: {
    ENABLED: true,
    AMOUNT: 50,
    WITHDRAWABLE: false,
    USAGE_RESTRICTION:
      'Promotional ₹50 signup bonus is credited to your bonus ledger and excluded from cash withdrawal unless authorized.',
  },
  WITHDRAWAL: {
    MIN_AMOUNT: 200,
    MAX_AMOUNT: 100000,
    FEE_PERCENT: 0,
    ESTIMATED_PAYOUT_WINDOW: '1–3 hrs',
  },
  REFERRAL: {
    COMMISSION_MODE: 'flat_deposit',
    FLAT_COMMISSION_AMOUNT: 15,
    LEVEL_RATES: { 1: 10, 2: 5, 3: 2 },
    REQUIRED_TARGET: 5,
    ENFORCE_FOR_WITHDRAWAL: true,
    REQUIRE_FIRST_PLAN_COMPLETION: true,
    REQUIRE_ADMIN_APPROVAL: false,
    ELIGIBLE_PLAN_MIN_AMOUNT: 199,
    TRIGGER_EVENT: 'verified_deposit',
    DISCLOSURE:
      'Refer unlimited friends to earn ₹15 per verified referral deposit. Once your first property plan completes its duration, 5 verified referral deposits unlock bank withdrawals.',
  },
  SCRATCH_CARD: {
    WELCOME_BONUS: 25,
    MILESTONE_BONUS: 50,
    DAILY_SCHEDULE_DAYS: 10,
    DAILY_REWARD_TIERS: [2, 3, 5, 7, 9, 11, 13, 15, 18, 20],
    EXPIRY_DAYS: 7,
  },
  INVESTMENT: {
    YIELD_DISCLAIMER:
      'Projected returns depend on property lease performance and configured plan terms. Past distributions do not guarantee future returns.',
  },
};

export function normalizeMobileNumber(raw = '') {
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function isValidMobileNumber(digits) {
  return /^[6-9]\d{9}$/.test(String(digits || ''));
}

export function maskMobileNumber(mobile = '') {
  const m = String(mobile || '');
  if (m.length < 7) return m;
  return `+91 ${m.slice(0, 3)}****${m.slice(-3)}`;
}

export function normalizeUtr(raw = '') {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

export function isValidUtrNumber(raw = '') {
  const norm = normalizeUtr(raw);
  return /^[A-Z0-9]{6,35}$/.test(norm);
}

export function isValidUpiId(raw = '') {
  const clean = String(raw || '').trim();
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(clean);
}

export function buildUpiDeepLinks({
  upiId = '',
  accountHolder = '',
  amount = 0,
  transactionNote = '',
  transactionRef = '',
}) {
  const pa = String(upiId || '').trim();
  if (!pa) {
    return { standard: '', gpay: '', phonepe: '', paytm: '', bhim: '' };
  }
  const pn = String(accountHolder || 'Merchant').trim().slice(0, 60);
  const am = Math.max(0, Number(amount || 0)).toFixed(2);
  const queryParts = [
    `pa=${encodeURIComponent(pa)}`,
    `pn=${encodeURIComponent(pn)}`,
    `am=${encodeURIComponent(am)}`,
    'cu=INR',
  ];
  if (transactionRef) {
    queryParts.push(`tr=${encodeURIComponent(String(transactionRef).trim().slice(0, 35))}`);
  }
  if (transactionNote) {
    queryParts.push(`tn=${encodeURIComponent(String(transactionNote).trim().slice(0, 60))}`);
  }
  const qs = queryParts.join('&');
  return {
    standard: `upi://pay?${qs}`,
    gpay: `tez://upi/pay?${qs}`,
    phonepe: `phonepe://pay?${qs}`,
    paytm: `paytmmp://pay?${qs}`,
    bhim: `bhim://upi/pay?${qs}`,
  };
}

export function computeAnalyticsDateRange({
  preset = 'all',
  from = '',
  to = '',
  now = new Date(),
} = {}) {
  const IST_OFFSET_MS = 330 * 60 * 1000;
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();
  const d = istNow.getUTCDate();
  const todayStartMs = Date.UTC(y, m, d) - IST_OFFSET_MS;
  const dayMs = 24 * 60 * 60 * 1000;

  const parseIstDay = (dateStr, endOfDay = false) => {
    const match = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const baseMs = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) - IST_OFFSET_MS;
    return new Date(endOfDay ? baseMs + dayMs - 1 : baseMs).toISOString();
  };

  if (preset === 'today') {
    return {
      fromIso: new Date(todayStartMs).toISOString(),
      toIso: new Date(todayStartMs + dayMs - 1).toISOString(),
    };
  }
  if (preset === 'yesterday') {
    return {
      fromIso: new Date(todayStartMs - dayMs).toISOString(),
      toIso: new Date(todayStartMs - 1).toISOString(),
    };
  }
  if (preset === '7d') {
    return {
      fromIso: new Date(todayStartMs - 6 * dayMs).toISOString(),
      toIso: new Date(todayStartMs + dayMs - 1).toISOString(),
    };
  }
  if (preset === '30d') {
    return {
      fromIso: new Date(todayStartMs - 29 * dayMs).toISOString(),
      toIso: new Date(todayStartMs + dayMs - 1).toISOString(),
    };
  }
  if (preset === 'this_month') {
    const monthStartMs = Date.UTC(y, m, 1) - IST_OFFSET_MS;
    return {
      fromIso: new Date(monthStartMs).toISOString(),
      toIso: new Date(todayStartMs + dayMs - 1).toISOString(),
    };
  }
  if (preset === 'custom') {
    return {
      fromIso: parseIstDay(from, false),
      toIso: parseIstDay(to, true),
    };
  }
  return { fromIso: null, toIso: null };
}

export function resolveUserRechargeRules(user, platformMinDeposit = BUSINESS_RULES.RECHARGE.MIN_AMOUNT) {
  const parsedPlatformMin = Number(platformMinDeposit);
  const normalizedPlatformMin =
    Number.isFinite(parsedPlatformMin) && parsedPlatformMin > 0
      ? Math.max(1, Math.round(parsedPlatformMin))
      : BUSINESS_RULES.RECHARGE.MIN_AMOUNT;

  const mobile = normalizeMobileNumber(user?.mobile_number ?? user?.mobileNumber ?? '');
  const dbAllowed = user?.unrestricted_deposit ?? user?.unrestrictedDeposit;
  const isOwnerAccount = mobile === OWNER_UNRESTRICTED_MOBILE && dbAllowed === true;

  if (isOwnerAccount) {
    const customMin = Number(user?.custom_min_deposit ?? user?.customMinDeposit ?? 1);
    const minAmount = Number.isFinite(customMin) && customMin >= 1 ? Math.round(customMin) : 1;
    return {
      isUnrestrictedDeposit: true,
      minAmount,
      maxAmount: null,
      quickAmounts: [1, 10, 50, 100, 500, 1999],
    };
  }

  return {
    isUnrestrictedDeposit: false,
    minAmount: normalizedPlatformMin,
    maxAmount: BUSINESS_RULES.RECHARGE.MAX_AMOUNT,
    quickAmounts: [...BUSINESS_RULES.RECHARGE.QUICK_AMOUNTS],
  };
}

export function maskAccountNumber(acc = '') {
  const str = String(acc || '');
  const last4 = str.slice(-4);
  return {
    masked: `${'*'.repeat(Math.max(4, str.length - 4))}${last4}`,
    last4,
  };
}

/**
 * Gross-up calculation so after Razorpay deducts 2% fee on gross payment
 * plus 18% GST on that fee, the net settlement equals `baseAmount`.
 */
export function calculateRechargeFees(baseAmount, feePercent = 2, gstPercent = 18) {
  const effectiveRate = (feePercent / 100) * (1 + gstPercent / 100);

  const basePaise = Math.round(Number(baseAmount) * 100);
  if (basePaise <= 0 || effectiveRate <= 0) {
    return {
      amount: basePaise / 100,
      feePercent,
      gstPercent,
      transactionFee: 0,
      gstAmount: 0,
      totalFee: 0,
      payableAmount: basePaise / 100,
      payablePaise: basePaise,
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

  const netPaise = payablePaise - totalFeeP;
  return {
    amount: basePaise / 100,
    feePercent,
    gstPercent,
    transactionFee: feeP / 100,
    gstAmount: gstP / 100,
    totalFee: totalFeeP / 100,
    payableAmount: payablePaise / 100,
    payablePaise,
    netSettlementAmount: netPaise / 100,
  };
}

/**
 * Verifies Razorpay HMAC-SHA256 payment signature using Web Crypto subtle API
 * (works identically in Deno Edge Functions and Node.js >= 20).
 */
export async function verifyRazorpaySignature({ orderId, paymentId, signature, secret }) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(`${orderId}|${paymentId}`));
  const expectedHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const received = String(signature);
  if (expectedHex.length !== received.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedHex.length; i += 1) {
    diff |= expectedHex.charCodeAt(i) ^ received.charCodeAt(i);
  }
  return diff === 0;
}

export function computeYieldState(investment, now = new Date()) {
  const snap = investment.planSnapshot || investment.plan_snapshot || {};
  const durationDays = Number(snap.durationDays ?? 1);
  const dailyReturn = Number(snap.expectedDailyReturn ?? 0);
  const expectedTotal = Number(snap.expectedTotalReturn ?? dailyReturn * durationDays);
  const startDate = investment.startDate ?? investment.start_date;
  const maturityDate = investment.maturityDate ?? investment.maturity_date;
  const startMs = new Date(startDate).getTime();
  const maturityMs = maturityDate ? new Date(maturityDate).getTime() : startMs + durationDays * MS_PER_DAY;
  const elapsedDays = Math.max(
    0,
    Math.min(durationDays, Math.floor((now.getTime() - startMs) / MS_PER_DAY))
  );
  const isMaturedByTime = now.getTime() >= maturityMs || elapsedDays >= durationDays;
  const daysCredited = Number(investment.daysCredited ?? investment.days_credited ?? 0);
  const alreadyCredited = Number(
    investment.totalYieldCredited ?? investment.total_yield_credited ?? daysCredited * dailyReturn
  );
  const accruedAmount = isMaturedByTime
    ? expectedTotal
    : Math.min(expectedTotal, elapsedDays * dailyReturn);

  const claimableDays = isMaturedByTime ? Math.max(0, durationDays - daysCredited) : 0;
  const claimableAmount = claimableDays > 0 ? Math.max(0, expectedTotal - alreadyCredited) : 0;

  return {
    elapsedDays,
    durationDays,
    daysCredited,
    claimableDays,
    claimableAmount,
    accruedAmount,
    expectedTotal,
    isMaturedByTime,
  };
}

const LEGACY_DAILY_TIERS = [10, 15, 20, 25, 30, 40, 50];

export function isLegacyDefaultTiers(tiers) {
  return (
    Array.isArray(tiers) &&
    tiers.length === LEGACY_DAILY_TIERS.length &&
    tiers.every((val, idx) => Number(val) === LEGACY_DAILY_TIERS[idx])
  );
}

export function resolveDailyScheduleTiers(rawTiers) {
  const defaultTiers = BUSINESS_RULES.SCRATCH_CARD.DAILY_REWARD_TIERS;
  if (!Array.isArray(rawTiers) || rawTiers.length === 0 || isLegacyDefaultTiers(rawTiers)) {
    return [...defaultTiers];
  }
  const cleaned = rawTiers.map(Number).filter((n) => Number.isFinite(n) && n >= 0);
  return cleaned.length > 0 ? cleaned : [...defaultTiers];
}

export function buildDailyScheduleState(schedule, dailyCards, dailyIssuedToday) {
  const totalDays = schedule.length;
  const totalDailyClaimed = dailyCards.length;
  const mod = totalDailyClaimed % totalDays;
  const completedDays =
    totalDailyClaimed === 0 ? 0 : mod === 0 ? (dailyIssuedToday ? totalDays : 0) : mod;
  const nextDay = dailyIssuedToday ? null : completedDays < totalDays ? completedDays + 1 : 1;
  const currentCycleCards = completedDays > 0 ? dailyCards.slice(-completedDays) : [];

  const days = schedule.map((_, idx) => {
    const day = idx + 1;
    const cardForDay = currentCycleCards[idx] || null;
    if (cardForDay) {
      const scratched = Boolean(cardForDay.isScratched ?? cardForDay.is_scratched);
      const reward = Number(cardForDay.rewardAmount ?? cardForDay.reward_amount ?? 0);
      return {
        day,
        status: scratched ? 'scratched' : 'unscratched',
        rewardAmount: scratched ? reward : null,
        isFinalDay: day === totalDays,
      };
    }

    const status = !dailyIssuedToday && day === nextDay ? 'ready' : 'locked';
    return {
      day,
      status,
      rewardAmount: null,
      isFinalDay: day === totalDays,
    };
  });

  return {
    totalDays,
    completedDays,
    nextDay,
    totalClaimedCount: totalDailyClaimed,
    days,
  };
}
