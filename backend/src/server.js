const http = require('http');
const env = require('./config/env');
const prisma = require('./config/prisma');
const logger = require('./utils/logger');
const app = require('./app');
const { initSocketServer } = require('./sockets');
const { initQueues, closeQueues } = require('./services/queue.service');
const { registerWhatsappQueues } = require('./modules/whatsapp/whatsapp.service');

async function bootstrap() {
  await prisma.$connect();
  logger.info('Connected to PostgreSQL database');

  await initQueues();
  registerWhatsappQueues();

  const server = http.createServer(app);
  initSocketServer(server);

  server.listen(env.port, () => {
    logger.info(`StyleHub API listening on http://localhost:${env.port}`);
  });

  const shutdown = async () => {
    logger.info('Shutting down StyleHub server...');
    await closeQueues();
    await prisma.$disconnect();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  logger.error('Failed to start StyleHub server', { error: err.message, stack: err.stack });
  process.exit(1);
});
