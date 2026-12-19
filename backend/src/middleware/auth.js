const jwt = require('jsonwebtoken');
const env = require('../config/env');
const prisma = require('../config/prisma');
const { UnauthorizedError, ForbiddenError } = require('../utils/errors');

function extractToken(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

async function authenticate(req, _res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return next(new UnauthorizedError('Access token missing'));
    }

    const decoded = jwt.verify(token, env.jwtAccessSecret);
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: {
        employee: true,
        customer: {
          include: {
            membership: {
              include: { tier: true }
            }
          }
        }
      }
    });

    if (!user || !user.isActive) {
      return next(new UnauthorizedError('Account is inactive or not found'));
    }

    if (user.role === 'STAFF' && user.employee && !user.employee.isActive) {
      return next(new UnauthorizedError('Employee profile is deactivated'));
    }

    req.user = user;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new UnauthorizedError('Access token expired', 'TOKEN_EXPIRED'));
    }
    return next(new UnauthorizedError('Invalid access token', 'INVALID_TOKEN'));
  }
}

async function optionalAuth(req, _res, next) {
  try {
    const token = extractToken(req);
    if (!token) return next();

    const decoded = jwt.verify(token, env.jwtAccessSecret);
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: {
        employee: true,
        customer: {
          include: {
            membership: { include: { tier: true } }
          }
        }
      }
    });
    if (user && user.isActive) {
      req.user = user;
    }
  } catch (_err) {
    // Ignore optional token failure
  }
  return next();
}

function authorize(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new ForbiddenError(`Role ${req.user.role} is not permitted to perform this action`));
    }
    return next();
  };
}

function requireStaffPermission(permissionKey) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (req.user.role === 'ADMIN') {
      return next();
    }
    if (req.user.role === 'STAFF' && req.user.employee && req.user.employee[permissionKey]) {
      return next();
    }
    return next(new ForbiddenError(`Missing required staff permission: ${permissionKey}`));
  };
}

module.exports = {
  authenticate,
  optionalAuth,
  authorize,
  requireStaffPermission
};
