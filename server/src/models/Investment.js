const mongoose = require('mongoose');

const investmentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PropertyPlan',
      required: true,
    },
    planSnapshot: {
      name: String,
      subtitle: String,
      location: String,
      category: String,
      imageUrl: String,
      investmentAmount: Number,
      durationDays: Number,
      expectedDailyReturn: Number,
      expectedTotalReturn: Number,
      payoutFrequency: String,
    },
    investedAmount: {
      type: Number,
      required: true,
      min: 100,
    },
    startDate: {
      type: Date,
      required: true,
    },
    maturityDate: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ['active', 'matured', 'cancelled'],
      default: 'active',
      index: true,
    },
    daysCredited: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalYieldCredited: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastCreditedAt: {
      type: Date,
      default: null,
    },
    maturedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

investmentSchema.index({ userId: 1, createdAt: -1 });
investmentSchema.index({ userId: 1, status: 1, createdAt: -1 });
investmentSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Investment', investmentSchema);
