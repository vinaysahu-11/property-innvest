const ScratchCard = require('../models/ScratchCard');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const PlatformConfig = require('../models/PlatformConfig');
const businessRules = require('../config/businessRules');

const LEGACY_DAILY_TIERS = [10, 15, 20, 25, 30, 40, 50];

function getTodayDateKey() {
  return new Date().toISOString().slice(0, 10);
}

function isLegacyDefaultTiers(tiers) {
  return (
    Array.isArray(tiers) &&
    tiers.length === LEGACY_DAILY_TIERS.length &&
    tiers.every((val, idx) => Number(val) === LEGACY_DAILY_TIERS[idx])
  );
}

/**
 * Resolves the active 10-day sequential scratch card reward list, replacing the
 * untouched legacy 7-tier random list with the configured 10-day schedule.
 */
function resolveDailyScheduleTiers(rawTiers) {
  const defaultTiers = businessRules.SCRATCH_CARD.DAILY_REWARD_TIERS;
  if (!Array.isArray(rawTiers) || rawTiers.length === 0 || isLegacyDefaultTiers(rawTiers)) {
    return [...defaultTiers];
  }
  const cleaned = rawTiers.map(Number).filter((n) => Number.isFinite(n) && n >= 0);
  return cleaned.length > 0 ? cleaned : [...defaultTiers];
}

function maskUnscratchedCard(card) {
  const obj = typeof card.toObject === 'function' ? card.toObject() : { ...card };
  if (!obj.isScratched) {
    return {
      ...obj,
      rewardAmount: null,
    };
  }
  return obj;
}

function buildDailyScheduleState(schedule, dailyCards, dailyIssuedToday) {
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
      return {
        day,
        status: cardForDay.isScratched ? 'scratched' : 'unscratched',
        rewardAmount: cardForDay.isScratched ? cardForDay.rewardAmount : null,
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

async function getDailyScratchConfig() {
  const cfg = await PlatformConfig.findOne({ key: 'default' }).lean();
  const schedule = resolveDailyScheduleTiers(cfg?.scratchCardSettings?.dailyRewardTiers);
  const expiryDays = cfg?.scratchCardSettings?.expiryDays || businessRules.SCRATCH_CARD.EXPIRY_DAYS;
  return { schedule, expiryDays };
}

exports.resolveDailyScheduleTiers = resolveDailyScheduleTiers;
exports.buildDailyScheduleState = buildDailyScheduleState;

exports.listScratchCards = async (req, res, next) => {
  try {
    const todayKey = getTodayDateKey();
    const [cards, dailyCards, dailyCfg] = await Promise.all([
      ScratchCard.find({ userId: req.user._id }).sort({ isScratched: 1, createdAt: -1 }).limit(30).lean(),
      ScratchCard.find({ userId: req.user._id, sourceType: 'daily_checkin' })
        .sort({ createdAt: 1 })
        .select('rewardAmount isScratched issueDateKey createdAt')
        .lean(),
      getDailyScratchConfig(),
    ]);
    const dailyIssuedToday = dailyCards.some((c) => c.issueDateKey === todayKey);

    return res.json({
      success: true,
      cards: cards.map(maskUnscratchedCard),
      dailyIssuedToday,
      dailySchedule: buildDailyScheduleState(dailyCfg.schedule, dailyCards, dailyIssuedToday),
    });
  } catch (err) {
    next(err);
  }
};

exports.claimDailyCard = async (req, res, next) => {
  try {
    const todayKey = getTodayDateKey();

    // Atomic check on user's lastScratchCardDate prevents issuing duplicate daily cards
    const updatedUser = await User.findOneAndUpdate(
      { _id: req.user._id, lastScratchCardDate: { $ne: todayKey } },
      { $set: { lastScratchCardDate: todayKey } },
      { new: true }
    );

    if (!updatedUser) {
      return res.status(409).json({
        success: false,
        message: 'Today’s daily investor scratch card has already been claimed.',
      });
    }

    const [existingDailyCount, { schedule, expiryDays }] = await Promise.all([
      ScratchCard.countDocuments({ userId: req.user._id, sourceType: 'daily_checkin' }),
      getDailyScratchConfig(),
    ]);

    const dayIndex = existingDailyCount % schedule.length;
    const cycleDay = dayIndex + 1;
    const rewardAmount = schedule[dayIndex];
    const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000);

    const card = await ScratchCard.create({
      userId: req.user._id,
      title: `Day ${cycleDay} Daily Scratch Card`,
      subtitle: `Day ${cycleDay} of ${schedule.length} daily check-in · ${todayKey}`,
      sourceType: 'daily_checkin',
      cycleDay,
      rewardAmount,
      expiresAt,
      issueDateKey: todayKey,
    });

    return res.status(201).json({
      success: true,
      message: `Day ${cycleDay}/${schedule.length} scratch card unlocked! Scratch below to reveal your reward.`,
      card: maskUnscratchedCard(card),
      cycleDay,
    });
  } catch (err) {
    next(err);
  }
};

exports.revealScratchCard = async (req, res, next) => {
  try {
    const now = new Date();
    const card = await ScratchCard.findOneAndUpdate(
      {
        _id: req.params.id,
        userId: req.user._id,
        isScratched: false,
        expiresAt: { $gt: now },
      },
      {
        $set: {
          isScratched: true,
          scratchedAt: now,
        },
      },
      { new: true }
    );

    if (!card) {
      return res.status(409).json({
        success: false,
        message: 'This scratch card is already scratched, expired, or unavailable.',
      });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      {
        $inc: {
          walletBalance: card.rewardAmount,
          totalEarnings: card.rewardAmount,
        },
      },
      { new: true }
    );

    await Transaction.create({
      userId: req.user._id,
      type: 'scratch_bonus',
      direction: 'credit',
      amount: card.rewardAmount,
      balanceAfter: updatedUser.walletBalance,
      status: 'completed',
      title: card.title,
      description: 'Promotional scratch card reward credited to wallet',
      referenceId: String(card._id),
    });

    return res.json({
      success: true,
      message: `Congrats! ₹${card.rewardAmount} credited to your wallet.`,
      card,
      walletBalance: updatedUser.walletBalance,
    });
  } catch (err) {
    next(err);
  }
};
