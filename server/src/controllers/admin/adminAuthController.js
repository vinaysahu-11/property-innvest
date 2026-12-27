const bcrypt = require('bcryptjs');
const User = require('../../models/User');
const AdminAuditLog = require('../../models/AdminAuditLog');
const generateToken = require('../../utils/generateToken');
const { logAdminAction } = require('../../utils/auditLogger');
const { normalizeMobileNumber } = require('../../utils/formatters');

function serializeAdmin(admin) {
  return {
    id: admin._id,
    fullName: admin.fullName,
    username: admin.username || 'admin',
    mobileNumber: admin.mobileNumber,
    role: admin.role,
    status: admin.status,
    createdAt: admin.createdAt,
  };
}

exports.login = async (req, res, next) => {
  try {
    const rawIdentifier = String(req.body.identifier || req.body.username || req.body.mobileNumber || '').trim();
    const { password } = req.body;

    if (!rawIdentifier || !password) {
      return res.status(400).json({
        success: false,
        message: 'Admin username/mobile number and password are required.',
      });
    }

    const lowerId = rawIdentifier.toLowerCase();
    const normalizedMobile = normalizeMobileNumber(rawIdentifier);

    const admin = await User.findOne({
      role: 'admin',
      $or: [
        { username: lowerId },
        ...(normalizedMobile ? [{ mobileNumber: normalizedMobile }] : []),
      ],
    }).select('+passwordHash');

    if (!admin) {
      return res.status(401).json({
        success: false,
        message: 'Invalid administrator credentials.',
      });
    }

    if (admin.status === 'suspended') {
      return res.status(403).json({
        success: false,
        message: 'Administrator account is suspended.',
      });
    }

    const isMatch = await bcrypt.compare(String(password), admin.passwordHash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid administrator credentials.',
      });
    }

    const token = generateToken(admin._id, { role: 'admin' });
    await logAdminAction({
      req,
      admin,
      action: 'ADMIN_LOGIN',
      targetType: 'User',
      targetId: admin._id,
      summary: `Administrator ${admin.username || admin.mobileNumber} signed in`,
    });

    return res.json({
      success: true,
      message: 'Admin signed in successfully.',
      token,
      admin: serializeAdmin(admin),
    });
  } catch (err) {
    next(err);
  }
};

exports.getMe = async (req, res) => {
  return res.json({
    success: true,
    admin: serializeAdmin(req.admin),
  });
};

exports.updateProfile = async (req, res, next) => {
  try {
    const { fullName, username } = req.body;
    if (fullName && String(fullName).trim().length >= 2) {
      req.admin.fullName = String(fullName).trim().slice(0, 80);
    }
    if (username && String(username).trim().length >= 3) {
      const cleanUsername = String(username).trim().toLowerCase();
      const duplicate = await User.findOne({ username: cleanUsername, _id: { $ne: req.admin._id } });
      if (duplicate) {
        return res.status(409).json({ success: false, message: 'Username already taken.' });
      }
      req.admin.username = cleanUsername;
    }

    await req.admin.save();
    await logAdminAction({
      req,
      action: 'ADMIN_PROFILE_UPDATED',
      targetType: 'User',
      targetId: req.admin._id,
      summary: 'Updated administrator profile settings',
    });

    return res.json({
      success: true,
      message: 'Admin profile updated.',
      admin: serializeAdmin(req.admin),
    });
  } catch (err) {
    next(err);
  }
};

exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || String(newPassword).length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Current password and a new password (min 8 characters) are required.',
      });
    }

    const admin = await User.findById(req.admin._id).select('+passwordHash');
    const isMatch = await bcrypt.compare(String(currentPassword), admin.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }

    admin.passwordHash = await bcrypt.hash(String(newPassword), 10);
    await admin.save();

    await logAdminAction({
      req,
      action: 'ADMIN_PASSWORD_CHANGED',
      targetType: 'User',
      targetId: admin._id,
      summary: 'Changed administrator password',
    });

    return res.json({ success: true, message: 'Administrator password updated.' });
  } catch (err) {
    next(err);
  }
};

exports.getAuditLogs = async (req, res, next) => {
  try {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 60));
    const logs = await AdminAuditLog.find().sort({ createdAt: -1 }).limit(limit);
    return res.json({ success: true, logs });
  } catch (err) {
    next(err);
  }
};
