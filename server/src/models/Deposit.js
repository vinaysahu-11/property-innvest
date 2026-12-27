const mongoose = require('mongoose');

const depositSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    rechargeOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RechargeOrder',
      required: true,
      unique: true,
    },
    razorpayOrderId: {
      type: String,
      required: true,
      trim: true,
    },
    razorpayPaymentId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
    },
    transactionFee: {
      type: Number,
      default: 0,
      min: 0,
    },
    gstAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    payableAmount: {
      type: Number,
      required: true,
      min: 1,
    },
    paymentMethod: {
      type: String,
      default: 'razorpay',
    },
    status: {
      type: String,
      enum: ['verified', 'refunded'],
      default: 'verified',
    },
    verifiedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

depositSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('Deposit', depositSchema);
