const mongoose = require('mongoose');

const platformConfigSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'default',
    },
    referralRates: {
      level1: { type: Number, default: 10 },
      level2: { type: Number, default: 5 },
      level3: { type: Number, default: 2 },
    },
    referralDisclosure: {
      type: String,
      default:
        'Refer unlimited friends to earn ₹15 per verified referral deposit. Once your first property plan completes its duration, 5 verified referral deposits unlock bank withdrawals.',
    },
    signupBonusSettings: {
      enabled: { type: Boolean, default: true },
      amount: { type: Number, default: 50, min: 0 },
      withdrawable: { type: Boolean, default: false },
      usageRestrictionNote: {
        type: String,
        default:
          'Promotional signup bonus is tracked in a dedicated bonus ledger and excluded from cash withdrawals unless explicitly authorized.',
      },
    },
    minDepositAmount: {
      type: Number,
      default: 250,
      min: 1,
    },
    referralTargetSettings: {
      requiredReferrals: { type: Number, default: 5, min: 0 },
      enforceForWithdrawal: { type: Boolean, default: true },
      requireFirstPlanCompletion: { type: Boolean, default: true },
    },
    commissionSettings: {
      mode: { type: String, enum: ['flat_deposit', 'percentage'], default: 'flat_deposit' },
      flatCommissionAmount: { type: Number, default: 15, min: 0 },
      requireAdminApproval: { type: Boolean, default: false },
      eligiblePlanMinAmount: { type: Number, default: 199, min: 0 },
    },
    scratchCardSettings: {
      welcomeBonus: { type: Number, default: 25 },
      milestoneBonus: { type: Number, default: 50 },
      dailyRewardTiers: { type: [Number], default: [2, 3, 5, 7, 9, 11, 13, 15, 18, 20] },
      expiryDays: { type: Number, default: 7 },
    },
    withdrawalCounter: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('PlatformConfig', platformConfigSchema);
