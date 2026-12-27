const AdminAuditLog = require('../models/AdminAuditLog');

async function logAdminAction({ req, admin, action, targetType = '', targetId = '', summary, details = {} }) {
  try {
    const actor = admin || req?.admin;
    if (!actor) return;

    await AdminAuditLog.create({
      adminId: actor._id,
      adminIdentifier: actor.username || actor.mobileNumber,
      action,
      targetType,
      targetId: targetId ? String(targetId) : '',
      summary,
      details,
      ipAddress: req?.ip || req?.headers?.['x-forwarded-for'] || '',
    });
  } catch (err) {
    console.error('[AuditLog Error]', err.message);
  }
}

module.exports = { logAdminAction };
