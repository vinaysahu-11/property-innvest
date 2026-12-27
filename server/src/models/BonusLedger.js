const mongoose = require('mongoose');

const bonusLedgerSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['signup_bonus', 'promo_credit', 'plan_usage', 'admin_adjustment', 'expiry'],
      required: true,
    },
    direction: {
      type: String,
      enum: ['credit', 'debit'],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    balanceAfter: {
      type: Number,
      required: true,
      min: 0,
    },
    isWithdrawable: {
      type: Boolean,
      default: false,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    referenceId: {
      type: String,
      default: '',
      trim: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

bonusLedgerSchema.index(
  { userId: 1, type: 1 },
  { unique: true, partialFilterExpression: { type: 'signup_bonus' } }
);
bonusLedgerSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('BonusLedger', bonusLedgerSchema);
