const User = require('../../models/User');
const Referral = require('../../models/Referral');
const Commission = require('../../models/Commission');
const BonusLedger = require('../../models/BonusLedger');
const Deposit = require('../../models/Deposit');
const ReferralCommission = require('../../models/ReferralCommission');
const PlatformConfig = require('../../models/PlatformConfig');
const ScratchCard = require('../../models/ScratchCard');
const Announcement = require('../../models/Announcement');
const UserNotification = require('../../models/UserNotification');
const Transaction = require('../../models/Transaction');
const Withdrawal = require('../../models/Withdrawal');
const Investment = require('../../models/Investment');
const { getActiveReferralConfig, creditApprovedCommission } = require('../../utils/referralUtils');
const { getPlatformRules } = require('../../utils/eligibilityUtils');
const { logAdminAction } = require('../../utils/auditLogger');
const memoryCache = require('../../utils/memoryCache');

// ---------------- REFERRALS & COMMISSIONS ----------------
exports.getReferralAnalytics = async (req, res, next) => {
  try {
    const [
      totalReferrals,
      qualifiedReferrals,
      commissionsAgg,
      commissionStatusAgg,
      recentCommissions,
      recentReferrals,
      referrerReportsRaw,
      bonusAgg,
      verifiedDepositsCount,
      rules,
    ] = await Promise.all([
      Referral.countDocuments(),
      Referral.countDocuments({ status: 'qualified' }),
      Commission.aggregate([
        { $match: { status: { $ne: 'rejected' } } },
        { $group: { _id: '$level', totalAmount: { $sum: '$commissionAmount' }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Commission.aggregate([
        { $group: { _id: '$status', totalAmount: { $sum: '$commissionAmount' }, count: { $sum: 1 } } },
      ]),
      Commission.find()
        .populate('beneficiaryUserId', 'fullName mobileNumber referralCode')
        .populate('sourceUserId', 'fullName mobileNumber')
        .sort({ createdAt: -1 })
        .limit(100),
      Referral.find()
        .populate('referrerId', 'fullName mobileNumber referralCode')
        .populate('referredUserId', 'fullName mobileNumber totalInvested')
        .sort({ createdAt: -1 })
        .limit(100),
      Referral.aggregate([
        {
          $group: {
            _id: '$referrerId',
            totalReferred: { $sum: 1 },
            qualifiedCount: { $sum: { $cond: [{ $eq: ['$status', 'qualified'] }, 1, 0] } },
            totalPurchaseVolume: { $sum: '$purchaseAmount' },
          },
        },
        { $sort: { qualifiedCount: -1, totalReferred: -1 } },
        { $limit: 50 },
        {
          $lookup: {
            from: 'users',
            localField: '_id',
            foreignField: '_id',
            as: 'user',
          },
        },
        { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      ]),
      BonusLedger.aggregate([
        { $match: { direction: 'credit' } },
        { $group: { _id: null, totalBonus: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]),
      Deposit.countDocuments({ status: 'verified' }),
      getPlatformRules(),
    ]);

    const statusSummary = commissionStatusAgg.reduce(
      (acc, row) => {
        acc[row._id] = { count: row.count, amount: row.totalAmount };
        return acc;
      },
      { pending: { count: 0, amount: 0 }, approved: { count: 0, amount: 0 }, rejected: { count: 0, amount: 0 } }
    );

    const reports = referrerReportsRaw.map((r) => ({
      referrerId: r._id,
      fullName: r.user?.fullName || 'Investor',
      mobileNumber: r.user?.mobileNumber || '',
      referralCode: r.user?.referralCode || '',
      totalReferred: r.totalReferred,
      qualifiedCount: r.qualifiedCount,
      requiredReferrals:
        r.user?.referralTargetOverride !== null && r.user?.referralTargetOverride !== undefined
          ? r.user.referralTargetOverride
          : rules.referralTarget.requiredReferrals,
      referralTargetOverride: r.user?.referralTargetOverride ?? null,
      totalPurchaseVolume: r.totalPurchaseVolume,
      clearedCommissionBalance: r.user?.clearedCommissionBalance || 0,
      pendingCommissionBalance: r.user?.pendingCommissionBalance || 0,
      conversionRate: r.totalReferred > 0 ? Math.round((r.qualifiedCount / r.totalReferred) * 100) : 0,
    }));

    return res.json({
      success: true,
      stats: {
        totalReferrals: totalReferrals || (await User.countDocuments({ referredBy: { $ne: null } })),
        qualifiedReferrals,
        registeredReferrals: Math.max(0, totalReferrals - qualifiedReferrals),
        conversionRate: totalReferrals > 0 ? Math.round((qualifiedReferrals / totalReferrals) * 100) : 0,
        pendingCommissionsCount: statusSummary.pending.count,
        pendingCommissionsAmount: statusSummary.pending.amount,
        approvedCommissionsCount: statusSummary.approved.count,
        totalCommissionPaid: statusSummary.approved.amount,
        rejectedCommissionsCount: statusSummary.rejected.count,
        totalBonusIssued: bonusAgg[0]?.totalBonus || 0,
        bonusEntriesCount: bonusAgg[0]?.count || 0,
        verifiedDepositsCount,
        byLevel: commissionsAgg,
      },
      rules: {
        rates: rules.referralRates,
        disclosure: rules.referralDisclosure,
        signupBonus: rules.signupBonus,
        minDepositAmount: rules.minDepositAmount,
        referralTarget: rules.referralTarget,
        commissionSettings: rules.commissionSettings,
      },
      commissions: recentCommissions,
      referrals: recentReferrals,
      reports,
    });
  } catch (err) {
    next(err);
  }
};

exports.updateReferralRules = async (req, res, next) => {
  try {
    const level1 = Number(req.body.level1);
    const level2 = Number(req.body.level2);
    const level3 = Number(req.body.level3);
    const disclosure = String(req.body.disclosure || '').trim();

    if ([level1, level2, level3].some((v) => !Number.isFinite(v) || v < 0 || v > 50)) {
      return res.status(400).json({
        success: false,
        message: 'Commission rates must be between 0% and 50%.',
      });
    }

    const setFields = {
      'referralRates.level1': level1,
      'referralRates.level2': level2,
      'referralRates.level3': level3,
      ...(disclosure ? { referralDisclosure: disclosure } : {}),
    };

    if (req.body.signupBonusEnabled !== undefined) {
      setFields['signupBonusSettings.enabled'] = Boolean(req.body.signupBonusEnabled);
    }
    if (req.body.signupBonusAmount !== undefined) {
      const bonusAmt = Number(req.body.signupBonusAmount);
      if (!Number.isFinite(bonusAmt) || bonusAmt < 0 || bonusAmt > 10000) {
        return res.status(400).json({ success: false, message: 'Signup bonus amount must be between ₹0 and ₹10,000.' });
      }
      setFields['signupBonusSettings.amount'] = Math.round(bonusAmt);
    }
    if (req.body.signupBonusWithdrawable !== undefined) {
      setFields['signupBonusSettings.withdrawable'] = Boolean(req.body.signupBonusWithdrawable);
    }
    if (req.body.signupBonusRestrictionNote !== undefined && String(req.body.signupBonusRestrictionNote).trim()) {
      setFields['signupBonusSettings.usageRestrictionNote'] = String(req.body.signupBonusRestrictionNote).trim();
    }
    if (req.body.minDepositAmount !== undefined) {
      const minDep = Number(req.body.minDepositAmount);
      if (!Number.isFinite(minDep) || minDep < 1 || minDep > 100000) {
        return res.status(400).json({ success: false, message: 'Minimum deposit amount must be between ₹1 and ₹1,00,000.' });
      }
      setFields.minDepositAmount = Math.round(minDep);
    }
    if (req.body.requiredReferrals !== undefined) {
      const reqRefs = Number(req.body.requiredReferrals);
      if (!Number.isFinite(reqRefs) || reqRefs < 0 || reqRefs > 100) {
        return res.status(400).json({ success: false, message: 'Referral target must be between 0 and 100.' });
      }
      setFields['referralTargetSettings.requiredReferrals'] = Math.round(reqRefs);
    }
    if (req.body.enforceForWithdrawal !== undefined) {
      setFields['referralTargetSettings.enforceForWithdrawal'] = Boolean(req.body.enforceForWithdrawal);
    }
    if (req.body.requireFirstPlanCompletion !== undefined) {
      setFields['referralTargetSettings.requireFirstPlanCompletion'] = Boolean(
        req.body.requireFirstPlanCompletion
      );
    }
    if (req.body.commissionMode !== undefined && ['flat_deposit', 'percentage'].includes(req.body.commissionMode)) {
      setFields['commissionSettings.mode'] = req.body.commissionMode;
    }
    if (req.body.flatCommissionAmount !== undefined) {
      const flatAmt = Number(req.body.flatCommissionAmount);
      if (!Number.isFinite(flatAmt) || flatAmt < 0 || flatAmt > 10000) {
        return res.status(400).json({
          success: false,
          message: 'Per-referral commission amount must be between ₹0 and ₹10,000.',
        });
      }
      setFields['commissionSettings.flatCommissionAmount'] = Math.round(flatAmt);
    }
    if (req.body.requireAdminApproval !== undefined) {
      setFields['commissionSettings.requireAdminApproval'] = Boolean(req.body.requireAdminApproval);
    }
    if (req.body.eligiblePlanMinAmount !== undefined) {
      const minPlan = Number(req.body.eligiblePlanMinAmount);
      if (!Number.isFinite(minPlan) || minPlan < 0) {
        return res.status(400).json({ success: false, message: 'Eligible plan minimum amount must be >= 0.' });
      }
      setFields['commissionSettings.eligiblePlanMinAmount'] = Math.round(minPlan);
    }

    const updated = await PlatformConfig.findOneAndUpdate(
      { key: 'default' },
      { $set: setFields },
      { new: true, upsert: true }
    );

    await logAdminAction({
      req,
      action: 'REFERRAL_RULES_UPDATED',
      targetType: 'PlatformConfig',
      targetId: updated._id,
      summary: `Updated platform rules (L1:${level1}%, MinDeposit:₹${updated.minDepositAmount}, Bonus:₹${updated.signupBonusSettings?.amount}, Target:${updated.referralTargetSettings?.requiredReferrals})`,
    });

    memoryCache.del('platformRules:default');
    memoryCache.invalidatePrefix('plans:');

    const freshRules = await getPlatformRules();

    return res.json({
      success: true,
      message: 'System configuration & referral rules updated.',
      config: updated,
      rules: {
        rates: freshRules.referralRates,
        disclosure: freshRules.referralDisclosure,
        signupBonus: freshRules.signupBonus,
        minDepositAmount: freshRules.minDepositAmount,
        referralTarget: freshRules.referralTarget,
        commissionSettings: freshRules.commissionSettings,
      },
    });
  } catch (err) {
    next(err);
  }
};

exports.listCommissions = async (req, res, next) => {
  try {
    const { status = 'all', search = '' } = req.query;
    const filter = {};
    if (['pending', 'approved', 'rejected'].includes(status)) {
      filter.status = status;
    }

    let commissions = await Commission.find(filter)
      .populate('beneficiaryUserId', 'fullName mobileNumber referralCode')
      .populate('sourceUserId', 'fullName mobileNumber')
      .sort({ createdAt: -1 })
      .limit(150);

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      commissions = commissions.filter(
        (c) =>
          c.referralName?.toLowerCase().includes(q) ||
          c.planName?.toLowerCase().includes(q) ||
          c.beneficiaryUserId?.fullName?.toLowerCase().includes(q) ||
          c.beneficiaryUserId?.mobileNumber?.includes(q) ||
          c.beneficiaryUserId?.referralCode?.toLowerCase().includes(q)
      );
    }

    return res.json({ success: true, commissions });
  } catch (err) {
    next(err);
  }
};

exports.approveCommission = async (req, res, next) => {
  try {
    const now = new Date();
    const updated = await Commission.findOneAndUpdate(
      { _id: req.params.id, status: 'pending' },
      {
        $set: {
          status: 'approved',
          reviewedBy: req.admin._id,
          reviewedAt: now,
          creditedAt: now,
        },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        success: false,
        message: 'Commission record not found or already reviewed.',
      });
    }

    // Safely decrement pendingCommissionBalance without letting it drop below 0
    const beneficiary = await User.findById(updated.beneficiaryUserId);
    if (beneficiary) {
      const decPending = Math.min(beneficiary.pendingCommissionBalance || 0, updated.commissionAmount);
      if (decPending > 0) {
        await User.findByIdAndUpdate(beneficiary._id, {
          $inc: { pendingCommissionBalance: -decPending },
        });
      }
    }

    await creditApprovedCommission(updated);

    await ReferralCommission.findOneAndUpdate(
      {
        beneficiaryUserId: updated.beneficiaryUserId,
        investmentId: updated.investmentId,
        level: updated.level,
      },
      { $set: { status: 'credited' } }
    );

    await UserNotification.create({
      title: 'Referral Commission Approved',
      message: `₹${updated.commissionAmount.toLocaleString('en-IN')} commission from ${updated.referralName} (${updated.planName}) is now cleared in your wallet.`,
      type: 'alert',
      targetUserId: updated.beneficiaryUserId,
      createdBy: req.admin._id,
    });

    await logAdminAction({
      req,
      action: 'COMMISSION_APPROVED',
      targetType: 'Commission',
      targetId: updated._id,
      summary: `Approved ₹${updated.commissionAmount} L${updated.level} commission for user ${updated.beneficiaryUserId}`,
    });

    return res.json({
      success: true,
      message: `Commission of ₹${updated.commissionAmount.toLocaleString('en-IN')} approved and credited.`,
      commission: updated,
    });
  } catch (err) {
    next(err);
  }
};

exports.rejectCommission = async (req, res, next) => {
  try {
    const { reason = 'Rejected during commission compliance review' } = req.body || {};
    const now = new Date();

    const updated = await Commission.findOneAndUpdate(
      { _id: req.params.id, status: 'pending' },
      {
        $set: {
          status: 'rejected',
          reviewedBy: req.admin._id,
          reviewedAt: now,
          rejectionReason: String(reason).trim(),
        },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        success: false,
        message: 'Commission record not found or already reviewed.',
      });
    }

    const beneficiary = await User.findById(updated.beneficiaryUserId);
    if (beneficiary) {
      const decPending = Math.min(beneficiary.pendingCommissionBalance || 0, updated.commissionAmount);
      if (decPending > 0) {
        await User.findByIdAndUpdate(beneficiary._id, {
          $inc: { pendingCommissionBalance: -decPending },
        });
      }
    }

    await ReferralCommission.findOneAndUpdate(
      {
        beneficiaryUserId: updated.beneficiaryUserId,
        investmentId: updated.investmentId,
        level: updated.level,
      },
      { $set: { status: 'reversed' } }
    );

    await UserNotification.create({
      title: 'Referral Commission Declined',
      message: `₹${updated.commissionAmount.toLocaleString('en-IN')} pending commission was declined. Note: ${updated.rejectionReason}`,
      type: 'alert',
      targetUserId: updated.beneficiaryUserId,
      createdBy: req.admin._id,
    });

    await logAdminAction({
      req,
      action: 'COMMISSION_REJECTED',
      targetType: 'Commission',
      targetId: updated._id,
      summary: `Rejected ₹${updated.commissionAmount} L${updated.level} commission`,
      details: { reason: updated.rejectionReason },
    });

    return res.json({
      success: true,
      message: 'Commission rejected.',
      commission: updated,
    });
  } catch (err) {
    next(err);
  }
};

// ---------------- KYC MANAGEMENT ----------------
exports.listKycApplications = async (req, res, next) => {
  try {
    const { status = 'all', search = '' } = req.query;
    const filter = { role: 'user' };
    if (status === 'all') {
      filter['kyc.status'] = { $in: ['pending', 'verified', 'rejected'] };
    } else if (['unverified', 'pending', 'verified', 'rejected'].includes(status)) {
      filter['kyc.status'] = status;
    }

    if (search.trim()) {
      const rx = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ fullName: rx }, { mobileNumber: rx }];
    }

    const users = await User.find(filter)
      .select('fullName mobileNumber kyc bankDetails createdAt')
      .sort({ 'kyc.submittedAt': -1, createdAt: -1 })
      .limit(100);

    return res.json({ success: true, applications: users });
  } catch (err) {
    next(err);
  }
};

exports.reviewKyc = async (req, res, next) => {
  try {
    const { decision, rejectionReason = '' } = req.body;
    if (!['approve', 'reject'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'Decision must be approve or reject.' });
    }

    const user = await User.findOne({ _id: req.params.userId, role: 'user' });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const now = new Date();
    if (decision === 'approve') {
      user.kyc.status = 'verified';
      user.kyc.verifiedAt = now;
      user.kyc.rejectionReason = '';
    } else {
      user.kyc.status = 'rejected';
      user.kyc.verifiedAt = null;
      user.kyc.rejectionReason = String(rejectionReason || 'Document details could not be verified.');
    }
    user.kyc.reviewedAt = now;
    user.kyc.reviewedBy = req.admin._id;
    await user.save();

    await UserNotification.create({
      title: decision === 'approve' ? 'KYC Verified' : 'KYC Verification Update',
      message:
        decision === 'approve'
          ? 'Your identity KYC verification has been approved.'
          : `Your KYC submission was declined: ${user.kyc.rejectionReason}`,
      type: 'alert',
      targetUserId: user._id,
      createdBy: req.admin._id,
    });

    await logAdminAction({
      req,
      action: decision === 'approve' ? 'KYC_APPROVED' : 'KYC_REJECTED',
      targetType: 'User',
      targetId: user._id,
      summary: `${decision === 'approve' ? 'Approved' : 'Rejected'} KYC for ${user.mobileNumber}`,
      details: { documentType: user.kyc.documentType, rejectionReason },
    });

    return res.json({
      success: true,
      message: `KYC ${decision === 'approve' ? 'approved' : 'rejected'} successfully.`,
      user,
    });
  } catch (err) {
    next(err);
  }
};

// ---------------- SCRATCH CARDS ----------------
exports.listAdminScratchCards = async (req, res, next) => {
  try {
    const [cards, config, stats] = await Promise.all([
      ScratchCard.find()
        .populate('userId', 'fullName mobileNumber')
        .sort({ createdAt: -1 })
        .limit(100),
      PlatformConfig.findOne({ key: 'default' }).lean(),
      ScratchCard.aggregate([
        {
          $group: {
            _id: '$isScratched',
            count: { $sum: 1 },
            totalAmount: { $sum: '$rewardAmount' },
          },
        },
      ]),
    ]);

    return res.json({
      success: true,
      cards,
      settings: config?.scratchCardSettings || {},
      stats,
    });
  } catch (err) {
    next(err);
  }
};

exports.createAdminScratchCampaign = async (req, res, next) => {
  try {
    const { title, subtitle, rewardAmount, expiryDays = 7, targetMobile = '', campaignName = '' } = req.body;
    const reward = Number(rewardAmount);
    if (!title || !Number.isFinite(reward) || reward < 1 || reward > 5000) {
      return res.status(400).json({
        success: false,
        message: 'Title and a valid reward amount (₹1–₹5,000) are required.',
      });
    }

    const expiresAt = new Date(Date.now() + Math.max(1, Number(expiryDays)) * 24 * 60 * 60 * 1000);
    let targetUsers = [];

    if (String(targetMobile).trim()) {
      const user = await User.findOne({ mobileNumber: String(targetMobile).trim(), role: 'user' });
      if (!user) {
        return res.status(404).json({ success: false, message: 'Target user mobile not found.' });
      }
      targetUsers = [user];
    } else {
      targetUsers = await User.find({ role: 'user', status: { $ne: 'suspended' } }).select('_id');
    }

    if (targetUsers.length === 0) {
      return res.status(400).json({ success: false, message: 'No eligible active users found.' });
    }

    const docs = targetUsers.map((u) => ({
      userId: u._id,
      title: String(title).trim(),
      subtitle: subtitle || 'Special promotional reward card from PropVault Realty',
      sourceType: 'admin_campaign',
      campaignName: campaignName || String(title).trim(),
      rewardAmount: reward,
      expiresAt,
      issueDateKey: `camp_${Date.now()}`,
    }));

    await ScratchCard.insertMany(docs);

    await logAdminAction({
      req,
      action: 'SCRATCH_CAMPAIGN_CREATED',
      targetType: 'ScratchCard',
      summary: `Issued ₹${reward} scratch card "${title}" to ${docs.length} user(s)`,
      details: { count: docs.length, reward },
    });

    return res.status(201).json({
      success: true,
      message: `Issued scratch card to ${docs.length} user(s).`,
      issuedCount: docs.length,
    });
  } catch (err) {
    next(err);
  }
};

exports.updateScratchSettings = async (req, res, next) => {
  try {
    const { welcomeBonus, milestoneBonus, dailyRewardTiers, expiryDays } = req.body;
    const tiers = Array.isArray(dailyRewardTiers)
      ? dailyRewardTiers.map(Number).filter((n) => Number.isFinite(n) && n >= 0)
      : String(dailyRewardTiers || '')
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n) && n >= 0);

    const updated = await PlatformConfig.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          'scratchCardSettings.welcomeBonus': Number(welcomeBonus) || 25,
          'scratchCardSettings.milestoneBonus': Number(milestoneBonus) || 50,
          'scratchCardSettings.expiryDays': Math.max(1, Number(expiryDays) || 7),
          ...(tiers.length > 0 ? { 'scratchCardSettings.dailyRewardTiers': tiers } : {}),
        },
      },
      { new: true, upsert: true }
    );

    await logAdminAction({
      req,
      action: 'SCRATCH_SETTINGS_UPDATED',
      targetType: 'PlatformConfig',
      targetId: updated._id,
      summary: 'Updated scratch card reward tiers and bonuses',
    });

    return res.json({ success: true, message: 'Scratch card settings updated.', config: updated });
  } catch (err) {
    next(err);
  }
};

