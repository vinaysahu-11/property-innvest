const PlatformConfig = require('../models/PlatformConfig');
const Referral = require('../models/Referral');
const Commission = require('../models/Commission');
const Investment = require('../models/Investment');
const businessRules = require('../config/businessRules');
const memoryCache = require('./memoryCache');

/**
 * Fetches unified platform rules from PlatformConfig with short-TTL in-memory cache
 * and safe fallback defaults.
 */
async function getPlatformRules() {
  const { value } = await memoryCache.getOrSet('platformRules:default', 30000, async () => {
    const cfg = await PlatformConfig.findOne({ key: 'default' }).lean();

    const signupBonus = {
      enabled: cfg?.signupBonusSettings?.enabled ?? businessRules.SIGNUP_BONUS.ENABLED,
      amount: cfg?.signupBonusSettings?.amount ?? businessRules.SIGNUP_BONUS.AMOUNT,
      withdrawable: cfg?.signupBonusSettings?.withdrawable ?? businessRules.SIGNUP_BONUS.WITHDRAWABLE,
      usageRestrictionNote:
        cfg?.signupBonusSettings?.usageRestrictionNote || businessRules.SIGNUP_BONUS.USAGE_RESTRICTION,
    };

    const minDepositAmount = cfg?.minDepositAmount ?? businessRules.RECHARGE.MIN_AMOUNT;

    const referralTarget = {
      requiredReferrals:
        cfg?.referralTargetSettings?.requiredReferrals ?? businessRules.REFERRAL.REQUIRED_TARGET,
      enforceForWithdrawal:
        cfg?.referralTargetSettings?.enforceForWithdrawal ?? businessRules.REFERRAL.ENFORCE_FOR_WITHDRAWAL,
      requireFirstPlanCompletion:
        cfg?.referralTargetSettings?.requireFirstPlanCompletion ??
        businessRules.REFERRAL.REQUIRE_FIRST_PLAN_COMPLETION,
    };

    const commissionSettings = {
      mode: cfg?.commissionSettings?.mode ?? businessRules.REFERRAL.COMMISSION_MODE,
      flatCommissionAmount:
        cfg?.commissionSettings?.flatCommissionAmount ?? businessRules.REFERRAL.FLAT_COMMISSION_AMOUNT,
      requireAdminApproval:
        cfg?.commissionSettings?.requireAdminApproval ?? businessRules.REFERRAL.REQUIRE_ADMIN_APPROVAL,
      eligiblePlanMinAmount:
        cfg?.commissionSettings?.eligiblePlanMinAmount ?? businessRules.REFERRAL.ELIGIBLE_PLAN_MIN_AMOUNT,
    };

    const referralRates = {
      1: cfg?.referralRates?.level1 ?? businessRules.REFERRAL.LEVEL_RATES[1],
      2: cfg?.referralRates?.level2 ?? businessRules.REFERRAL.LEVEL_RATES[2],
      3: cfg?.referralRates?.level3 ?? businessRules.REFERRAL.LEVEL_RATES[3],
    };

    return {
      signupBonus,
      minDepositAmount,
      referralTarget,
      commissionSettings,
      referralRates,
      referralDisclosure: cfg?.referralDisclosure || businessRules.REFERRAL.DISCLOSURE,
    };
  });
  return value;
}

/**
 * Evaluates full server-side withdrawal eligibility for a user.
 * Referral target only activates after the user's first product tenure completes.
 */
