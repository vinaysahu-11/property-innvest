const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ScratchCard = require('../models/ScratchCard');
const BonusLedger = require('../models/BonusLedger');
const Referral = require('../models/Referral');
const generateToken = require('../utils/generateToken');
const businessRules = require('../config/businessRules');
const { getPlatformRules } = require('../utils/eligibilityUtils');
const { settleMaturedInvestmentsForUser } = require('../utils/yieldSettlement');
const {
  normalizeMobileNumber,
  isValidMobileNumber,
  generateUniqueReferralCode,
  maskMobileNumber,
} = require('../utils/formatters');

function serializeUser(user) {
  return {
    id: user._id,
    fullName: user.fullName,
    mobileNumber: user.mobileNumber,
    maskedMobile: maskMobileNumber(user.mobileNumber),
    referralCode: user.referralCode,
    walletBalance: user.walletBalance,
    bonusBalance: user.bonusBalance || 0,
    clearedCommissionBalance: user.clearedCommissionBalance || 0,
    pendingCommissionBalance: user.pendingCommissionBalance || 0,
    successfulReferralsCount: user.successfulReferralsCount || 0,
    totalDeposited: user.totalDeposited,
    totalWithdrawn: user.totalWithdrawn,
    totalInvested: user.totalInvested,
    totalEarnings: user.totalEarnings,
    totalReferralCommission: user.totalReferralCommission,
    bankDetails: user.bankDetails || {},
    kyc: user.kyc || { status: 'unverified' },
    createdAt: user.createdAt,
  };
}

