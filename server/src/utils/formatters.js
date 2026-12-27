const User = require('../models/User');

/**
 * Normalizes an Indian mobile number input into its 10-digit form.
 * Accepts 10 digits or +91 / 91 prefixed numbers.
 */
function normalizeMobileNumber(raw = '') {
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

function isValidMobileNumber(digits) {
  return /^[6-9]\d{9}$/.test(digits);
}

function maskMobileNumber(mobile = '') {
  const m = String(mobile);
  if (m.length < 7) return m;
  return `+91 ${m.slice(0, 3)}****${m.slice(-3)}`;
}

/**
 * Generates a crisp 5-6 character numeric/alphanumeric referral code
 * visually consistent with the Team screen reference.
 */
async function generateUniqueReferralCode() {
  for (let i = 0; i < 12; i += 1) {
    const code = String(Math.floor(10000 + Math.random() * 89999));
    const exists = await User.exists({ referralCode: code });
    if (!exists) return code;
  }
  return `PV${Date.now().toString().slice(-5)}`;
}

module.exports = {
  normalizeMobileNumber,
  isValidMobileNumber,
  maskMobileNumber,
  generateUniqueReferralCode,
};
