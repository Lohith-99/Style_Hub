import { io } from 'socket.io-client';
import { getStoredTokens, getStoreSessionToken } from './api';

const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000').replace(/\/+$/, '');

let socketInstance = null;

export function getSocket() {
  if (!socketInstance) {
    const { accessToken } = getStoredTokens();
    socketInstance = io(SOCKET_URL, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      autoConnect: true,
      auth: {
        token: accessToken || undefined
      }
    });

    socketInstance.on('connect', () => {
      const storeSession = getStoreSessionToken();
      if (storeSession) {
        socketInstance.emit('join-store-session', storeSession);
      }
    });
  }
  return socketInstance;
}

export function reconnectSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
  return getSocket();
}
