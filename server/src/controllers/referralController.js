const User = require('../models/User');
const Referral = require('../models/Referral');
const Commission = require('../models/Commission');
const { getPlatformRules, computeWithdrawalEligibility } = require('../utils/eligibilityUtils');
const { settleMaturedInvestmentsForUser } = require('../utils/yieldSettlement');
const { maskMobileNumber } = require('../utils/formatters');

exports.getReferralOverview = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const settled = await settleMaturedInvestmentsForUser(userId);
    const activeUser = settled.settledCount > 0 ? (await User.findById(userId)) || req.user : req.user;

    const [teamMembers, referralRecords, commissions, rules, eligibility] = await Promise.all([
      User.find({ referralPath: userId })
        .select('fullName mobileNumber totalInvested totalDeposited referralPath createdAt')
        .sort({ createdAt: -1 })
        .lean(),
      Referral.find({ referrerId: userId }).sort({ createdAt: -1 }).limit(100).lean(),
      Commission.find({ beneficiaryUserId: userId }).sort({ createdAt: -1 }).limit(100).lean(),
      getPlatformRules(),
      computeWithdrawalEligibility(activeUser),
    ]);

    const commissionBySourceUser = new Map();
    for (const c of commissions) {
      if (c.status === 'rejected') continue;
      const key = String(c.sourceUserId);
      commissionBySourceUser.set(key, (commissionBySourceUser.get(key) || 0) + c.commissionAmount);
    }

    const levels = { 1: [], 2: [], 3: [] };
    let teamVolume = 0;

    for (const member of teamMembers) {
      const pathIdx = (member.referralPath || []).findIndex((id) => String(id) === String(userId));
      const level = pathIdx + 1;
      if (level >= 1 && level <= 3) {
        teamVolume += member.totalInvested || 0;
        levels[level].push({
          id: member._id,
          fullName: member.fullName,
          maskedMobile: maskMobileNumber(member.mobileNumber),
          totalInvested: member.totalInvested || 0,
          totalDeposited: member.totalDeposited || 0,
          commissionEarnedFromMember: commissionBySourceUser.get(String(member._id)) || 0,
          joinedAt: member.createdAt,
        });
      }
    }

    return res.json({
      success: true,
      referral: {
        referralCode: req.user.referralCode,
        totalPartners: Math.max(levels[1].length + levels[2].length + levels[3].length, referralRecords.length),
        directReferralsCount: referralRecords.length,
        successfulReferrals: eligibility.successfulReferrals,
        requiredReferrals: eligibility.requiredReferrals,
        hasCompletedFirstPlan: eligibility.hasCompletedFirstPlan,
        referralTargetActive: eligibility.referralTargetActive,
        unlimitedReferrals: true,
        flatCommissionAmount: rules.commissionSettings.flatCommissionAmount,
        commissionMode: rules.commissionSettings.mode,
        teamVolume,
        totalEarned: req.user.totalReferralCommission || 0,
        clearedCommissionBalance: eligibility.clearedCommissionBalance,
        pendingCommissionBalance: eligibility.pendingCommissionBalance,
        bonusBalance: eligibility.bonusBalance,
        rates: rules.referralRates,
        disclosure: rules.referralDisclosure,
        signupBonus: rules.signupBonus,
        commissionSettings: rules.commissionSettings,
        referralTarget: rules.referralTarget,
        eligibility,
        referredUsers: referralRecords,
        levels,
        commissions,
        recentCommissions: commissions.slice(0, 30),
      },
    });
  } catch (err) {
    next(err);
  }
};
