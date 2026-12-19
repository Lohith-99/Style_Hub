const { ZodError } = require('zod');
const { Prisma } = require('@prisma/client');
const { AppError } = require('../utils/errors');
const logger = require('../utils/logger');
const env = require('../config/env');

function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    code: 'ROUTE_NOT_FOUND',
    message: `Route ${req.method} ${req.originalUrl} not found`
  });
}

function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {})
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message
      }))
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : err.meta?.target || 'field';
      return res.status(409).json({
        success: false,
        code: 'UNIQUE_CONSTRAINT',
        message: `Duplicate value for ${target}`
      });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({
        success: false,
        code: 'RECORD_NOT_FOUND',
        message: 'Requested record was not found'
      });
    }
    if (err.code === 'P2003') {
      return res.status(400).json({
        success: false,
        code: 'FOREIGN_KEY_CONSTRAINT',
        message: 'Referenced record does not exist or cannot be removed'
      });
    }
  }

  if (err.name === 'MulterError') {
    return res.status(400).json({
      success: false,
      code: 'UPLOAD_ERROR',
      message: err.message
    });
  }

  logger.error('Unhandled API error', {
    message: err.message,
    stack: env.isProduction ? undefined : err.stack,
    path: req.originalUrl,
    method: req.method
  });

  return res.status(500).json({
    success: false,
    code: 'INTERNAL_SERVER_ERROR',
    message: env.isProduction ? 'An unexpected error occurred' : err.message
  });
}

module.exports = {
  notFoundHandler,
  errorHandler
};
