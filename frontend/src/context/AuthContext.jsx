import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api, { clearStoredTokens, getStoredTokens, setStoredTokens } from '@/services/api';
import { reconnectSocket } from '@/services/socket';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadUser = useCallback(async () => {
    const { accessToken, refreshToken } = getStoredTokens();
    if (!accessToken && !refreshToken) {
      setLoading(false);
      return;
    }

    try {
      const res = await api.get('/auth/me');
      setUser(res.data.data);
    } catch (_err) {
      clearStoredTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  const login = async (credentials) => {
    const res = await api.post('/auth/login', credentials);
    const { user: loggedInUser, accessToken, refreshToken } = res.data.data;
    setStoredTokens({ accessToken, refreshToken });
    setUser(loggedInUser);
    reconnectSocket();
    return loggedInUser;
  };

  const register = async (payload) => {
    const res = await api.post('/auth/register', payload);
    const { user: registeredUser, accessToken, refreshToken } = res.data.data;
    setStoredTokens({ accessToken, refreshToken });
    setUser(registeredUser);
    reconnectSocket();
    return registeredUser;
  };

  const logout = async () => {
    try {
      const { refreshToken } = getStoredTokens();
      await api.post('/auth/logout', refreshToken ? { refreshToken } : {});
    } catch (_err) {
      // ignore network error on logout
    } finally {
      clearStoredTokens();
      setUser(null);
      reconnectSocket();
    }
  };

  const value = {
    user,
    loading,
    isAuthenticated: Boolean(user),
    isAdmin: user?.role === 'ADMIN',
    isStaff: user?.role === 'STAFF' || user?.role === 'ADMIN',
    isCustomer: user?.role === 'CUSTOMER',
    login,
    register,
    logout,
    refreshProfile: loadUser
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