async function computeWithdrawalEligibility(user, rulesOverride = null) {
  const rules = rulesOverride || (await getPlatformRules());
  const now = new Date();

  const [referralAgg, commissionAgg, completedInv, anyActiveInv] = await Promise.all([
    Referral.aggregate([
      { $match: { referrerId: user._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Commission.aggregate([
      { $match: { beneficiaryUserId: user._id, status: { $in: ['pending', 'approved'] } } },
      { $group: { _id: '$status', total: { $sum: '$commissionAmount' }, count: { $sum: 1 } } },
    ]),
    Investment.findOne({
      userId: user._id,
      $or: [{ status: 'matured' }, { status: 'active', maturityDate: { $lte: now } }],
    })
      .sort({ maturityDate: 1, maturedAt: 1, createdAt: 1 })
      .select('startDate maturityDate maturedAt status planSnapshot.name')
      .lean(),
    Investment.exists({ userId: user._id, status: 'active' }),
  ]);

  let qualifiedCount = 0;
  let registeredCount = 0;
  for (const row of referralAgg) {
    registeredCount += row.count;
    if (row._id === 'qualified') qualifiedCount = row.count;
  }

  let pendingCommissionAggTotal = 0;
  let approvedCommissionAggTotal = 0;
  for (const row of commissionAgg) {
    if (row._id === 'pending') pendingCommissionAggTotal = row.total;
    else if (row._id === 'approved') approvedCommissionAggTotal = row.total;
  }

  const successfulReferrals = Math.max(user.successfulReferralsCount || 0, qualifiedCount);
  const requiredReferrals =
    user.referralTargetOverride !== null && user.referralTargetOverride !== undefined
      ? Number(user.referralTargetOverride)
      : rules.referralTarget.requiredReferrals;

  const hasCompletedFirstPlan = Boolean(completedInv);
  const firstPlanCompletedAt = completedInv
    ? completedInv.maturedAt || completedInv.maturityDate || null
    : null;

  const bonusBalance = Number(user.bonusBalance || 0);
  const walletBalance = Number(user.walletBalance || 0);
  const clearedCommissionTotal = Math.max(
    Number(user.totalReferralCommission || 0),
    approvedCommissionAggTotal
  );
  const clearedCommissionBalance = Math.max(0, Number(user.clearedCommissionBalance || 0));
  const pendingCommissionBalance = Math.max(
    Number(user.pendingCommissionBalance || 0),
    pendingCommissionAggTotal
  );

  const allowBonusWithdrawal = Boolean(rules.signupBonus.withdrawable);
  const authorizedBonusAmount = allowBonusWithdrawal ? bonusBalance : 0;
  const withdrawableBalance = Math.max(0, walletBalance + authorizedBonusAmount);

  const enforceTarget = Boolean(rules.referralTarget.enforceForWithdrawal);
  const requireFirstPlanCompletion = Boolean(rules.referralTarget.requireFirstPlanCompletion);
  const referralTargetActive = Boolean(
    enforceTarget && requiredReferrals > 0 && (!requireFirstPlanCompletion || hasCompletedFirstPlan)
  );
  const referralTargetMet = !referralTargetActive || successfulReferrals >= requiredReferrals;

  const hasApprovedCommission =
    clearedCommissionTotal > 0 ||
    clearedCommissionBalance > 0 ||
    !rules.commissionSettings.requireAdminApproval;
  const clearedCommissionCheckMet =
    !referralTargetActive || hasApprovedCommission || Number(user.totalEarnings || 0) > 0;

  const minWithdrawal = businessRules.WITHDRAWAL.MIN_AMOUNT;
  const minBalanceMet = withdrawableBalance >= minWithdrawal;

  const reasons = [];
  if (!referralTargetMet) {
    reasons.push(
      `Complete ${requiredReferrals} verified referral deposits (${successfulReferrals}/${requiredReferrals} completed).`
    );
  }
  if (!clearedCommissionCheckMet) {
    reasons.push('Wait for admin approval on at least one referral commission before withdrawing.');
  }
  if (!minBalanceMet) {
    reasons.push(
      `Withdrawable balance (excluding ₹${bonusBalance.toLocaleString('en-IN')} locked bonus) must be at least ₹${minWithdrawal.toLocaleString('en-IN')}.`
    );
  }

  return {
    eligible: referralTargetMet && clearedCommissionCheckMet && minBalanceMet,
    hasCompletedFirstPlan,
    firstPlanCompletedAt,
    hasActiveInvestment: Boolean(anyActiveInv),
    referralTargetActive,
    requireFirstPlanCompletion,
    successfulReferrals,
    totalReferredUsers: registeredCount,
    requiredReferrals,
    enforceForWithdrawal: enforceTarget,
    referralTargetMet,
    clearedCommissionCheckMet,
    minBalanceMet,
    minWithdrawal,
    maxWithdrawal: businessRules.WITHDRAWAL.MAX_AMOUNT,
    walletBalance,
    bonusBalance,
    allowBonusWithdrawal,
    excludedBonusBalance: allowBonusWithdrawal ? 0 : bonusBalance,
    clearedCommissionBalance,
    clearedCommissionTotal,
    pendingCommissionBalance,
    withdrawableBalance,
    flatCommissionAmount: rules.commissionSettings.flatCommissionAmount,
    commissionMode: rules.commissionSettings.mode,
    unlimitedReferrals: true,
    reasons,
    signupBonusRestrictionNote: rules.signupBonus.usageRestrictionNote,
  };
}

module.exports = {
  getPlatformRules,
  computeWithdrawalEligibility,
};
