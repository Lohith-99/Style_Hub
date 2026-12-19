const prisma = require('../config/prisma');

async function recordAuditLog(
  { actorUserId = null, actorRole = null, action, entityType, entityId = null, summary, metadata = null, ipAddress = null },
  tx = prisma
) {
  try {
    return await tx.auditLog.create({
      data: {
        actorUserId,
        actorRole,
        action,
        entityType,
        entityId: entityId ? String(entityId) : null,
        summary,
        metadataJson: metadata || undefined,
        ipAddress
      }
    });
  } catch (err) {
    // Audit logging should never crash a read or secondary action silently without surfacing in logs
    console.error('Failed to record audit log:', err.message);
    return null;
  }
}

module.exports = {
  recordAuditLog
};