// ---------------- NOTIFICATIONS & ANNOUNCEMENTS ----------------
exports.listNotifications = async (req, res, next) => {
  try {
    const [announcements, userAlerts] = await Promise.all([
      Announcement.find().sort({ isPinned: -1, publishedAt: -1 }).limit(50),
      UserNotification.find()
        .populate('targetUserId', 'fullName mobileNumber')
        .sort({ createdAt: -1 })
        .limit(50),
    ]);

    return res.json({ success: true, announcements, userAlerts });
  } catch (err) {
    next(err);
  }
};

exports.createNotification = async (req, res, next) => {
  try {
    const { mode, title, summary, tag = 'Update', isPinned = false, targetMobile = '' } = req.body;
    if (!title || !summary) {
      return res.status(400).json({ success: false, message: 'Title and message are required.' });
    }

    if (mode === 'announcement') {
      const announcement = await Announcement.create({
        title: String(title).trim(),
        summary: String(summary).trim(),
        tag,
        isPinned: Boolean(isPinned),
        isActive: true,
      });

      await logAdminAction({
        req,
        action: 'ANNOUNCEMENT_CREATED',
        targetType: 'Announcement',
        targetId: announcement._id,
        summary: `Published announcement "${announcement.title}"`,
      });
      memoryCache.invalidatePrefix('announcements:');

      return res.status(201).json({ success: true, message: 'Announcement published.', announcement });
    }

    let targetUserId = null;
    if (String(targetMobile).trim()) {
      const user = await User.findOne({ mobileNumber: String(targetMobile).trim(), role: 'user' });
      if (!user) {
        return res.status(404).json({ success: false, message: 'Target mobile user not found.' });
      }
      targetUserId = user._id;
    }

    const alert = await UserNotification.create({
      title: String(title).trim(),
      message: String(summary).trim(),
      type: mode === 'promo' ? 'promo' : 'alert',
      targetUserId,
      createdBy: req.admin._id,
    });

    await logAdminAction({
      req,
      action: 'NOTIFICATION_SENT',
      targetType: 'UserNotification',
      targetId: alert._id,
      summary: `Sent ${alert.type} "${alert.title}" (${targetUserId ? 'targeted user' : 'all users'})`,
    });

    return res.status(201).json({ success: true, message: 'Notification sent.', notification: alert });
  } catch (err) {
    next(err);
  }
};

