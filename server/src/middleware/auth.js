const jwt = require('jsonwebtoken');
const User = require('../models/User');

function getJwtSecret() {
  return process.env.JWT_SECRET || 'propertyinvest_local_dev_jwt_secret_change_in_production_2026';
}

/**
 * Verifies Bearer JWT token and loads the authenticated user record.
 */
async function protect(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'Authentication required. Please log in.' });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({ success: false, message: 'Authentication token missing.' });
    }

    const decoded = jwt.verify(token, getJwtSecret());
    const user = await User.findById(decoded.userId)
      .select('-passwordHash -recoveryPinHash -kyc.documentNumberEncrypted')
      .lean();
    if (!user) {
      return res.status(401).json({ success: false, message: 'Session invalid or user no longer exists.' });
    }

    if (user.status === 'suspended') {
      return res.status(403).json({
        success: false,
        message: 'Your account has been suspended. Please contact administrator support.',
      });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid or expired session. Please log in again.' });
  }
}

/**
 * Strict role-based authorization guard for all /api/admin/* endpoints.
 * Rejects normal user tokens and suspended admins.
 */
async function requireAdmin(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'Admin authentication required.' });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({ success: false, message: 'Admin token missing.' });
    }

    const decoded = jwt.verify(token, getJwtSecret());
    if (decoded.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Administrator privileges required.',
      });
    }

    const admin = await User.findById(decoded.userId)
      .select('-passwordHash -recoveryPinHash -kyc.documentNumberEncrypted')
      .lean();
    if (!admin || admin.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Administrator account not authorized.',
      });
    }

    if (admin.status === 'suspended') {
      return res.status(403).json({
        success: false,
        message: 'Administrator account is suspended.',
      });
    }

    req.admin = admin;
    req.user = admin;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid or expired admin session.' });
  }
}

module.exports = { protect, requireAdmin, getJwtSecret };
