const mongoose = require('mongoose');

const bankAccountSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    accountCode: {
      type: String,
      required: true,
      unique: true,
    },
    accountHolderName: {
      type: String,
      required: true,
      trim: true,
    },
    bankName: {
      type: String,
      required: true,
      trim: true,
    },
    accountNumber: {
      type: String,
      required: true,
      trim: true,
      select: false,
    },
    accountNumberMasked: {
      type: String,
      required: true,
    },
    accountNumberLast4: {
      type: String,
      required: true,
    },
    ifscCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    upiId: {
      type: String,
      trim: true,
      default: '',
    },
    isLocked: {
      type: Boolean,
      default: true,
      immutable: true,
    },
  },
  { timestamps: true }
);

bankAccountSchema.index({ userId: 1, accountNumber: 1, ifscCode: 1 }, { unique: true });

module.exports = mongoose.model('BankAccount', bankAccountSchema);
