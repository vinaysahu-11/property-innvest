const User = require('../models/User');
const Referral = require('../models/Referral');
const Commission = require('../models/Commission');
const ReferralCommission = require('../models/ReferralCommission');
const Transaction = require('../models/Transaction');
const { getPlatformRules } = require('./eligibilityUtils');
const { maskMobileNumber } = require('./formatters');

async function getActiveReferralConfig() {
  const rules = await getPlatformRules();
  return {
    rates: rules.referralRates,
    disclosure: rules.referralDisclosure,
    referralTarget: rules.referralTarget,
    commissionSettings: rules.commissionSettings,
  };
}

/**
 * Credits a previously approved or auto-approved Commission record into the
 * beneficiary user's wallet and logs an immutable Transaction.
 */
async function creditApprovedCommission(commissionDoc) {
  const updatedBeneficiary = await User.findByIdAndUpdate(
    commissionDoc.beneficiaryUserId,
    {
      $inc: {
        walletBalance: commissionDoc.commissionAmount,
        clearedCommissionBalance: commissionDoc.commissionAmount,
        totalEarnings: commissionDoc.commissionAmount,
        totalReferralCommission: commissionDoc.commissionAmount,
      },
    },
    { new: true }
  );

  if (updatedBeneficiary) {
    const labelText = commissionDoc.ratePercent > 0
      ? `${commissionDoc.ratePercent}% commission from ${commissionDoc.referralName} (${commissionDoc.sourceMobileMasked}) on ${commissionDoc.planName}`
      : `₹${commissionDoc.commissionAmount} referral reward from ${commissionDoc.referralName} (${commissionDoc.sourceMobileMasked}) · ${commissionDoc.planName}`;

    await Transaction.create({
      userId: commissionDoc.beneficiaryUserId,
      type: 'referral_commission',
      direction: 'credit',
      amount: commissionDoc.commissionAmount,
      balanceAfter: updatedBeneficiary.walletBalance,
      status: 'completed',
      title:
        commissionDoc.ratePercent > 0
          ? `Level ${commissionDoc.level} Referral Commission`
          : 'Referral Deposit Commission',
      description: labelText,
      referenceId: String(commissionDoc._id),
      meta: {
        commissionId: commissionDoc._id,
        level: commissionDoc.level,
        ratePercent: commissionDoc.ratePercent,
        investmentId: commissionDoc.investmentId,
        depositId: commissionDoc.depositId,
        sourceUserId: commissionDoc.sourceUserId,
      },
    });
  }

  return updatedBeneficiary;
}

async function createAndSettleCommission({
  beneficiaryId,
  sourceUser,
  referralId = null,
  investmentId = null,
  depositId = null,
  planName,
  purchaseAmount,
  level = 1,
  ratePercent = 0,
  commissionAmount,
  requireAdminApproval = false,
}) {
  if (!commissionAmount || commissionAmount <= 0) return null;

  const initialStatus = requireAdminApproval ? 'pending' : 'approved';
  const mobileMasked = maskMobileNumber(sourceUser.mobileNumber);

  const commissionDoc = await Commission.create({
    beneficiaryUserId: beneficiaryId,
    sourceUserId: sourceUser._id,
    referralId,
    investmentId,
    depositId,
    referralName: sourceUser.fullName || 'Investor',
    sourceMobileMasked: mobileMasked,
    planName,
    purchaseAmount,
    level,
    ratePercent,
    commissionAmount,
    status: initialStatus,
    creditedAt: initialStatus === 'approved' ? new Date() : null,
  });

  if (investmentId) {
    try {
      await ReferralCommission.create({
        beneficiaryUserId: beneficiaryId,
        sourceUserId: sourceUser._id,
        sourceMobileMasked: mobileMasked,
        investmentId,
        level,
        ratePercent,
        baseAmount: purchaseAmount,
        commissionAmount,
        status: initialStatus === 'approved' ? 'credited' : 'pending',
      });
    } catch (legacyErr) {
      if (legacyErr.code !== 11000) {
        console.error('[Legacy ReferralCommission Sync Error]', legacyErr);
      }
    }
  }

  if (initialStatus === 'approved') {
    await creditApprovedCommission(commissionDoc);
  } else {
    await User.findByIdAndUpdate(beneficiaryId, {
      $inc: { pendingCommissionBalance: commissionAmount },
    });
  }

  return commissionDoc;
}

/**
 * Qualifies a direct referral and awards flat ₹15 (configured) commission ONCE
 * when the referred user completes their first verified deposit.
 * Supports unlimited referrals per user without upper cap.
 */
