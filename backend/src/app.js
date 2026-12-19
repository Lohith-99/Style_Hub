const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const env = require('./config/env');
const prisma = require('./config/prisma');
const { apiLimiter } = require('./middleware/rateLimit');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { uploadDir, getStorageStatus } = require('./services/storage.service');
const { getQueueStatus } = require('./services/queue.service');
const v1Routes = require('./routes/v1');

const app = express();

// Trust Render / Vercel / Cloudflare reverse proxy headers (X-Forwarded-For, X-Forwarded-Proto)
app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }
  })
);

function isAllowedOrigin(origin) {
  if (!origin) return true; // Allow server-to-server webhooks, curl, health probes
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (env.corsOrigins.includes(cleanOrigin)) return true;
  if (!env.isProduction && cleanOrigin.startsWith('http://localhost:')) return true;
  if (!env.isProduction && cleanOrigin.startsWith('http://127.0.0.1:')) return true;
  return false;
}

app.use(
  cors({
    origin: (origin, cb) => {
      if (isAllowedOrigin(origin)) {
        return cb(null, true);
      }
      return cb(new Error(`CORS policy rejected origin: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Store-Session', 'X-Idempotency-Key']
  })
);

app.use(
  express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    }
  })
);
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Serve local dev uploads when Cloudinary is not configured
app.use('/uploads', express.static(uploadDir));

async function buildHealthPayload(checkDb = true) {
  let dbStatus = 'skipped';
  if (checkDb) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbStatus = 'connected';
    } catch (err) {
      dbStatus = `error: ${err.message}`;
    }
  }

  return {
    success: dbStatus === 'connected' || dbStatus === 'skipped',
    service: 'StyleHub API',
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
    database: dbStatus,
    integrations: {
      geminiConfigured: env.gemini.isConfigured,
      whatsappConfigured: env.whatsapp.isConfigured,
      whatsappWebhookUrl: env.whatsapp.webhookUrl,
      storage: getStorageStatus(),
      queues: getQueueStatus()
    }
  };
}

app.get('/health', async (_req, res) => {
  const payload = await buildHealthPayload(true);
  const code = payload.success ? 200 : 503;
  res.status(code).json(payload);
});

app.get('/api/v1/health', async (_req, res) => {
  const payload = await buildHealthPayload(true);
  const code = payload.success ? 200 : 503;
  res.status(code).json(payload);
});

app.use('/api/v1', apiLimiter, v1Routes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
module.exports.isAllowedOrigin = isAllowedOrigin;
