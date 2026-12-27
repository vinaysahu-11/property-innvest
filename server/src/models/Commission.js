const mongoose = require('mongoose');

const commissionSchema = new mongoose.Schema(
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
      index: true,
    },
    referralId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Referral',
      default: null,
    },
    investmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Investment',
      default: null,
      index: true,
    },
    depositId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deposit',
      default: null,
      index: true,
    },
    referralName: {
      type: String,
      required: true,
      trim: true,
    },
    sourceMobileMasked: {
      type: String,
      default: '',
    },
    planName: {
      type: String,
      default: '',
    },
    purchaseAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    level: {
      type: Number,
      required: true,
      enum: [1, 2, 3],
    },
    ratePercent: {
      type: Number,
      required: true,
      min: 0,
    },
    commissionAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      default: '',
      trim: true,
    },
    creditedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

commissionSchema.index(
  { beneficiaryUserId: 1, investmentId: 1, level: 1 },
  { unique: true, partialFilterExpression: { investmentId: { $type: 'objectId' } } }
);
commissionSchema.index(
  { beneficiaryUserId: 1, sourceUserId: 1 },
  {
    name: 'uniq_beneficiary_source_deposit_comm',
    unique: true,
    partialFilterExpression: { depositId: { $type: 'objectId' } },
  }
);
commissionSchema.index({ beneficiaryUserId: 1, status: 1, createdAt: -1 });
commissionSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Commission', commissionSchema);