async function processReferralDepositCommission({ depositor, deposit }) {
  if (!depositor || !deposit) return null;
  const rules = await getPlatformRules();
  const minDeposit = Number(rules.minDepositAmount || 0);
  if (deposit.amount < minDeposit) {
    return null;
  }

  const referralDoc = await Referral.findOne({ referredUserId: depositor._id });
  if (
    !referralDoc ||
    referralDoc.status !== 'registered' ||
    String(referralDoc.referrerId) === String(depositor._id)
  ) {
    return null;
  }

  const transitioned = await Referral.findOneAndUpdate(
    { _id: referralDoc._id, status: 'registered' },
    {
      $set: {
        status: 'qualified',
        qualifyingDepositId: deposit._id,
        depositAmount: deposit.amount,
        purchaseAmount: deposit.amount,
        qualifyingPlanName: `Verified Deposit (₹${deposit.amount.toLocaleString('en-IN')})`,
        qualifiedAt: new Date(),
      },
    },
    { new: true }
  );

  if (!transitioned) {
    return null;
  }

  await User.findByIdAndUpdate(transitioned.referrerId, {
    $inc: { successfulReferralsCount: 1 },
  });

  if (rules.commissionSettings.mode !== 'flat_deposit') {
    return { referral: transitioned, commission: null };
  }

  const flatAmount = Math.max(0, Number(rules.commissionSettings.flatCommissionAmount ?? 15));
  let commission = null;
  try {
    commission = await createAndSettleCommission({
      beneficiaryId: transitioned.referrerId,
      sourceUser: depositor,
      referralId: transitioned._id,
      depositId: deposit._id,
      planName: `Verified Deposit (₹${deposit.amount.toLocaleString('en-IN')})`,
      purchaseAmount: deposit.amount,
      level: 1,
      ratePercent: 0,
      commissionAmount: flatAmount,
      requireAdminApproval: Boolean(rules.commissionSettings.requireAdminApproval),
    });
  } catch (err) {
    if (err.code !== 11000) {
      console.error('[Deposit Referral Commission Error]', err);
    }
  }

  return { referral: transitioned, commission };
}

/**
 * Legacy percentage-based investment commissions (only active when Admin configures
 * commissionMode = 'percentage'). In flat_deposit mode, qualification & ₹15 commission
 * occur on verified deposit instead.
 */
async function distributeReferralCommissions({ investor, investment }) {
  const rules = await getPlatformRules();
  if (rules.commissionSettings.mode !== 'percentage') {
    return [];
  }

  const eligibleMin = rules.commissionSettings.eligiblePlanMinAmount || 0;
  if (investment.investedAmount < eligibleMin) {
    return [];
  }

  let qualifiedReferral = await Referral.findOne({ referredUserId: investor._id });
  if (
    qualifiedReferral &&
    qualifiedReferral.status === 'registered' &&
    String(qualifiedReferral.referrerId) !== String(investor._id)
  ) {
    const transitioned = await Referral.findOneAndUpdate(
      { _id: qualifiedReferral._id, status: 'registered' },
      {
        $set: {
          status: 'qualified',
          qualifyingInvestmentId: investment._id,
          qualifyingPlanName: investment.planSnapshot?.name || '',
          purchaseAmount: investment.investedAmount,
          qualifiedAt: new Date(),
        },
      },
      { new: true }
    );
    if (transitioned) {
      qualifiedReferral = transitioned;
      await User.findByIdAndUpdate(transitioned.referrerId, {
        $inc: { successfulReferralsCount: 1 },
      });
    }
  }

  if (!investor.referralPath || investor.referralPath.length === 0) {
    return [];
  }

  const created = [];
  const rates = rules.referralRates;
  const requireAdminApproval = Boolean(rules.commissionSettings.requireAdminApproval);
  const maxLevels = Math.min(3, investor.referralPath.length);
  const seenBeneficiaries = new Set([String(investor._id)]);

  for (let idx = 0; idx < maxLevels; idx += 1) {
    const level = idx + 1;
    const ratePercent = rates[level];
    if (!ratePercent || ratePercent <= 0) continue;

    const beneficiaryId = investor.referralPath[idx];
    const beneficiaryKey = String(beneficiaryId);
    if (!beneficiaryId || seenBeneficiaries.has(beneficiaryKey)) continue;
    seenBeneficiaries.add(beneficiaryKey);

    const commissionAmount = Math.round((investment.investedAmount * ratePercent) / 100);
    if (commissionAmount <= 0) continue;

    try {
      const commissionDoc = await createAndSettleCommission({
        beneficiaryId,
        sourceUser: investor,
        referralId: level === 1 && qualifiedReferral ? qualifiedReferral._id : null,
        investmentId: investment._id,
        planName: investment.planSnapshot?.name || 'Property Plan',
        purchaseAmount: investment.investedAmount,
        level,
        ratePercent,
        commissionAmount,
        requireAdminApproval,
      });
      if (commissionDoc) created.push(commissionDoc);
    } catch (err) {
      if (err.code !== 11000) {
        console.error('[Referral Commission Error]', err);
      }
    }
  }

  return created;
}

module.exports = {
  distributeReferralCommissions,
  processReferralDepositCommission,
  getActiveReferralConfig,
  creditApprovedCommission,
};
