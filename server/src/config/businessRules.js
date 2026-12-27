/**
 * Centralized, configurable business rules for investments, wallet limits,
 * Razorpay deposits, withdrawals, referrals, and promotional scratch cards.
 */
module.exports = {
  RECHARGE: {
    MIN_AMOUNT: 250,
    MAX_AMOUNT: 500000,
    CURRENCY: 'INR',
    FEE_PERCENT: 2,
    GST_ON_FEE_PERCENT: 18,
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
    // Flat ₹15 commission per verified referral deposit (unlimited referrals);
    // 5-referral withdrawal target activates after first product tenure completes.
    COMMISSION_MODE: 'flat_deposit',
    FLAT_COMMISSION_AMOUNT: 15,
    LEVEL_RATES: {
      1: 10,
      2: 5,
      3: 2,
    },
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
    // Days 1-9 stay strictly under ₹20; Day 10 (last day) awards ₹20
    DAILY_REWARD_TIERS: [2, 3, 5, 7, 9, 11, 13, 15, 18, 20],
    EXPIRY_DAYS: 7,
  },
  INVESTMENT: {
    YIELD_DISCLAIMER:
      'Projected returns depend on property lease performance and configured plan terms. Past distributions do not guarantee future returns.',
  },
};
