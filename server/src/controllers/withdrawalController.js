const Withdrawal = require('../models/Withdrawal');
const BankAccount = require('../models/BankAccount');
const BonusLedger = require('../models/BonusLedger');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const PlatformConfig = require('../models/PlatformConfig');
const businessRules = require('../config/businessRules');
const { ensureLegacyBankMigrated } = require('./bankAccountController');
const { computeWithdrawalEligibility } = require('../utils/eligibilityUtils');
const { settleMaturedInvestmentsForUser } = require('../utils/yieldSettlement');

const STATUS_LABELS = {
  pending: 'Pending',
  processing: 'Pending',
  approved: 'Approved – Awaiting Manual Payment',
  paid: 'Paid – Transfer Completed',
  rejected: 'Rejected',
};

const USER_STATUS_LABELS = {
  ...STATUS_LABELS,
  approved: 'Approved',
};

function sanitizeUserWithdrawalNote(text) {
  if (!text) return text;
  let cleaned = String(text);
  cleaned = cleaned.replace(/Approved(?:\s+by\s+admin)?\s*[—–-]\s*awaiting manual (?:bank )?transfer/gi, 'Approved');
  cleaned = cleaned.replace(/Manual (bank )?transfer completed/gi, 'Bank transfer completed');
  cleaned = cleaned.replace(/\bmanual\b\s*/gi, '');
  return cleaned.replace(/\s{2,}/g, ' ').trim();
}

function serializeWithdrawal(doc, labels, { sanitizeForUser = false } = {}) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const statusTimeline =
    sanitizeForUser && Array.isArray(obj.statusTimeline)
      ? obj.statusTimeline.map((step) => ({
          ...step,
          label: step.status === 'approved' ? labels.approved : step.label,
          note: sanitizeUserWithdrawalNote(step.note),
        }))
      : obj.statusTimeline;
  return {
    ...obj,
    ...(sanitizeForUser && obj.remarks ? { remarks: sanitizeUserWithdrawalNote(obj.remarks) } : {}),
    requestId: obj.requestId || obj.referenceCode,
    statusLabel: labels[obj.status] || obj.status,
    statusTimeline,
  };
}

function formatWithdrawalForUser(doc) {
  return serializeWithdrawal(doc, USER_STATUS_LABELS, { sanitizeForUser: true });
}

function formatWithdrawalForAdmin(doc) {
  return serializeWithdrawal(doc, STATUS_LABELS);
}

async function generateSequentialRequestId() {
  const cfg = await PlatformConfig.findOneAndUpdate(
    { key: 'default' },
    { $inc: { withdrawalCounter: 1 } },
    { new: true, upsert: true }
  );
  const seq = cfg?.withdrawalCounter || 1;
  return `WD${String(seq).padStart(3, '0')}`;
}

async function refreshSettledUser(reqUser) {
  const settled = await settleMaturedInvestmentsForUser(reqUser._id);
  if (settled.settledCount > 0) {
    const fresh = await User.findById(reqUser._id);
    if (fresh) return fresh;
  }
  return reqUser;
}

exports.getWithdrawalConfig = async (req, res, next) => {
  try {
    const activeUser = await refreshSettledUser(req.user);
    const eligibility = await computeWithdrawalEligibility(activeUser);
    return res.json({
      success: true,
      rules: businessRules.WITHDRAWAL,
      eligibility,
    });
  } catch (err) {
    next(err);
  }
};

exports.getWithdrawalEligibility = async (req, res, next) => {
  try {
    const activeUser = await refreshSettledUser(req.user);
    const eligibility = await computeWithdrawalEligibility(activeUser);
    return res.json({
      success: true,
      eligibility,
    });
  } catch (err) {
    next(err);
  }
};

