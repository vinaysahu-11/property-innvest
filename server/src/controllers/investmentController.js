const PropertyPlan = require('../models/PropertyPlan');
const Investment = require('../models/Investment');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const ScratchCard = require('../models/ScratchCard');
const businessRules = require('../config/businessRules');
const { distributeReferralCommissions } = require('../utils/referralUtils');
const {
  computeYieldState,
  claimInvestmentYield,
  settleMaturedInvestmentsForUser,
} = require('../utils/yieldSettlement');
const memoryCache = require('../utils/memoryCache');

exports.createInvestment = async (req, res, next) => {
  try {
    const { planId } = req.body;
    if (!planId) {
      return res.status(400).json({ success: false, message: 'Property plan ID is required.' });
    }

    const plan = await PropertyPlan.findById(planId);
    if (!plan || !plan.isActive) {
      return res.status(404).json({ success: false, message: 'Property plan is unavailable.' });
    }

    // Reserve unit atomically if inventory cap exists
    const reservedPlan = await PropertyPlan.findOneAndUpdate(
      {
        _id: plan._id,
        isActive: true,
        $expr: { $lt: ['$unitsSold', '$totalUnitsAvailable'] },
      },
      { $inc: { unitsSold: 1 } },
      { new: true }
    );

    if (!reservedPlan) {
      return res.status(409).json({
        success: false,
        message: 'All fractional units for this property plan are currently allocated.',
      });
    }

    // Atomic conditional wallet deduction prevents negative balance / race conditions
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: req.user._id,
        walletBalance: { $gte: reservedPlan.investmentAmount },
      },
      {
        $inc: {
          walletBalance: -reservedPlan.investmentAmount,
          totalInvested: reservedPlan.investmentAmount,
        },
      },
      { new: true }
    );

    if (!updatedUser) {
      // Roll back unit reservation
      await PropertyPlan.findByIdAndUpdate(reservedPlan._id, { $inc: { unitsSold: -1 } });
      return res.status(400).json({
        success: false,
        code: 'INSUFFICIENT_BALANCE',
        message: `Insufficient wallet balance. You need ₹${reservedPlan.investmentAmount.toLocaleString('en-IN')} to invest in this plan.`,
      });
    }

    const startDate = new Date();
    const maturityDate = new Date(startDate.getTime() + reservedPlan.durationDays * 24 * 60 * 60 * 1000);

    const priorInvestmentsCount = await Investment.countDocuments({ userId: req.user._id });

    const investment = await Investment.create({
      userId: req.user._id,
      planId: reservedPlan._id,
      planSnapshot: {
        name: reservedPlan.name,
        subtitle: reservedPlan.subtitle,
        location: reservedPlan.location,
        category: reservedPlan.category,
        imageUrl: reservedPlan.imageUrl,
        investmentAmount: reservedPlan.investmentAmount,
        durationDays: reservedPlan.durationDays,
        expectedDailyReturn: reservedPlan.expectedDailyReturn,
        expectedTotalReturn: reservedPlan.expectedTotalReturn,
        payoutFrequency: reservedPlan.payoutFrequency,
      },
      investedAmount: reservedPlan.investmentAmount,
      startDate,
      maturityDate,
      status: 'active',
    });

    await Transaction.create({
      userId: req.user._id,
      type: 'investment',
      direction: 'debit',
      amount: reservedPlan.investmentAmount,
      balanceAfter: updatedUser.walletBalance,
      status: 'completed',
      title: `Invested in ${reservedPlan.name}`,
      description: `${reservedPlan.durationDays}-day property plan · ${reservedPlan.location}`,
      referenceId: String(investment._id),
      meta: {
        planId: reservedPlan._id,
        investmentId: investment._id,
      },
    });

    // Issue milestone scratch card on user's very first investment
    let milestoneCardIssued = false;
    if (priorInvestmentsCount === 0) {
      const expiresAt = new Date(
        Date.now() + businessRules.SCRATCH_CARD.EXPIRY_DAYS * 24 * 60 * 60 * 1000
      );
      await ScratchCard.create({
        userId: req.user._id,
        title: 'First Property Investment Milestone',
        subtitle: 'Congratulations on activating your first property allocation!',
        sourceType: 'investment_milestone',
        rewardAmount: businessRules.SCRATCH_CARD.MILESTONE_BONUS,
        expiresAt,
        issueDateKey: String(investment._id),
      });
      milestoneCardIssued = true;
    }

    // Credit downline/upline referral commissions per configured rules
    await distributeReferralCommissions({ investor: updatedUser, investment });
    memoryCache.invalidatePrefix('plans:');

    return res.status(201).json({
      success: true,
      message: `Successfully invested ₹${reservedPlan.investmentAmount.toLocaleString('en-IN')} in ${reservedPlan.name}.`,
      investment: {
        ...investment.toObject(),
        yieldState: computeYieldState(investment),
      },
      walletBalance: updatedUser.walletBalance,
      milestoneCardIssued,
    });
  } catch (err) {
    next(err);
  }
};

exports.listMyInvestments = async (req, res, next) => {
  try {
    await settleMaturedInvestmentsForUser(req.user._id);

    const { status } = req.query;
    const filter = { userId: req.user._id };
    if (status && ['active', 'matured', 'cancelled'].includes(status)) {
      filter.status = status;
    }

    const investments = await Investment.find(filter).sort({ createdAt: -1 }).lean();
    const enriched = investments.map((inv) => ({
      ...inv,
      yieldState: computeYieldState(inv),
    }));

    return res.json({
      success: true,
      investments: enriched,
      disclaimer: businessRules.INVESTMENT.YIELD_DISCLAIMER,
    });
  } catch (err) {
    next(err);
  }
};

exports.claimYield = async (req, res, next) => {
  try {
    const result = await claimInvestmentYield(req.user._id, req.params.id);
    if (result.creditedAmount === 0) {
      return res.json({
        success: true,
        message: result.isMaturedByTime
          ? 'This cycle payout has already been credited to your wallet.'
          : 'Returns are credited to your wallet only after the full product cycle completes.',
        creditedAmount: 0,
        investment: {
          ...result.investment.toObject(),
          yieldState: computeYieldState(result.investment),
        },
      });
    }

    return res.json({
      success: true,
      message: `Cycle completed! ₹${result.creditedAmount.toLocaleString('en-IN')} credited to your wallet.`,
      creditedAmount: result.creditedAmount,
      creditedDays: result.creditedDays,
      walletBalance: result.walletBalance,
      investment: {
        ...result.investment.toObject(),
        yieldState: computeYieldState(result.investment),
      },
    });
  } catch (err) {
    next(err);
  }
};
