const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
    },
    tag: {
      type: String,
      enum: ['Update', 'New Property', 'Payout', 'Security'],
      default: 'Update',
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    publishedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

announcementSchema.index({ isActive: 1, isPinned: -1, publishedAt: -1 });

module.exports = mongoose.model('Announcement', announcementSchema);
