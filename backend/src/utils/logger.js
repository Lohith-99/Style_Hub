const env = require('../config/env');

function formatLog(level, message, meta) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(meta ? { meta } : {})
  };
  return JSON.stringify(entry);
}

const logger = {
  info(message, meta) {
    if (!env.isTest) {
      console.log(formatLog('INFO', message, meta));
    }
  },
  warn(message, meta) {
    if (!env.isTest) {
      console.warn(formatLog('WARN', message, meta));
    }
  },
  error(message, meta) {
    console.error(formatLog('ERROR', message, meta));
  },
  debug(message, meta) {
    if (env.nodeEnv === 'development') {
      console.debug(formatLog('DEBUG', message, meta));
    }
  }
};

module.exports = logger;