exports.register = async (req, res, next) => {
  try {
    const { fullName, mobileNumber, password, recoveryPin, referralCode: inviteCode } = req.body;

    const normalizedMobile = normalizeMobileNumber(mobileNumber);
    if (!isValidMobileNumber(normalizedMobile)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid 10-digit mobile number.',
      });
    }

    if (!password || String(password).length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.',
      });
    }

    const pinStr = String(recoveryPin || '').trim();
    if (!/^\d{4,6}$/.test(pinStr)) {
      return res.status(400).json({
        success: false,
        message: 'Please set a 4 to 6 digit numeric Security Recovery PIN (used if you forget your password).',
      });
    }

    const existing = await User.findOne({ mobileNumber: normalizedMobile });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this mobile number already exists.',
      });
    }

    let referredBy = null;
    let referralPath = [];
    let cleanInviteCode = '';

    if (inviteCode && String(inviteCode).trim()) {
      cleanInviteCode = String(inviteCode).trim().toUpperCase();
      const inviter = await User.findOne({ referralCode: cleanInviteCode });
      if (!inviter) {
        return res.status(400).json({
          success: false,
          message: 'Invalid referral code. Leave blank or check with your sponsor.',
        });
      }
      if (inviter.mobileNumber === normalizedMobile) {
        return res.status(400).json({
          success: false,
          message: 'Self-referral is not permitted.',
        });
      }
      referredBy = inviter._id;
      referralPath = [inviter._id, ...(inviter.referralPath || [])].slice(0, 3);
    }

    const rules = await getPlatformRules();
    const signupBonusAmount =
      rules.signupBonus.enabled && rules.signupBonus.amount > 0 ? Number(rules.signupBonus.amount) : 0;

    const [passwordHash, recoveryPinHash, myReferralCode] = await Promise.all([
      bcrypt.hash(String(password), 10),
      bcrypt.hash(pinStr, 10),
      generateUniqueReferralCode(),
    ]);

    const user = await User.create({
      fullName: fullName && String(fullName).trim() ? String(fullName).trim() : `Investor ${normalizedMobile.slice(-4)}`,
      mobileNumber: normalizedMobile,
      passwordHash,
      recoveryPinHash,
      referralCode: myReferralCode,
      referredBy,
      referralPath,
      bonusBalance: signupBonusAmount,
    });

    // Credit promotional signup bonus into separate BonusLedger (non-withdrawable unless authorized)
    if (signupBonusAmount > 0) {
      await BonusLedger.create({
        userId: user._id,
        type: 'signup_bonus',
        direction: 'credit',
        amount: signupBonusAmount,
        balanceAfter: signupBonusAmount,
        isWithdrawable: Boolean(rules.signupBonus.withdrawable),
        description: `Promotional ₹${signupBonusAmount} welcome signup bonus`,
        referenceId: `SIGNUP_${user._id}`,
        metadata: { usageRestrictionNote: rules.signupBonus.usageRestrictionNote },
      });
    }

    // Track referred registration separately (no commission is created on signup alone)
    if (referredBy) {
      await Referral.create({
        referrerId: referredBy,
        referredUserId: user._id,
        referredName: user.fullName,
        referredMobileMasked: maskMobileNumber(user.mobileNumber),
        referralCodeUsed: cleanInviteCode,
        level: 1,
        status: 'registered',
      });
    }

    // Issue welcome promotional scratch card (user must scratch & claim in UI)
    const expiresAt = new Date(Date.now() + businessRules.SCRATCH_CARD.EXPIRY_DAYS * 24 * 60 * 60 * 1000);
    await ScratchCard.create({
      userId: user._id,
      title: 'Welcome Investor Bonus',
      subtitle: 'Thank you for joining PropVault Realty. Scratch to claim your welcome card!',
      sourceType: 'welcome',
      rewardAmount: businessRules.SCRATCH_CARD.WELCOME_BONUS,
      expiresAt,
      issueDateKey: 'welcome',
    });

    const token = generateToken(user._id);
    return res.status(201).json({
      success: true,
      message: 'Account registered successfully.',
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { mobileNumber, password } = req.body;
    const normalizedMobile = normalizeMobileNumber(mobileNumber);

    if (!isValidMobileNumber(normalizedMobile) || !password) {
      return res.status(400).json({
        success: false,
        message: 'Valid 10-digit mobile number and password are required.',
      });
    }

    const user = await User.findOne({ mobileNumber: normalizedMobile }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid mobile number or password.',
      });
    }

    if (user.status === 'suspended') {
      return res.status(403).json({
        success: false,
        message: 'This account has been suspended. Please contact administrator support.',
      });
    }

    const isMatch = await bcrypt.compare(String(password), user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid mobile number or password.',
      });
    }

    const token = generateToken(user._id);
    return res.json({
      success: true,
      message: 'Logged in successfully.',
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
};

exports.forgotPassword = async (req, res, next) => {
  try {
    const { mobileNumber, recoveryPin, newPassword } = req.body;
    const normalizedMobile = normalizeMobileNumber(mobileNumber);

    if (!isValidMobileNumber(normalizedMobile)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid 10-digit mobile number.',
      });
    }

    if (!recoveryPin || !/^\d{4,6}$/.test(String(recoveryPin).trim())) {
      return res.status(400).json({
        success: false,
        message: 'Please enter your 4 to 6 digit Security Recovery PIN.',
      });
    }

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters long.',
      });
    }

    const user = await User.findOne({ mobileNumber: normalizedMobile }).select('+recoveryPinHash');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No account found for this mobile number.',
      });
    }

    const pinValid = await bcrypt.compare(String(recoveryPin).trim(), user.recoveryPinHash);
    if (!pinValid) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect Security Recovery PIN.',
      });
    }

    user.passwordHash = await bcrypt.hash(String(newPassword), 10);
    await user.save();

    return res.json({
      success: true,
      message: 'Password updated successfully. You can now sign in with your new password.',
    });
  } catch (err) {
    next(err);
  }
};

exports.getMe = async (req, res, next) => {
  try {
    const settled = await settleMaturedInvestmentsForUser(req.user._id);
    const activeUser = settled.settledCount > 0 ? (await User.findById(req.user._id)) || req.user : req.user;
    return res.json({
      success: true,
      user: serializeUser(activeUser),
    });
  } catch (err) {
    next(err);
  }
};

exports.serializeUser = serializeUser;
