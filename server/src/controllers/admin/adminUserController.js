const User = require('../../models/User');
const Investment = require('../../models/Investment');
const Transaction = require('../../models/Transaction');
const Commission = require('../../models/Commission');
const Referral = require('../../models/Referral');
const BonusLedger = require('../../models/BonusLedger');
const { computeWithdrawalEligibility } = require('../../utils/eligibilityUtils');
const { logAdminAction } = require('../../utils/auditLogger');

exports.listUsers = async (req, res, next) => {
  try {
    const { search = '', status = 'all', kycStatus = 'all', page = 1, limit = 30 } = req.query;
    const filter = { role: 'user' };

    if (status === 'active') {
      filter.status = { $ne: 'suspended' };
    } else if (status === 'suspended') {
      filter.status = 'suspended';
    }
    if (kycStatus !== 'all' && ['unverified', 'pending', 'verified', 'rejected'].includes(kycStatus)) {
      filter['kyc.status'] = kycStatus;
    }
    if (search.trim()) {
      const rx = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ fullName: rx }, { mobileNumber: rx }, { referralCode: rx }];
    }

    const parsedLimit = Math.min(100, Math.max(1, Number(limit) || 30));
    const parsedPage = Math.max(1, Number(page) || 1);

    const [users, total] = await Promise.all([
      User.find(filter)
        .select('-passwordHash -recoveryPinHash')
        .sort({ createdAt: -1 })
        .skip((parsedPage - 1) * parsedLimit)
        .limit(parsedLimit),
      User.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      users,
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

exports.getUserDetails = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-passwordHash -recoveryPinHash')
      .populate('referredBy', 'fullName mobileNumber referralCode');

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const [investments, transactions, referralsMade, commissionsEarned, bonusLedger, eligibility] = await Promise.all([
      Investment.find({ userId: user._id }).sort({ createdAt: -1 }).limit(50),
      Transaction.find({ userId: user._id }).sort({ createdAt: -1 }).limit(50),
      Referral.find({ referrerId: user._id }).sort({ createdAt: -1 }).limit(50),
      Commission.find({ beneficiaryUserId: user._id }).sort({ createdAt: -1 }).limit(50),
      BonusLedger.find({ userId: user._id }).sort({ createdAt: -1 }).limit(30),
      computeWithdrawalEligibility(user),
    ]);

    return res.json({
      success: true,
      user,
      investments,
      transactions,
      referralsMade,
      commissionsEarned,
      bonusLedger,
      eligibility,
    });
  } catch (err) {
    next(err);
  }
};

exports.updateUserStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['active', 'suspended'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be active or suspended.' });
    }

    const user = await User.findOne({ _id: req.params.id, role: 'user' });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }

    const prevStatus = user.status;
    user.status = status;
    await user.save();

    await logAdminAction({
      req,
      action: 'USER_STATUS_UPDATED',
      targetType: 'User',
      targetId: user._id,
      summary: `Changed status of ${user.mobileNumber} from ${prevStatus} to ${status}`,
      details: { prevStatus, newStatus: status },
    });

    return res.json({
      success: true,
      message: `Account ${status === 'suspended' ? 'suspended' : 'activated'} successfully.`,
      user,
    });
  } catch (err) {
    next(err);
  }
};

exports.updateUserEligibility = async (req, res, next) => {
  try {
    const rawOverride = req.body.referralTargetOverride;
    let parsedOverride = null;
    if (rawOverride !== null && rawOverride !== undefined && String(rawOverride).trim() !== '') {
      parsedOverride = Number(rawOverride);
      if (!Number.isFinite(parsedOverride) || parsedOverride < 0 || parsedOverride > 100) {
        return res.status(400).json({
          success: false,
          message: 'Referral target override must be between 0 and 100, or blank for global default.',
        });
      }
      parsedOverride = Math.round(parsedOverride);
    }

    const user = await User.findOne({ _id: req.params.id, role: 'user' });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }

    user.referralTargetOverride = parsedOverride;
    await user.save();

    const eligibility = await computeWithdrawalEligibility(user);

    await logAdminAction({
      req,
      action: 'USER_ELIGIBILITY_UPDATED',
      targetType: 'User',
      targetId: user._id,
      summary: `Updated withdrawal referral target override for ${user.mobileNumber} to ${parsedOverride === null ? 'global default' : parsedOverride}`,
    });

    return res.json({
      success: true,
      message:
        parsedOverride === null
          ? 'Reset to global referral target.'
          : `Set custom referral target (${parsedOverride}) for ${user.fullName}.`,
      user,
      eligibility,
    });
  } catch (err) {
    next(err);
  }
};
