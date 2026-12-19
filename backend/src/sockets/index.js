const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const logger = require('../utils/logger');

let ioInstance = null;

function initSocketServer(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        const clean = origin.replace(/\/+$/, '');
        if (env.corsOrigins.includes(clean)) return cb(null, true);
        if (!env.isProduction && (clean.startsWith('http://localhost:') || clean.startsWith('http://127.0.0.1:'))) {
          return cb(null, true);
        }
        return cb(new Error('Socket.IO CORS rejected origin'));
      },
      credentials: true
    },
    transports: ['websocket', 'polling']
  });

  ioInstance.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (token) {
        const decoded = jwt.verify(token, env.jwtAccessSecret);
        socket.user = {
          id: decoded.sub,
          role: decoded.role
        };
      }
    } catch (_err) {
      // Allow public/customer store session listeners cleanly while identifying authenticated roles
    }
    next();
  });

  ioInstance.on('connection', (socket) => {
    if (socket.user) {
      socket.join(`user:${socket.user.id}`);
      if (socket.user.role === 'ADMIN' || socket.user.role === 'STAFF') {
        socket.join('staff-desk');
      }
      if (socket.user.role === 'ADMIN') {
        socket.join('admin-room');
      }
    }

    socket.on('join-store-session', (sessionToken) => {
      if (sessionToken && typeof sessionToken === 'string') {
        socket.join(`session:${sessionToken}`);
      }
    });

    socket.on('join-trial-booking', (bookingId) => {
      if (bookingId && typeof bookingId === 'string') {
        socket.join(`trial:${bookingId}`);
      }
    });

    socket.on('disconnect', () => {
      logger.debug('Socket disconnected', { socketId: socket.id });
    });
  });

  return ioInstance;
}

function getIO() {
  return ioInstance;
}

function emitStaffEvent(eventName, payload) {
  if (ioInstance) {
    ioInstance.to('staff-desk').emit(eventName, payload);
  }
}

function emitUserEvent(userId, eventName, payload) {
  if (ioInstance && userId) {
    ioInstance.to(`user:${userId}`).emit(eventName, payload);
  }
}

function emitTrialEvent(bookingId, sessionToken, userId, eventName, payload) {
  if (!ioInstance) return;
  ioInstance.to('staff-desk').emit(eventName, payload);
  if (bookingId) ioInstance.to(`trial:${bookingId}`).emit(eventName, payload);
  if (sessionToken) ioInstance.to(`session:${sessionToken}`).emit(eventName, payload);
  if (userId) ioInstance.to(`user:${userId}`).emit(eventName, payload);
}

module.exports = {
  initSocketServer,
  getIO,
  emitStaffEvent,
  emitUserEvent,
  emitTrialEvent
};
