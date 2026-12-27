const Transaction = require('../models/Transaction');
const Investment = require('../models/Investment');
const Withdrawal = require('../models/Withdrawal');
const BonusLedger = require('../models/BonusLedger');
const Deposit = require('../models/Deposit');
const User = require('../models/User');
const { computeWithdrawalEligibility } = require('../utils/eligibilityUtils');
const { settleMaturedInvestmentsForUser } = require('../utils/yieldSettlement');

exports.getWalletSummary = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const settled = await settleMaturedInvestmentsForUser(userId);
    const activeUser = settled.settledCount > 0 ? (await User.findById(userId)) || req.user : req.user;

    const [
      activeInvestmentsCount,
      pendingWithdrawalsAgg,
      recentTransactions,
      bonusLedger,
      recentDeposits,
      eligibility,
    ] = await Promise.all([
      Investment.countDocuments({ userId, status: 'active' }),
      Withdrawal.aggregate([
        { $match: { userId, status: { $in: ['pending', 'processing', 'approved'] } } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      Transaction.find({ userId }).sort({ createdAt: -1 }).limit(15).lean(),
      BonusLedger.find({ userId }).sort({ createdAt: -1 }).limit(20).lean(),
      Deposit.find({ userId }).sort({ createdAt: -1 }).limit(20).lean(),
      computeWithdrawalEligibility(activeUser),
    ]);

    return res.json({
      success: true,
      wallet: {
        availableBalance: activeUser.walletBalance,
        bonusBalance: eligibility.bonusBalance,
        clearedCommissionBalance: eligibility.clearedCommissionBalance,
        pendingCommissionBalance: eligibility.pendingCommissionBalance,
        withdrawableBalance: eligibility.withdrawableBalance,
        successfulReferrals: eligibility.successfulReferrals,
        requiredReferrals: eligibility.requiredReferrals,
        hasCompletedFirstPlan: eligibility.hasCompletedFirstPlan,
        referralTargetActive: eligibility.referralTargetActive,
        flatCommissionAmount: eligibility.flatCommissionAmount,
        commissionMode: eligibility.commissionMode,
        totalDeposited: activeUser.totalDeposited,
        totalWithdrawn: activeUser.totalWithdrawn,
        totalInvested: activeUser.totalInvested,
        totalEarnings: activeUser.totalEarnings,
        totalReferralCommission: activeUser.totalReferralCommission,
        activeInvestmentsCount,
        pendingWithdrawalAmount: pendingWithdrawalsAgg[0]?.total || 0,
      },
      eligibility,
      bonusLedger,
      recentDeposits,
      recentTransactions,
    });
  } catch (err) {
    next(err);
  }
};

exports.getBonusLedger = async (req, res, next) => {
  try {
    const entries = await BonusLedger.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50);
    return res.json({
      success: true,
      bonusBalance: req.user.bonusBalance || 0,
      entries,
    });
  } catch (err) {
    next(err);
  }
};

exports.getDeposits = async (req, res, next) => {
  try {
    const deposits = await Deposit.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50);
    return res.json({ success: true, deposits });
  } catch (err) {
    next(err);
  }
};

exports.getTransactions = async (req, res, next) => {
  try {
    const { type, limit = 50, page = 1 } = req.query;
    const filter = { userId: req.user._id };
    if (type && type !== 'all') {
      filter.type = type;
    }

    const parsedLimit = Math.min(100, Math.max(1, Number(limit) || 50));
    const parsedPage = Math.max(1, Number(page) || 1);

    const [transactions, total] = await Promise.all([
      Transaction.find(filter)
        .sort({ createdAt: -1 })
        .skip((parsedPage - 1) * parsedLimit)
        .limit(parsedLimit)
        .lean(),
      Transaction.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      transactions,
      pagination: {
        total,
        page: parsedPage,
        limit: parsedLimit,
        pages: Math.ceil(total / parsedLimit),
      },
    });
  } catch (err) {
    next(err);
  }
};
