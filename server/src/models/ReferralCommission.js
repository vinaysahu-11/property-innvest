const mongoose = require('mongoose');

const referralCommissionSchema = new mongoose.Schema(
  {
    beneficiaryUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sourceUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    sourceMobileMasked: {
      type: String,
      required: true,
    },
    investmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Investment',
      required: true,
    },
    level: {
      type: Number,
      enum: [1, 2, 3],
      required: true,
    },
    ratePercent: {
      type: Number,
      required: true,
    },
    baseAmount: {
      type: Number,
      required: true,
    },
    commissionAmount: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: ['credited', 'pending'],
      default: 'credited',
    },
  },
  { timestamps: true }
);

referralCommissionSchema.index(
  { beneficiaryUserId: 1, investmentId: 1, level: 1 },
  { unique: true }
);

module.exports = mongoose.model('ReferralCommission', referralCommissionSchema);
