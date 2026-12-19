const { PrismaClient } = require('@prisma/client');
const env = require('./env');

const globalForPrisma = globalThis;

const prisma =
  globalForPrisma.__stylehubPrisma ||
  new PrismaClient({
    log: env.nodeEnv === 'development' ? ['warn', 'error'] : ['error']
  });

if (env.nodeEnv !== 'production') {
  globalForPrisma.__stylehubPrisma = prisma;
}

module.exports = prisma;
