const Investment = require('../models/Investment');
const User = require('../models/User');
const Transaction = require('../models/Transaction');

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Computes cycle elapsed progress and end-of-cycle payout state strictly from
 * investment startDate, maturityDate, and configured plan snapshot parameters.
 * Wallet credit unlocks ONLY once the full investment cycle completes.
 */
function computeYieldState(investment, now = new Date()) {
  const durationDays = investment.planSnapshot?.durationDays || 1;
  const dailyReturn = investment.planSnapshot?.expectedDailyReturn || 0;
  const expectedTotal = investment.planSnapshot?.expectedTotalReturn ?? dailyReturn * durationDays;
  const startMs = new Date(investment.startDate).getTime();
  const maturityMs = investment.maturityDate
    ? new Date(investment.maturityDate).getTime()
    : startMs + durationDays * MS_PER_DAY;
  const elapsedDays = Math.max(0, Math.min(durationDays, Math.floor((now.getTime() - startMs) / MS_PER_DAY)));
  const isMaturedByTime = now.getTime() >= maturityMs || elapsedDays >= durationDays;
  const daysCredited = investment.daysCredited || 0;
  const alreadyCredited = investment.totalYieldCredited ?? daysCredited * dailyReturn;
  const accruedAmount = isMaturedByTime
    ? expectedTotal
    : Math.min(expectedTotal, elapsedDays * dailyReturn);

  const claimableDays = isMaturedByTime ? Math.max(0, durationDays - daysCredited) : 0;
  const claimableAmount =
    claimableDays > 0 ? Math.max(0, expectedTotal - alreadyCredited) : 0;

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

/**
 * Atomically credits end-of-cycle maturity payout once an active investment cycle ends.
 */
async function claimInvestmentYield(userId, investmentId) {
  const inv = await Investment.findOne({ _id: investmentId, userId });
  if (!inv) {
    const err = new Error('Investment record not found.');
    err.statusCode = 404;
    throw err;
  }

  if (inv.status !== 'active') {
    return { investment: inv, creditedAmount: 0, creditedDays: 0, isMaturedByTime: true };
  }

  const now = new Date();
  const state = computeYieldState(inv, now);

  if (!state.isMaturedByTime || state.claimableDays <= 0) {
    return {
      investment: inv,
      creditedAmount: 0,
      creditedDays: 0,
      isMaturedByTime: state.isMaturedByTime,
    };
  }

  const newDaysCredited = inv.daysCredited + state.claimableDays;

  // Guard on exact previous daysCredited to prevent double-claiming under concurrency
  const updatedInv = await Investment.findOneAndUpdate(
    {
      _id: inv._id,
      userId,
      status: 'active',
      daysCredited: inv.daysCredited,
    },
    {
      $inc: {
        daysCredited: state.claimableDays,
        totalYieldCredited: state.claimableAmount,
      },
      $set: {
        lastCreditedAt: now,
        status: 'matured',
        maturedAt: now,
      },
    },
    { new: true }
  );

  if (!updatedInv) {
    const err = new Error('Payout already settled by another request. Please refresh.');
    err.statusCode = 409;
    throw err;
  }

  const updatedUser = await User.findByIdAndUpdate(
    userId,
    {
      $inc: {
        walletBalance: state.claimableAmount,
        totalEarnings: state.claimableAmount,
      },
    },
    { new: true }
  );

  await Transaction.create({
    userId,
    type: 'yield',
    direction: 'credit',
    amount: state.claimableAmount,
    balanceAfter: updatedUser.walletBalance,
    status: 'completed',
    title: `Cycle Completed Payout — ${inv.planSnapshot.name}`,
    description: `Full ${state.durationDays}-day cycle completed (${newDaysCredited}/${state.durationDays} days settled)`,
    referenceId: String(inv._id),
    meta: {
      investmentId: inv._id,
      daysCredited: state.claimableDays,
      totalDaysCredited: newDaysCredited,
    },
  });

  return {
    investment: updatedInv,
    creditedAmount: state.claimableAmount,
    creditedDays: state.claimableDays,
    walletBalance: updatedUser.walletBalance,
    isMaturedByTime: true,
  };
}

/**
 * Automatically settles any active investments for a user whose maturityDate has passed.
 */
async function settleMaturedInvestmentsForUser(userId) {
  const now = new Date();
  const candidates = await Investment.find({
    userId,
    status: 'active',
    maturityDate: { $lte: now },
  })
    .select('_id')
    .lean();

  let settledCount = 0;
  let totalCredited = 0;
  for (const row of candidates) {
    try {
      const res = await claimInvestmentYield(userId, row._id);
      if (res.creditedAmount > 0) {
        settledCount += 1;
        totalCredited += res.creditedAmount;
      }
    } catch (err) {
      if (err.statusCode !== 409) {
        throw err;
      }
    }
  }
  return { settledCount, totalCredited };
}

module.exports = { computeYieldState, claimInvestmentYield, settleMaturedInvestmentsForUser };
