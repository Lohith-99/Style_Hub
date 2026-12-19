const crypto = require('crypto');

function generateSecureToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex');
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function hmacSha256Hex(secret, rawPayload) {
  return crypto.createHmac('sha256', secret).update(rawPayload).digest('hex');
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateMembershipNumber() {
  const rand = crypto.randomInt(100000, 999999);
  const year = new Date().getFullYear().toString().slice(-2);
  return `SHM${year}${rand}`;
}

function generateCode(prefix) {
  const stamp = Date.now().toString(36).toUpperCase().slice(-4);
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${stamp}${rand}`;
}

module.exports = {
  generateSecureToken,
  sha256,
  hmacSha256Hex,
  timingSafeEqualStr,
  generateMembershipNumber,
  generateCode
};