exports.createWithdrawal = async (req, res, next) => {
  try {
    const amount = Number(req.body.amount);
    const { bankAccountId, idempotencyKey } = req.body;
    const { MIN_AMOUNT, MAX_AMOUNT, FEE_PERCENT } = businessRules.WITHDRAWAL;

    if (!Number.isFinite(amount) || amount < MIN_AMOUNT || amount > MAX_AMOUNT) {
      return res.status(400).json({
        success: false,
        message: `Withdrawal amount must be between ₹${MIN_AMOUNT.toLocaleString('en-IN')} and ₹${MAX_AMOUNT.toLocaleString('en-IN')}.`,
      });
    }

    if (idempotencyKey) {
      const existingIdem = await Withdrawal.findOne({ idempotencyKey: String(idempotencyKey) });
      if (existingIdem) {
        return res.status(409).json({
          success: false,
          message: 'Duplicate withdrawal submission detected.',
          withdrawal: formatWithdrawalForUser(existingIdem),
        });
      }
    }

    await ensureLegacyBankMigrated(req.user);

    let bankAccount = null;
    if (bankAccountId) {
      bankAccount = await BankAccount.findOne({ _id: bankAccountId, userId: req.user._id });
    } else {
      const userAccounts = await BankAccount.find({ userId: req.user._id }).sort({ createdAt: -1 });
      if (userAccounts.length === 1) {
        bankAccount = userAccounts[0];
      } else if (userAccounts.length > 1) {
        return res.status(400).json({
          success: false,
          message: 'Please select a saved bank account for your withdrawal.',
        });
      }
    }

    if (!bankAccount) {
      return res.status(400).json({
        success: false,
        code: 'BANK_DETAILS_REQUIRED',
        message: 'Please add and select a saved bank account before submitting a withdrawal request.',
      });
    }

    const roundedAmount = Math.round(amount);

    const activeUser = await refreshSettledUser(req.user);
    const eligibility = await computeWithdrawalEligibility(activeUser);
    if (!eligibility.referralTargetMet) {
      return res.status(403).json({
        success: false,
        code: 'REFERRAL_TARGET_NOT_MET',
        message: `Referral target not met (${eligibility.successfulReferrals}/${eligibility.requiredReferrals} verified referral deposits completed).`,
        eligibility,
      });
    }
    if (!eligibility.clearedCommissionCheckMet) {
      return res.status(403).json({
        success: false,
        code: 'CLEARED_COMMISSION_REQUIRED',
        message: 'Awaiting cleared referral commission approval before requesting a withdrawal.',
        eligibility,
      });
    }
    if (roundedAmount > eligibility.withdrawableBalance) {
      return res.status(400).json({
        success: false,
        code: 'INSUFFICIENT_WITHDRAWABLE_BALANCE',
        message: `Withdrawable balance is ₹${eligibility.withdrawableBalance.toLocaleString('en-IN')}. Promotional bonus (₹${eligibility.bonusBalance.toLocaleString('en-IN')}) is excluded unless authorized.`,
        eligibility,
      });
    }

    // Guard against accidental double-clicks within 15 seconds for identical bank+amount
    const recentDup = await Withdrawal.findOne({
      userId: activeUser._id,
      bankAccountId: bankAccount._id,
      amount: roundedAmount,
      status: 'pending',
      createdAt: { $gte: new Date(Date.now() - 15000) },
    });
    if (recentDup) {
      return res.status(409).json({
        success: false,
        message: `A withdrawal request (${recentDup.requestId || recentDup.referenceCode}) for this amount was just submitted.`,
      });
    }

    const feeAmount = Math.round((roundedAmount * FEE_PERCENT) / 100);
    const netAmount = roundedAmount - feeAmount;

    const currentWallet = Number(activeUser.walletBalance || 0);
    const fromBonus = eligibility.allowBonusWithdrawal && currentWallet < roundedAmount
      ? Math.min(Number(activeUser.bonusBalance || 0), roundedAmount - currentWallet)
      : 0;
    const fromWallet = roundedAmount - fromBonus;

    // Atomically reserve eligible funds until rejection or completed manual payment
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: req.user._id,
        walletBalance: { $gte: fromWallet },
        ...(fromBonus > 0 ? { bonusBalance: { $gte: fromBonus } } : {}),
      },
      {
        $inc: {
          walletBalance: -fromWallet,
          ...(fromBonus > 0 ? { bonusBalance: -fromBonus } : {}),
          totalWithdrawn: roundedAmount,
        },
      },
      { new: true }
    );

    if (!updatedUser) {
      return res.status(400).json({
        success: false,
        message: 'Insufficient eligible withdrawable balance for this withdrawal.',
      });
    }

    const requestId = await generateSequentialRequestId();
    const referenceCode = `${requestId}-${Date.now().toString().slice(-6)}`;

    if (fromBonus > 0) {
      await BonusLedger.create({
        userId: req.user._id,
        type: 'admin_adjustment',
        direction: 'debit',
        amount: fromBonus,
        balanceAfter: updatedUser.bonusBalance,
        isWithdrawable: true,
        description: `Authorized bonus portion used in withdrawal ${requestId}`,
        referenceId: referenceCode,
      });
    }

    const withdrawal = await Withdrawal.create({
      userId: req.user._id,
      bankAccountId: bankAccount._id,
      amount: roundedAmount,
      feeAmount,
      netAmount,
      bankSnapshot: {
        accountCode: bankAccount.accountCode,
        accountHolderName: bankAccount.accountHolderName,
        accountNumberMasked: bankAccount.accountNumberMasked,
        accountNumberLast4: bankAccount.accountNumberLast4,
        ifscCode: bankAccount.ifscCode,
        bankName: bankAccount.bankName,
        upiId: bankAccount.upiId || '',
      },
      status: 'pending',
      requestId,
      referenceCode,
      ...(idempotencyKey ? { idempotencyKey: String(idempotencyKey) } : {}),
      eligibilitySnapshot: {
        successfulReferrals: eligibility.successfulReferrals,
        requiredReferrals: eligibility.requiredReferrals,
        clearedCommissionBalance: eligibility.clearedCommissionBalance,
        bonusBalanceExcluded: fromBonus > 0 ? 0 : eligibility.excludedBonusBalance,
      },
      remarks: 'Submitted for review & bank transfer',
      statusTimeline: [
        {
          status: 'pending',
          label: STATUS_LABELS.pending,
          note: `Requested ₹${roundedAmount.toLocaleString('en-IN')} to ${bankAccount.bankName} (${bankAccount.accountNumberMasked}). Funds reserved.`,
          timestamp: new Date(),
        },
      ],
    });

    await Transaction.create({
      userId: req.user._id,
      type: 'withdrawal_request',
      direction: 'debit',
      amount: roundedAmount,
      balanceAfter: updatedUser.walletBalance,
      status: 'pending',
      title: `Withdrawal ${requestId} · ${bankAccount.bankName}`,
      description: `Ref ${referenceCode} · A/C ${bankAccount.accountNumberMasked} (${bankAccount.ifscCode})`,
      referenceId: referenceCode,
      meta: {
        withdrawalId: withdrawal._id,
        requestId,
        netAmount,
        feeAmount,
      },
    });

    return res.status(201).json({
      success: true,
      message: `Withdrawal request ${requestId} (₹${roundedAmount.toLocaleString('en-IN')}) submitted successfully.`,
      withdrawal: formatWithdrawalForUser(withdrawal),
      walletBalance: updatedUser.walletBalance,
    });
  } catch (err) {
    next(err);
  }
};

exports.listWithdrawals = async (req, res, next) => {
  try {
    const withdrawals = await Withdrawal.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50).lean();
    return res.json({
      success: true,
      withdrawals: withdrawals.map(formatWithdrawalForUser),
    });
  } catch (err) {
    next(err);
  }
};

exports.STATUS_LABELS = STATUS_LABELS;
exports.USER_STATUS_LABELS = USER_STATUS_LABELS;
exports.formatWithdrawalForUser = formatWithdrawalForUser;
exports.formatWithdrawalForAdmin = formatWithdrawalForAdmin;
