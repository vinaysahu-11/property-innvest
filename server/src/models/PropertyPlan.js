const mongoose = require('mongoose');

const propertyPlanSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    subtitle: {
      type: String,
      trim: true,
      default: 'Fractional Real Estate Plan',
    },
    category: {
      type: String,
      enum: ['Featured', 'Residential', 'Commercial', 'Mixed-Use', 'Logistics'],
      default: 'Residential',
    },
    badgeText: {
      type: String,
      default: 'PROPERTY',
    },
    location: {
      type: String,
      required: true,
      trim: true,
    },
    imageUrl: {
      type: String,
      required: true,
    },
    propertyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      default: null,
    },
    investmentAmount: {
      type: Number,
      required: true,
      min: 100,
    },
    minInvestment: {
      type: Number,
      default: 100,
      min: 100,
    },
    maxInvestment: {
      type: Number,
      default: 500000,
      min: 100,
    },
    durationDays: {
      type: Number,
      required: true,
      min: 1,
    },
    expectedDailyReturn: {
      type: Number,
      required: true,
      min: 0,
    },
    expectedTotalReturn: {
      type: Number,
      required: true,
      min: 0,
    },
    projectedAnnualYieldPercent: {
      type: Number,
      default: 14.5,
    },
    payoutFrequency: {
      type: String,
      default: 'Credited on cycle completion',
    },
    riskRating: {
      type: String,
      enum: ['Low-Moderate', 'Moderate', 'Growth'],
      default: 'Moderate',
    },
    totalUnitsAvailable: {
      type: Number,
      default: 500,
    },
    unitsSold: {
      type: Number,
      default: 0,
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    documents: [
      {
        name: { type: String, trim: true },
        url: { type: String, trim: true },
        docType: { type: String, default: 'PDF' },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    highlights: [{ type: String }],
    propertyOverview: {
      type: String,
      default: '',
    },
    legalDisclosure: {
      type: String,
      default:
        'Projected rental yield figures are estimates based on current tenancy agreements and configured plan parameters.',
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

propertyPlanSchema.index(
  { isActive: 1, sortOrder: 1, createdAt: 1 },
  { partialFilterExpression: { isArchived: false } }
);
propertyPlanSchema.index({ isActive: 1, isArchived: 1, sortOrder: 1, createdAt: 1 });
propertyPlanSchema.index({ category: 1, isActive: 1, isArchived: 1, sortOrder: 1, createdAt: 1 });

module.exports = mongoose.model('PropertyPlan', propertyPlanSchema);
