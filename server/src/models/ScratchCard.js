const mongoose = require('mongoose');

const scratchCardSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
    },
    subtitle: {
      type: String,
      default: 'Scratch to reveal your configured wallet reward',
    },
    sourceType: {
      type: String,
      enum: ['welcome', 'daily_checkin', 'investment_milestone', 'admin_campaign'],
      required: true,
    },
    campaignName: {
      type: String,
      default: '',
    },
    rewardAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    isScratched: {
      type: Boolean,
      default: false,
    },
    scratchedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    issueDateKey: {
      type: String,
      default: '',
    },
    cycleDay: {
      type: Number,
      default: null,
    },
  },
  { timestamps: true }
);

scratchCardSchema.index({ userId: 1, sourceType: 1, issueDateKey: 1 });

module.exports = mongoose.model('ScratchCard', scratchCardSchema);
