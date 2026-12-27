const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Investment = require('../models/Investment');
const UserNotification = require('../models/UserNotification');
const { serializeUser } = require('./authController');

exports.getProfile = async (req, res, next) => {
  try {
    const activeInvestmentsCount = await Investment.countDocuments({
      userId: req.user._id,
      status: 'active',
    });

    return res.json({
      success: true,
      user: serializeUser(req.user),
      stats: {
        activeInvestmentsCount,
      },
    });
  } catch (err) {
    next(err);
  }
};

exports.updateProfile = async (req, res, next) => {
  try {
    const { fullName } = req.body;
    if (!fullName || String(fullName).trim().length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid full name (at least 2 characters).',
      });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { fullName: String(fullName).trim().slice(0, 80) } },
      { new: true }
    )
      .select('-passwordHash -recoveryPinHash')
      .lean();

    return res.json({
      success: true,
      message: 'Profile updated successfully.',
      user: serializeUser(updatedUser),
    });
  } catch (err) {
    next(err);
  }
};

exports.updateBankDetails = async (req, res, next) => {
  try {
    const { accountHolderName, accountNumber, ifscCode, bankName, upiId } = req.body;

    if (!accountHolderName || !String(accountHolderName).trim()) {
      return res.status(400).json({ success: false, message: 'Account holder name is required.' });
    }
    const cleanAcc = String(accountNumber || '').replace(/\s+/g, '');
    if (!/^\d{8,18}$/.test(cleanAcc)) {
      return res.status(400).json({ success: false, message: 'Enter a valid 8–18 digit bank account number.' });
    }
    const cleanIfsc = String(ifscCode || '').trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      return res.status(400).json({ success: false, message: 'Enter a valid 11-character IFSC code (e.g. HDFC0001234).' });
    }
    if (!bankName || !String(bankName).trim()) {
      return res.status(400).json({ success: false, message: 'Bank name is required.' });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      {
        $set: {
          bankDetails: {
            accountHolderName: String(accountHolderName).trim(),
            accountNumber: cleanAcc,
            ifscCode: cleanIfsc,
            bankName: String(bankName).trim(),
            upiId: String(upiId || '').trim(),
            updatedAt: new Date(),
          },
        },
      },
      { new: true }
    )
      .select('-passwordHash -recoveryPinHash')
      .lean();

    return res.json({
      success: true,
      message: 'Bank details saved successfully.',
      user: serializeUser(updatedUser),
    });
  } catch (err) {
    next(err);
  }
};

exports.submitKyc = async (req, res, next) => {
  try {
    const { documentType, documentNumber } = req.body;
    const cleanType = String(documentType || '').toUpperCase();
    const cleanNum = String(documentNumber || '').trim().toUpperCase();

    if (!['PAN', 'AADHAAR', 'PASSPORT'].includes(cleanType)) {
      return res.status(400).json({ success: false, message: 'Select PAN, AADHAAR, or PASSPORT.' });
    }

    if (cleanType === 'PAN' && !/^[A-Z]{5}\d{4}[A-Z]$/.test(cleanNum)) {
      return res.status(400).json({ success: false, message: 'Invalid PAN format (e.g. ABCDE1234F).' });
    }
    if (cleanType === 'AADHAAR' && !/^\d{12}$/.test(cleanNum.replace(/\s+/g, ''))) {
      return res.status(400).json({ success: false, message: 'Invalid Aadhaar number (12 digits required).' });
    }
    if (cleanType === 'PASSPORT' && cleanNum.length < 7) {
      return res.status(400).json({ success: false, message: 'Invalid Passport number.' });
    }

    const rawClean = cleanNum.replace(/\s+/g, '');
    const masked =
      rawClean.length > 4
        ? `${'*'.repeat(rawClean.length - 4)}${rawClean.slice(-4)}`
        : rawClean;

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      {
        $set: {
          kyc: {
            status: 'pending',
            documentType: cleanType,
            documentNumberMasked: masked,
            submittedAt: new Date(),
            verifiedAt: null,
          },
        },
      },
      { new: true }
    )
      .select('-passwordHash -recoveryPinHash')
      .lean();

    return res.json({
      success: true,
      message: 'KYC details submitted for compliance verification.',
      user: serializeUser(updatedUser),
    });
  } catch (err) {
    next(err);
  }
};

exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current and new passwords are required.' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
    }

    const user = await User.findById(req.user._id).select('+passwordHash');
    const isMatch = await bcrypt.compare(String(currentPassword), user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }

    user.passwordHash = await bcrypt.hash(String(newPassword), 10);
    await user.save();

    return res.json({
      success: true,
      message: 'Password changed successfully.',
    });
  } catch (err) {
    next(err);
  }
};

exports.changeRecoveryPin = async (req, res, next) => {
  try {
    const { currentPassword, newRecoveryPin } = req.body;
    if (!currentPassword || !/^\d{4,6}$/.test(String(newRecoveryPin || '').trim())) {
      return res.status(400).json({
        success: false,
        message: 'Current password and a 4 to 6 digit Security Recovery PIN are required.',
      });
    }

    const user = await User.findById(req.user._id).select('+passwordHash +recoveryPinHash');
    const isMatch = await bcrypt.compare(String(currentPassword), user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }

    user.recoveryPinHash = await bcrypt.hash(String(newRecoveryPin).trim(), 10);
    await user.save();

    return res.json({
      success: true,
      message: 'Security Recovery PIN updated successfully.',
    });
  } catch (err) {
    next(err);
  }
};

exports.getUserNotifications = async (req, res, next) => {
  try {
    const notifications = await UserNotification.find({
      isActive: true,
      $or: [{ targetUserId: req.user._id }, { targetUserId: null }],
    })
      .select('title message type targetUserId createdAt')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    return res.json({ success: true, notifications });
  } catch (err) {
    next(err);
  }
};
