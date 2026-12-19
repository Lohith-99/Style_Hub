const env = require('../../config/env');
const asyncHandler = require('../../middleware/asyncHandler');
const { sendCreated, sendSuccess } = require('../../utils/response');
const authService = require('./auth.service');

const REFRESH_COOKIE_NAME = 'stylehub_refresh';

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/v1/auth'
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    path: '/api/v1/auth'
  });
}

const register = asyncHandler(async (req, res) => {
  const result = await authService.registerCustomer(req.body, {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip
  });
  setRefreshCookie(res, result.refreshToken);
  return sendCreated(res, result, 'Registration successful');
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser(req.body, {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip
  });
  setRefreshCookie(res, result.refreshToken);
  return sendSuccess(res, result, 'Login successful');
});

const refresh = asyncHandler(async (req, res) => {
  const token = req.body?.refreshToken || req.cookies?.[REFRESH_COOKIE_NAME];
  const result = await authService.rotateRefreshToken(token, {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip
  });
  setRefreshCookie(res, result.refreshToken);
  return sendSuccess(res, result, 'Token refreshed');
});

const logout = asyncHandler(async (req, res) => {
  const token = req.body?.refreshToken || req.cookies?.[REFRESH_COOKIE_NAME];
  await authService.logoutUser(token);
  clearRefreshCookie(res);
  return sendSuccess(res, null, 'Logged out successfully');
});

const me = asyncHandler(async (req, res) => {
  const profile = await authService.getCurrentUserProfile(req.user.id);
  return sendSuccess(res, profile, 'Profile retrieved');
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  me
};
