const net = require('net');
const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');
const env = require('../config/env');
const logger = require('../utils/logger');

let redisAvailable = false;
let redisConnection = null;
const queues = new Map();
const handlers = new Map();

function checkRedisReachable(redisUrl) {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(redisUrl);
      const host = parsed.hostname || '127.0.0.1';
      const port = Number(parsed.port || 6379);
      const socket = net.createConnection({ host, port });
      socket.setTimeout(600);
      socket.on('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });
      socket.on('error', () => {
        socket.destroy();
        resolve(false);
      });
    } catch (_err) {
      resolve(false);
    }
  });
}

async function initQueues() {
  if (env.isTest || !env.redisUrl) {
    redisAvailable = false;
    if (!env.isTest) {
      logger.info('REDIS_URL not configured; background jobs running in in-process async queue mode');
    }
    return { mode: 'in_process_fallback', redisConnected: false };
  }

  const reachable = await checkRedisReachable(env.redisUrl);
  if (!reachable) {
    redisAvailable = false;
    logger.warn('Redis not reachable; background jobs running in in-process async fallback mode');
    return { mode: 'in_process_fallback', redisConnected: false };
  }

  try {
    redisConnection = new IORedis(env.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false
    });
    redisAvailable = true;
    logger.info('Connected to Redis for BullMQ background job queues');
    return { mode: 'bullmq_redis', redisConnected: true };
  } catch (err) {
    redisAvailable = false;
    logger.warn('Failed to initialize Redis; using in-process queue fallback', { error: err.message });
    return { mode: 'in_process_fallback', redisConnected: false };
  }
}

function registerQueueProcessor(queueName, processorFn) {
  handlers.set(queueName, processorFn);

  if (redisAvailable && redisConnection) {
    const queue = new Queue(queueName, { connection: redisConnection });
    const worker = new Worker(
      queueName,
      async (job) => processorFn(job.data, job),
      { connection: redisConnection }
    );
    worker.on('failed', (job, err) => {
      logger.error(`BullMQ job failed on ${queueName}`, { jobId: job?.id, error: err.message });
    });
    queues.set(queueName, { queue, worker });
  }
}

async function enqueueJob(queueName, jobName, data, opts = {}) {
  if (redisAvailable && queues.has(queueName)) {
    const { queue } = queues.get(queueName);
    return queue.add(jobName, data, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      ...opts
    });
  }

  const processor = handlers.get(queueName);
  if (!processor) {
    logger.warn(`No processor registered for queue ${queueName}`);
    return null;
  }

  const delayMs = opts.delay || 0;
  if (env.isTest && delayMs === 0) {
    await processor(data, { id: `inline-${Date.now()}`, name: jobName });
    return { id: `inline-${Date.now()}`, mode: 'in_process_sync' };
  }

  setTimeout(() => {
    Promise.resolve(processor(data, { id: `mem-${Date.now()}`, name: jobName })).catch((err) => {
      logger.error(`In-process job failed on ${queueName}`, { error: err.message });
    });
  }, delayMs);

  return { id: `mem-${Date.now()}`, mode: 'in_process_async' };
}

function getQueueStatus() {
  return {
    mode: redisAvailable ? 'bullmq_redis' : 'in_process_fallback',
    redisConnected: redisAvailable,
    queues: Array.from(handlers.keys())
  };
}

async function closeQueues() {
  for (const { queue, worker } of queues.values()) {
    await worker.close();
    await queue.close();
  }
  queues.clear();
  if (redisConnection) {
    await redisConnection.quit();
    redisConnection = null;
  }
}

module.exports = {
  initQueues,
  registerQueueProcessor,
  enqueueJob,
  getQueueStatus,
  closeQueues
};
