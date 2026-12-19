const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function parseOrigins(rawOrigins, frontendUrl) {
  const list = [];
  if (frontendUrl) list.push(frontendUrl.trim().replace(/\/+$/, ''));
  if (rawOrigins) {
    for (const part of String(rawOrigins).split(',')) {
      const cleaned = part.trim().replace(/\/+$/, '');
      if (cleaned && !list.includes(cleaned)) list.push(cleaned);
    }
  }
  return list;
}

const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').trim().replace(/\/+$/, '');
const backendUrl = (
  process.env.BACKEND_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  `http://localhost:${process.env.PORT || 5000}`
)
  .trim()
  .replace(/\/+$/, '');

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: Number(process.env.PORT || 5000),
  frontendUrl,
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS, frontendUrl),
  backendUrl,
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://stylehub:stylehub_dev_password@localhost:5432/stylehub?schema=public',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || 'stylehub-dev-access-secret-key-change-in-production',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'stylehub-dev-refresh-secret-key-change-in-production',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  redisUrl: (process.env.REDIS_URL || '').trim(),
  gemini: {
    apiKey: (process.env.GEMINI_API_KEY || '').trim(),
    model: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
    isConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim())
  },
  whatsapp: {
    phoneNumberId: (process.env.WA_PHONE_NUMBER_ID || '').trim(),
    businessAccountId: (process.env.WA_BUSINESS_ACCOUNT_ID || '').trim(),
    accessToken: (process.env.WA_ACCESS_TOKEN || '').trim(),
    apiVersion: (process.env.WA_API_VERSION || 'v21.0').trim(),
    verifyToken: (process.env.WA_VERIFY_TOKEN || 'stylehub_webhook_verify_token').trim(),
    appSecret: (process.env.META_APP_SECRET || '').trim(),
    webhookUrl: `${backendUrl}/api/v1/whatsapp/webhook`,
    isConfigured: Boolean(
      process.env.WA_PHONE_NUMBER_ID &&
        process.env.WA_ACCESS_TOKEN &&
        process.env.WA_PHONE_NUMBER_ID.trim() &&
        process.env.WA_ACCESS_TOKEN.trim()
    )
  },
  cloudinary: {
    cloudName: (process.env.CLOUDINARY_CLOUD_NAME || '').trim(),
    apiKey: (process.env.CLOUDINARY_API_KEY || '').trim(),
    apiSecret: (process.env.CLOUDINARY_API_SECRET || '').trim(),
    isConfigured: Boolean(
      process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET
    )
  }
};

if (env.isProduction) {
  if (
    env.jwtAccessSecret.includes('dev-access-secret') ||
    env.jwtRefreshSecret.includes('dev-refresh-secret')
  ) {
    console.warn('WARNING: Default JWT secret detected in production! Set strong JWT_ACCESS_SECRET and JWT_REFRESH_SECRET.');
  }
}

module.exports = env;
