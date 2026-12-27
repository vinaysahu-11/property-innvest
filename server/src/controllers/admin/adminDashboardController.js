const User = require('../../models/User');
const Investment = require('../../models/Investment');
const RechargeOrder = require('../../models/RechargeOrder');
const Withdrawal = require('../../models/Withdrawal');
const Transaction = require('../../models/Transaction');

exports.getDashboardStats = async (req, res, next) => {
  try {
    const now = new Date();
    const fourteenDaysAgo = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);
    fourteenDaysAgo.setHours(0, 0, 0, 0);
    const eightWeeksAgo = new Date(now.getTime() - 56 * 24 * 60 * 60 * 1000);
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

    const [
      totalUsers,
      activeUsers,
      totalInvestmentsCount,
      activeInvestmentsAgg,
      completedInvestmentsAgg,
      totalRechargeAgg,
      totalWithdrawalsAgg,
      pendingWithdrawalsAgg,
      earningsDistributedAgg,
      dailyTransactionsRaw,
      weeklyInvestmentsRaw,
      monthlyRechargesRaw,
      monthlyWithdrawalsRaw,
      userGrowthRaw,
      recentAuditActivity,
    ] = await Promise.all([
      User.countDocuments({ role: 'user' }),
      User.countDocuments({ role: 'user', status: { $ne: 'suspended' } }),
      Investment.countDocuments(),
      Investment.aggregate([
        { $match: { status: 'active' } },
        { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$investedAmount' } } },
      ]),
      Investment.aggregate([
        { $match: { status: 'matured' } },
        { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$investedAmount' } } },
      ]),
      RechargeOrder.aggregate([
        { $match: { status: 'paid' } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            amount: { $sum: '$amount' },
            feesCollected: { $sum: '$totalFee' },
          },
        },
      ]),
      Withdrawal.aggregate([
        { $match: { status: 'paid' } },
        { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$amount' } } },
      ]),
      Withdrawal.aggregate([
        { $match: { status: { $in: ['pending', 'processing', 'approved'] } } },
        { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$amount' } } },
      ]),
      Transaction.aggregate([
        {
          $match: {
            type: { $in: ['yield', 'referral_commission', 'scratch_bonus'] },
            status: 'completed',
          },
        },
        { $group: { _id: null, amount: { $sum: '$amount' } } },
      ]),
      Transaction.aggregate([
        { $match: { createdAt: { $gte: fourteenDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            credits: {
              $sum: { $cond: [{ $eq: ['$direction', 'credit'] }, '$amount', 0] },
            },
            debits: {
              $sum: { $cond: [{ $eq: ['$direction', 'debit'] }, '$amount', 0] },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Investment.aggregate([
        { $match: { createdAt: { $gte: eightWeeksAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-W%V', date: '$createdAt' } },
            amount: { $sum: '$investedAmount' },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      RechargeOrder.aggregate([
        { $match: { status: 'paid', createdAt: { $gte: sixMonthsAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            recharges: { $sum: '$amount' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Withdrawal.aggregate([
        { $match: { status: 'paid', createdAt: { $gte: sixMonthsAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            withdrawals: { $sum: '$amount' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      User.aggregate([
        { $match: { role: 'user', createdAt: { $gte: fourteenDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            users: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Transaction.find().populate('userId', 'fullName mobileNumber').sort({ createdAt: -1 }).limit(8),
    ]);

    const totalRechargeAmount = totalRechargeAgg[0]?.amount || 0;
    const totalWithdrawalAmount = totalWithdrawalsAgg[0]?.amount || 0;
    const totalEarningsDistributed = earningsDistributedAgg[0]?.amount || 0;
    const activeInvestmentsAmount = activeInvestmentsAgg[0]?.amount || 0;
    const completedInvestmentsAmount = completedInvestmentsAgg[0]?.amount || 0;

    // Real net platform inflow derived strictly from recorded DB cashflows
    const totalPlatformRevenue = Math.max(0, totalRechargeAmount - totalWithdrawalAmount);

    // Fill zero-padded 14-day windows for clean chart display
    const txMap = new Map(dailyTransactionsRaw.map((d) => [d._id, d]));
    const growthMap = new Map(userGrowthRaw.map((d) => [d._id, d.users]));
    const dailyTransactions = [];
    const userGrowth = [];

    for (let i = 13; i >= 0; i -= 1) {
      const dt = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = dt.toISOString().slice(0, 10);
      const label = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      const txRow = txMap.get(key);
      dailyTransactions.push({
        date: label,
        credits: txRow?.credits || 0,
        debits: txRow?.debits || 0,
        count: txRow?.count || 0,
      });
      userGrowth.push({
        date: label,
        newUsers: growthMap.get(key) || 0,
      });
    }

    // Merge 6-month revenue series
    const monthRechargeMap = new Map(monthlyRechargesRaw.map((m) => [m._id, m.recharges]));
    const monthWithdrawalMap = new Map(monthlyWithdrawalsRaw.map((m) => [m._id, m.withdrawals]));
    const monthlyRevenue = [];
    for (let i = 5; i >= 0; i -= 1) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      const rec = monthRechargeMap.get(key) || 0;
      const wd = monthWithdrawalMap.get(key) || 0;
      monthlyRevenue.push({
        month: label,
        recharges: rec,
        withdrawals: wd,
        netFlow: rec - wd,
      });
    }

    const weeklyInvestments = weeklyInvestmentsRaw.map((w) => ({
      week: w._id,
      amount: w.amount,
      count: w.count,
    }));

    return res.json({
      success: true,
      kpis: {
        totalUsers,
        activeUsers,
        totalInvestmentsCount,
        totalInvestmentsAmount: activeInvestmentsAmount + completedInvestmentsAmount,
        activeInvestmentsCount: activeInvestmentsAgg[0]?.count || 0,
        activeInvestmentsAmount,
        completedInvestmentsCount: completedInvestmentsAgg[0]?.count || 0,
        completedInvestmentsAmount,
        totalRechargeAmount,
        totalRechargeCount: totalRechargeAgg[0]?.count || 0,
        totalWithdrawalsAmount: totalWithdrawalAmount,
        totalWithdrawalsCount: totalWithdrawalsAgg[0]?.count || 0,
        pendingWithdrawalsCount: pendingWithdrawalsAgg[0]?.count || 0,
        pendingWithdrawalsAmount: pendingWithdrawalsAgg[0]?.amount || 0,
        totalEarningsDistributed,
        totalPlatformRevenue,
      },
      charts: {
        dailyTransactions,
        weeklyInvestments,
        monthlyRevenue,
        userGrowth,
      },
      recentTransactions: recentAuditActivity,
    });
  } catch (err) {
    next(err);
  }
};
