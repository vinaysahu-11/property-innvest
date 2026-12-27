const mongoose = require('mongoose');

const userNotificationSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['announcement', 'alert', 'promo'],
      default: 'alert',
    },
    targetUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    isRead: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

userNotificationSchema.index({ isActive: 1, targetUserId: 1, createdAt: -1 });

module.exports = mongoose.model('UserNotification', userNotificationSchema);
