import { getSupabaseAdmin } from './db.ts';
import { BUSINESS_RULES } from './pureLogic.mjs';

export async function getPlatformRules() {
  const sb = getSupabaseAdmin();
  const { data: cfg } = await sb
    .from('platform_configs')
    .select('*')
    .eq('key', 'default')
    .maybeSingle();

  const sbSet = cfg?.signup_bonus_settings || {};
  const refTarget = cfg?.referral_target_settings || {};
  const commSet = cfg?.commission_settings || {};
  const rates = cfg?.referral_rates || {};
  const scratchSet = cfg?.scratch_card_settings || {};

  return {
    raw: cfg || null,
    signupBonus: {
      enabled: sbSet.enabled ?? BUSINESS_RULES.SIGNUP_BONUS.ENABLED,
      amount: sbSet.amount ?? BUSINESS_RULES.SIGNUP_BONUS.AMOUNT,
      withdrawable: sbSet.withdrawable ?? BUSINESS_RULES.SIGNUP_BONUS.WITHDRAWABLE,
      usageRestrictionNote:
        sbSet.usageRestrictionNote || BUSINESS_RULES.SIGNUP_BONUS.USAGE_RESTRICTION,
    },
    minDepositAmount: cfg?.min_deposit_amount ?? BUSINESS_RULES.RECHARGE.MIN_AMOUNT,
    referralTarget: {
      requiredReferrals: refTarget.requiredReferrals ?? BUSINESS_RULES.REFERRAL.REQUIRED_TARGET,
      enforceForWithdrawal:
        refTarget.enforceForWithdrawal ?? BUSINESS_RULES.REFERRAL.ENFORCE_FOR_WITHDRAWAL,
      requireFirstPlanCompletion:
        refTarget.requireFirstPlanCompletion ??
        BUSINESS_RULES.REFERRAL.REQUIRE_FIRST_PLAN_COMPLETION,
    },
    commissionSettings: {
      mode: commSet.mode ?? BUSINESS_RULES.REFERRAL.COMMISSION_MODE,
      flatCommissionAmount:
        commSet.flatCommissionAmount ?? BUSINESS_RULES.REFERRAL.FLAT_COMMISSION_AMOUNT,
      requireAdminApproval:
        commSet.requireAdminApproval ?? BUSINESS_RULES.REFERRAL.REQUIRE_ADMIN_APPROVAL,
      eligiblePlanMinAmount:
        commSet.eligiblePlanMinAmount ?? BUSINESS_RULES.REFERRAL.ELIGIBLE_PLAN_MIN_AMOUNT,
    },
    referralRates: {
      1: rates.level1 ?? BUSINESS_RULES.REFERRAL.LEVEL_RATES[1],
      2: rates.level2 ?? BUSINESS_RULES.REFERRAL.LEVEL_RATES[2],
      3: rates.level3 ?? BUSINESS_RULES.REFERRAL.LEVEL_RATES[3],
    },
    scratchCardSettings: {
      welcomeBonus: scratchSet.welcomeBonus ?? BUSINESS_RULES.SCRATCH_CARD.WELCOME_BONUS,
      milestoneBonus: scratchSet.milestoneBonus ?? BUSINESS_RULES.SCRATCH_CARD.MILESTONE_BONUS,
      expiryDays: scratchSet.expiryDays ?? BUSINESS_RULES.SCRATCH_CARD.EXPIRY_DAYS,
      dailyRewardTiers:
        scratchSet.dailyRewardTiers ?? BUSINESS_RULES.SCRATCH_CARD.DAILY_REWARD_TIERS,
    },
    referralDisclosure: cfg?.referral_disclosure || BUSINESS_RULES.REFERRAL.DISCLOSURE,
  };
}

export async function settleMaturedInvestmentsForUser(userId: number) {
  const sb = getSupabaseAdmin();
  const nowIso = new Date().toISOString();
  const { data: candidates } = await sb
    .from('investments')
    .select('id')
    .eq('user_id', userId)
    .eq('status', 'active')
    .lte('maturity_date', nowIso);

  let settledCount = 0;
  let totalCredited = 0;
  for (const row of candidates || []) {
    const { data: res, error } = await sb.rpc('rpc_settle_matured_investment', {
      p_user_id: userId,
      p_investment_id: row.id,
    });
    if (!error && res?.ok && Number(res.creditedAmount || 0) > 0) {
      settledCount += 1;
      totalCredited += Number(res.creditedAmount);
    }
  }
  return { settledCount, totalCredited };
}

