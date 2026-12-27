const mongoose = require('mongoose');

const referralSchema = new mongoose.Schema(
  {
    referrerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    referredUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    referredName: {
      type: String,
      trim: true,
      default: 'Investor',
    },
    referredMobileMasked: {
      type: String,
      default: '',
    },
    referralCodeUsed: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    level: {
      type: Number,
      default: 1,
      min: 1,
    },
    status: {
      type: String,
      enum: ['registered', 'qualified'],
      default: 'registered',
      index: true,
    },
    qualifyingInvestmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Investment',
      default: null,
    },
    qualifyingDepositId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deposit',
      default: null,
    },
    qualifyingPlanName: {
      type: String,
      default: '',
    },
    purchaseAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    depositAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    qualifiedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

referralSchema.index({ referrerId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Referral', referralSchema);