exports.toggleAnnouncement = async (req, res, next) => {
  try {
    const ann = await Announcement.findById(req.params.id);
    if (!ann) {
      return res.status(404).json({ success: false, message: 'Announcement not found.' });
    }
    ann.isActive = !ann.isActive;
    await ann.save();
    memoryCache.invalidatePrefix('announcements:');
    return res.json({ success: true, announcement: ann });
  } catch (err) {
    next(err);
  }
};

exports.updateAnnouncement = async (req, res, next) => {
  try {
    const { title, summary, tag = 'Update', isPinned, isActive } = req.body;
    const cleanTitle = String(title || '').trim();
    const cleanSummary = String(summary || '').trim();
    if (!cleanTitle || !cleanSummary) {
      return res.status(400).json({ success: false, message: 'Title and message are required.' });
    }

    const allowedTags = ['Update', 'New Property', 'Payout', 'Security'];
    const safeTag = allowedTags.includes(tag) ? tag : 'Update';

    const ann = await Announcement.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          title: cleanTitle,
          summary: cleanSummary,
          tag: safeTag,
          ...(isPinned !== undefined ? { isPinned: Boolean(isPinned) } : {}),
          ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
        },
      },
      { new: true }
    );

    if (!ann) {
      return res.status(404).json({ success: false, message: 'Announcement not found.' });
    }

    await logAdminAction({
      req,
      action: 'ANNOUNCEMENT_UPDATED',
      targetType: 'Announcement',
      targetId: ann._id,
      summary: `Updated announcement "${ann.title}"`,
    });
    memoryCache.invalidatePrefix('announcements:');

    return res.json({ success: true, message: 'Announcement updated.', announcement: ann });
  } catch (err) {
    next(err);
  }
};

