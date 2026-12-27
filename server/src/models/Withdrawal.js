const mongoose = require('mongoose');

const withdrawalSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 200,
    },
    feeAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    netAmount: {
      type: Number,
      required: true,
      min: 1,
    },
    bankAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BankAccount',
      default: null,
    },
    bankSnapshot: {
      accountCode: String,
      accountHolderName: String,
      accountNumberMasked: String,
      accountNumberLast4: String,
      ifscCode: String,
      bankName: String,
      upiId: String,
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'approved', 'paid', 'rejected'],
      default: 'pending',
      index: true,
    },
    requestId: {
      type: String,
      default: '',
      index: true,
    },
    referenceCode: {
      type: String,
      required: true,
      unique: true,
    },
    idempotencyKey: {
      type: String,
      sparse: true,
      unique: true,
    },
    utrNumber: {
      type: String,
      trim: true,
      default: '',
    },
    transferDate: {
      type: Date,
      default: null,
    },
    paymentProofUrl: {
      type: String,
      default: '',
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    remarks: {
      type: String,
      default: 'Pending review for bank transfer',
    },
    statusTimeline: [
      {
        status: String,
        label: String,
        note: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
    processedAt: {
      type: Date,
      default: null,
    },
    eligibilitySnapshot: {
      successfulReferrals: { type: Number, default: 0 },
      requiredReferrals: { type: Number, default: 5 },
      clearedCommissionBalance: { type: Number, default: 0 },
      bonusBalanceExcluded: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

withdrawalSchema.index({ userId: 1, createdAt: -1 });
withdrawalSchema.index({ userId: 1, status: 1 });
withdrawalSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Withdrawal', withdrawalSchema);
