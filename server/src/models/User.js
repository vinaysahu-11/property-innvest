const mongoose = require('mongoose');

const bankDetailsSchema = new mongoose.Schema(
  {
    accountHolderName: { type: String, trim: true, default: '' },
    accountNumber: { type: String, trim: true, default: '' },
    ifscCode: { type: String, trim: true, uppercase: true, default: '' },
    bankName: { type: String, trim: true, default: '' },
    upiId: { type: String, trim: true, default: '' },
    updatedAt: { type: Date, default: null },
  },
  { _id: false }
);

const kycSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['unverified', 'pending', 'verified', 'rejected'],
      default: 'unverified',
    },
    documentType: {
      type: String,
      enum: ['PAN', 'AADHAAR', 'PASSPORT', ''],
      default: '',
    },
    documentNumberMasked: { type: String, trim: true, default: '' },
    rejectionReason: { type: String, trim: true, default: '' },
    submittedAt: { type: Date, default: null },
    verifiedAt: { type: Date, default: null },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      trim: true,
      default: 'Property Investor',
      maxlength: 80,
    },
    mobileNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    recoveryPinHash: {
      type: String,
      required: true,
      select: false,
    },
    referralCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    referredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    referralPath: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    walletBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalDeposited: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalWithdrawn: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalInvested: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalEarnings: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalReferralCommission: {
      type: Number,
      default: 0,
      min: 0,
    },
    bonusBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    clearedCommissionBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    pendingCommissionBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    successfulReferralsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    referralTargetOverride: {
      type: Number,
      default: null,
      min: 0,
    },
    bankDetails: {
      type: bankDetailsSchema,
      default: () => ({}),
    },
    kyc: {
      type: kycSchema,
      default: () => ({}),
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
      index: true,
    },
    lastScratchCardDate: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

userSchema.index({ referralPath: 1, createdAt: -1 });
userSchema.index({ role: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('User', userSchema);
