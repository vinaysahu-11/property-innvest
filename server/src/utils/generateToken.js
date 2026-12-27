const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../middleware/auth');

function generateToken(userId, extraClaims = {}) {
  return jwt.sign({ userId, ...extraClaims }, getJwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '30d',
  });
}

module.exports = generateToken;
