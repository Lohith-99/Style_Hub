const crypto = require('crypto');
const argon2 = require('argon2');
const jwt = require('jsonwebtoken');
const prisma = require('../../config/prisma');
const env = require('../../config/env');
const {
  generateSecureToken,
  sha256,
  generateMembershipNumber
} = require('../../utils/crypto');
const {
  ConflictError,
  UnauthorizedError,
  ForbiddenError
} = require('../../utils/errors');
const { recordAuditLog } = require('../../utils/audit');

function normalizePhone(phone) {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (String(phone).trim().startsWith('+')) return `+${digits}`;
  return `+${digits}`;
}

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      email: user.email
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
}

function computeRefreshExpiryDate() {
  const days = 7;
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return dt;
}

async function issueTokenPair(user, { familyId = crypto.randomUUID(), userAgent = null, ipAddress = null } = {}, tx = prisma) {
  const rawRefreshToken = generateSecureToken(40);
  const tokenHash = sha256(rawRefreshToken);

  await tx.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      familyId,
      expiresAt: computeRefreshExpiryDate(),
      userAgent,
      ipAddress
    }
  });

  const accessToken = signAccessToken(user);
  return { accessToken, refreshToken: rawRefreshToken };
}

function sanitizeUser(user) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    employee: user.employee || null,
    customer: user.customer || null
  };
}

async function registerCustomer(payload, meta = {}) {
  const normalizedPhone = normalizePhone(payload.phone);

  const existingEmail = await prisma.user.findUnique({ where: { email: payload.email } });
  if (existingEmail) {
    throw new ConflictError('An account with this email already exists');
  }

  const existingPhoneUser = await prisma.user.findUnique({ where: { phone: normalizedPhone } });
  if (existingPhoneUser) {
    throw new ConflictError('An account with this phone number already exists');
  }

  const passwordHash = await argon2.hash(payload.password, { type: argon2.argon2id });

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: payload.email,
        phone: normalizedPhone,
        passwordHash,
        role: 'CUSTOMER',
        lastLoginAt: new Date()
      }
    });

    // Connect an existing walk-in customer profile by phone if they haven't registered yet
    let customer = await tx.customer.findUnique({
      where: { phone: normalizedPhone },
      include: { membership: true }
    });

    if (customer && customer.userId) {
      throw new ConflictError('This phone number is already linked to a customer account');
    }

    if (customer) {
      customer = await tx.customer.update({
        where: { id: customer.id },
        data: {
          userId: user.id,
          email: customer.email || payload.email,
          fullName: payload.fullName || customer.fullName,
          gender: payload.gender || customer.gender,
          dateOfBirth: payload.dateOfBirth ? new Date(payload.dateOfBirth) : customer.dateOfBirth
        },
        include: { membership: true }
      });
    } else {
      customer = await tx.customer.create({
        data: {
          userId: user.id,
          fullName: payload.fullName,
          phone: normalizedPhone,
          email: payload.email,
          gender: payload.gender || null,
          dateOfBirth: payload.dateOfBirth ? new Date(payload.dateOfBirth) : null,
          segment: 'NEW'
        },
        include: { membership: true }
      });
    }

    if (!customer.membership) {
      const silverTier = await tx.membershipTier.findUnique({ where: { code: 'SILVER' } });
      if (silverTier) {
        await tx.membership.create({
          data: {
            customerId: customer.id,
            tierId: silverTier.id,
            membershipNumber: generateMembershipNumber(),
            qrToken: generateSecureToken(24)
          }
        });
      }
    }

    await tx.customerPreference.upsert({
      where: { customerId: customer.id },
      update: {},
      create: {
        customerId: customer.id
      }
    });

    const now = new Date();
    await tx.whatsappConsent.upsert({
      where: { phone: normalizedPhone },
      update: {
        customerId: customer.id,
        serviceOptIn: true,
        serviceConsentAt: now,
        ...(payload.marketingOptIn
          ? { marketingOptIn: true, marketingConsentAt: now, optedOutAt: null, stopKeywordReceived: false }
          : {})
      },
      create: {
        customerId: customer.id,
        phone: normalizedPhone,
        serviceOptIn: true,
        marketingOptIn: Boolean(payload.marketingOptIn),
        consentSource: 'CUSTOMER_REGISTRATION',
        serviceConsentAt: now,
        marketingConsentAt: payload.marketingOptIn ? now : null
      }
    });

    const fullUser = await tx.user.findUnique({
      where: { id: user.id },
      include: {
        customer: {
          include: {
            membership: { include: { tier: true } }
          }
        }
      }
    });

    const tokens = await issueTokenPair(fullUser, meta, tx);

    await recordAuditLog(
      {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'AUTH_REGISTER',
        entityType: 'Customer',
        entityId: customer.id,
        summary: `Customer ${customer.fullName} registered`,
        ipAddress: meta.ipAddress
      },
      tx
    );

    return { user: sanitizeUser(fullUser), ...tokens };
  });

  return result;
}

async function loginUser({ email, password }, meta = {}) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      employee: true,
      customer: {
        include: {
          membership: { include: { tier: true } }
        }
      }
    }
  });

  if (!user) {
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const valid = await argon2.verify(user.passwordHash, password);
  if (!valid) {
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (!user.isActive) {
    throw new ForbiddenError('Your account has been deactivated. Contact store admin.');
  }

  if (user.role === 'STAFF' && user.employee && !user.employee.isActive) {
    throw new ForbiddenError('Your staff profile is deactivated.');
  }

  const tokens = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() }
    });
    const pair = await issueTokenPair(user, meta, tx);
    await recordAuditLog(
      {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'AUTH_LOGIN',
        entityType: 'User',
        entityId: user.id,
        summary: `${user.email} logged in (${user.role})`,
        ipAddress: meta.ipAddress
      },
      tx
    );
    return pair;
  });

  return { user: sanitizeUser(user), ...tokens };
}

async function rotateRefreshToken(rawToken, meta = {}) {
  if (!rawToken) {
    throw new UnauthorizedError('Refresh token missing');
  }

  const tokenHash = sha256(rawToken);
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          employee: true,
          customer: {
            include: {
              membership: { include: { tier: true } }
            }
          }
        }
      }
    }
  });

  if (!existing) {
    throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
  }

  // Reuse detection: revoke entire token family immediately
  if (existing.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    throw new UnauthorizedError('Refresh token reuse detected. Session revoked.', 'TOKEN_REUSE_DETECTED');
  }

  if (existing.expiresAt <= new Date()) {
    throw new UnauthorizedError('Refresh token expired', 'REFRESH_TOKEN_EXPIRED');
  }

  if (!existing.user.isActive) {
    throw new ForbiddenError('Account is inactive');
  }

  const tokens = await prisma.$transaction(async (tx) => {
    await tx.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() }
    });

    return issueTokenPair(
      existing.user,
      {
        familyId: existing.familyId,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress
      },
      tx
    );
  });

  return {
    user: sanitizeUser(existing.user),
    ...tokens
  };
}

async function logoutUser(rawToken) {
  if (!rawToken) return;
  const tokenHash = sha256(rawToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() }
  });
}

async function getCurrentUserProfile(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      employee: true,
      customer: {
        include: {
          membership: { include: { tier: true } },
          preferences: true,
          whatsappConsent: true
        }
      }
    }
  });

  if (!user) throw new UnauthorizedError('User not found');
  return sanitizeUser(user);
}

module.exports = {
  normalizePhone,
  registerCustomer,
  loginUser,
  rotateRefreshToken,
  logoutUser,
  getCurrentUserProfile
};