exports.deleteAnnouncement = async (req, res, next) => {
  try {
    const ann = await Announcement.findByIdAndDelete(req.params.id);
    if (!ann) {
      return res.status(404).json({ success: false, message: 'Announcement not found.' });
    }

    await logAdminAction({
      req,
      action: 'ANNOUNCEMENT_DELETED',
      targetType: 'Announcement',
      targetId: ann._id,
      summary: `Deleted announcement "${ann.title}"`,
    });
    memoryCache.invalidatePrefix('announcements:');

    return res.json({ success: true, message: 'Announcement deleted.' });
  } catch (err) {
    next(err);
  }
};

// ---------------- CSV REPORTS ----------------
function escapeCsv(val) {
  const s = String(val ?? '');
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

exports.exportCsvReport = async (req, res, next) => {
  try {
    const { type = 'transactions' } = req.query;
    let headers = [];
    let rows = [];

    if (type === 'users') {
      const users = await User.find({ role: 'user' }).sort({ createdAt: -1 }).limit(500);
      headers = ['FullName', 'MobileNumber', 'Status', 'KYCStatus', 'WalletBalance', 'TotalDeposited', 'TotalInvested', 'TotalEarnings', 'TotalWithdrawn', 'CreatedAt'];
      rows = users.map((u) => [
        u.fullName,
        u.mobileNumber,
        u.status,
        u.kyc?.status || 'unverified',
        u.walletBalance,
        u.totalDeposited,
        u.totalInvested,
        u.totalEarnings,
        u.totalWithdrawn,
        u.createdAt?.toISOString(),
      ]);
    } else if (type === 'withdrawals') {
      const list = await Withdrawal.find().populate('userId', 'fullName mobileNumber').sort({ createdAt: -1 }).limit(500);
      headers = ['ReferenceCode', 'User', 'Mobile', 'Amount', 'NetAmount', 'Bank', 'IFSC', 'Status', 'CreatedAt'];
      rows = list.map((w) => [
        w.referenceCode,
        w.userId?.fullName || '',
        w.userId?.mobileNumber || '',
        w.amount,
        w.netAmount,
        w.bankSnapshot?.bankName || '',
        w.bankSnapshot?.ifscCode || '',
        w.status,
        w.createdAt?.toISOString(),
      ]);
    } else if (type === 'investments') {
      const list = await Investment.find().populate('userId', 'fullName mobileNumber').sort({ createdAt: -1 }).limit(500);
      headers = ['PlanName', 'User', 'Mobile', 'InvestedAmount', 'DurationDays', 'YieldCredited', 'Status', 'StartDate', 'MaturityDate'];
      rows = list.map((i) => [
        i.planSnapshot?.name || '',
        i.userId?.fullName || '',
        i.userId?.mobileNumber || '',
        i.investedAmount,
        i.planSnapshot?.durationDays || 0,
        i.totalYieldCredited || 0,
        i.status,
        i.startDate?.toISOString(),
        i.maturityDate?.toISOString(),
      ]);
    } else if (type === 'commissions') {
      const list = await Commission.find()
        .populate('beneficiaryUserId', 'fullName mobileNumber referralCode')
        .populate('sourceUserId', 'fullName mobileNumber')
        .sort({ createdAt: -1 })
        .limit(500);
      headers = ['Beneficiary', 'BeneficiaryMobile', 'ReferralName', 'PlanName', 'PurchaseAmount', 'Level', 'RatePercent', 'CommissionAmount', 'Status', 'CreatedAt'];
      rows = list.map((c) => [
        c.beneficiaryUserId?.fullName || '',
        c.beneficiaryUserId?.mobileNumber || '',
        c.referralName || c.sourceUserId?.fullName || '',
        c.planName,
        c.purchaseAmount,
        c.level,
        c.ratePercent,
        c.commissionAmount,
        c.status,
        c.createdAt?.toISOString(),
      ]);
    } else if (type === 'referrals') {
      const list = await Referral.find()
        .populate('referrerId', 'fullName mobileNumber referralCode')
        .populate('referredUserId', 'fullName mobileNumber')
        .sort({ createdAt: -1 })
        .limit(500);
      headers = ['Referrer', 'ReferrerCode', 'ReferredUser', 'ReferredMobile', 'Status', 'PlanName', 'PurchaseAmount', 'QualifiedAt', 'RegisteredAt'];
      rows = list.map((r) => [
        r.referrerId?.fullName || '',
        r.referralCodeUsed,
        r.referredName || r.referredUserId?.fullName || '',
        r.referredMobileMasked || '',
        r.status,
        r.qualifyingPlanName || '',
        r.purchaseAmount || 0,
        r.qualifiedAt ? r.qualifiedAt.toISOString() : '',
        r.createdAt?.toISOString(),
      ]);
    } else {
      const list = await Transaction.find().populate('userId', 'fullName mobileNumber').sort({ createdAt: -1 }).limit(500);
      headers = ['Type', 'Direction', 'User', 'Mobile', 'Amount', 'BalanceAfter', 'Status', 'Title', 'ReferenceId', 'CreatedAt'];
      rows = list.map((t) => [
        t.type,
        t.direction,
        t.userId?.fullName || '',
        t.userId?.mobileNumber || '',
        t.amount,
        t.balanceAfter,
        t.status,
        t.title,
        t.referenceId,
        t.createdAt?.toISOString(),
      ]);
    }

    const csv = [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\n');

    await logAdminAction({
      req,
      action: 'CSV_REPORT_EXPORTED',
      targetType: 'Report',
      summary: `Exported ${type} CSV report (${rows.length} rows)`,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="propvault_${type}_report.csv"`);
    return res.send(csv);
  } catch (err) {
    next(err);
  }
};