export async function computeWithdrawalEligibility(user: Record<string, any>, rulesOverride?: any) {
  const rules = rulesOverride || (await getPlatformRules());
  const sb = getSupabaseAdmin();
  const userId = Number(user.id);
  const nowIso = new Date().toISOString();

  const [refRes, commRes, invRes, activeInvRes] = await Promise.all([
    sb.from('referrals').select('status').eq('referrer_id', userId),
    sb
      .from('commissions')
      .select('status, commission_amount')
      .eq('beneficiary_user_id', userId)
      .in('status', ['pending', 'approved']),
    sb
      .from('investments')
      .select('start_date, maturity_date, matured_at, status, plan_snapshot')
      .eq('user_id', userId)
      .or(`status.eq.matured,and(status.eq.active,maturity_date.lte.${nowIso})`)
      .order('maturity_date', { ascending: true })
      .limit(1)
      .maybeSingle(),
    sb
      .from('investments')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('status', 'active'),
  ]);

  let registeredCount = 0;
  let qualifiedCount = 0;
  for (const r of refRes.data || []) {
    registeredCount += 1;
    if (r.status === 'qualified') qualifiedCount += 1;
  }

  let pendingCommissionAggTotal = 0;
  let approvedCommissionAggTotal = 0;
  for (const c of commRes.data || []) {
    const amt = Number(c.commission_amount || 0);
    if (c.status === 'pending') pendingCommissionAggTotal += amt;
    else if (c.status === 'approved') approvedCommissionAggTotal += amt;
  }

  const successfulReferrals = Math.max(Number(user.successful_referrals_count || 0), qualifiedCount);
  const requiredReferrals =
    user.referral_target_override !== null && user.referral_target_override !== undefined
      ? Number(user.referral_target_override)
      : Number(rules.referralTarget.requiredReferrals);

  const completedInv = invRes.data || null;
  const hasCompletedFirstPlan = Boolean(completedInv);
  const firstPlanCompletedAt = completedInv
    ? completedInv.matured_at || completedInv.maturity_date || null
    : null;

  const bonusBalance = Number(user.bonus_balance || 0);
  const walletBalance = Number(user.wallet_balance || 0);
  const clearedCommissionTotal = Math.max(
    Number(user.total_referral_commission || 0),
    approvedCommissionAggTotal
  );
  const clearedCommissionBalance = Math.max(0, Number(user.cleared_commission_balance || 0));
  const pendingCommissionBalance = Math.max(
    Number(user.pending_commission_balance || 0),
    pendingCommissionAggTotal
  );

  const allowBonusWithdrawal = Boolean(rules.signupBonus.withdrawable);
  const authorizedBonusAmount = allowBonusWithdrawal ? bonusBalance : 0;
  const withdrawableBalance = Math.max(0, walletBalance + authorizedBonusAmount);

  const isSpecialAccount = Boolean(user.is_special_account);
  const enforceTarget = !isSpecialAccount && Boolean(rules.referralTarget.enforceForWithdrawal);
  const requireFirstPlanCompletion = Boolean(rules.referralTarget.requireFirstPlanCompletion);
  const hasExplicitZeroOverride =
    user.referral_target_override !== null &&
    user.referral_target_override !== undefined &&
    Number(user.referral_target_override) === 0;
  const firstPlanCheckMet =
    isSpecialAccount ||
    !enforceTarget ||
    !requireFirstPlanCompletion ||
    hasExplicitZeroOverride ||
    hasCompletedFirstPlan;
  const referralTargetActive = Boolean(
    !isSpecialAccount &&
      enforceTarget &&
      requiredReferrals > 0 &&
      (!requireFirstPlanCompletion || hasCompletedFirstPlan)
  );
  const referralTargetMet =
    isSpecialAccount || !referralTargetActive || successfulReferrals >= requiredReferrals;

  const hasApprovedCommission =
    clearedCommissionTotal > 0 ||
    clearedCommissionBalance > 0 ||
    !rules.commissionSettings.requireAdminApproval;
  const clearedCommissionCheckMet =
    isSpecialAccount ||
    !referralTargetActive ||
    hasApprovedCommission ||
    Number(user.total_earnings || 0) > 0;

  const minWithdrawal = BUSINESS_RULES.WITHDRAWAL.MIN_AMOUNT;
  const minBalanceMet = withdrawableBalance >= minWithdrawal;

  const reasons: string[] = [];
  if (!firstPlanCheckMet) {
    reasons.push(
      `Make a deposit (min ₹${rules.minDepositAmount.toLocaleString('en-IN')}) and complete your first property plan cycle before requesting a withdrawal.`
    );
  }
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
    eligible: firstPlanCheckMet && referralTargetMet && clearedCommissionCheckMet && minBalanceMet,
    isSpecialAccount,
    firstPlanCheckMet,
    hasCompletedFirstPlan,
    firstPlanCompletedAt,
    hasActiveInvestment: Number(activeInvRes.count || 0) > 0,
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
    maxWithdrawal: BUSINESS_RULES.WITHDRAWAL.MAX_AMOUNT,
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
