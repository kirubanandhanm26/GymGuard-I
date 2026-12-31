import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAuthToken, setUnauthorizedHandler } from '../services/api';
import type { SafeUser } from '../types';

interface AuthStatus {
  needsSetup: boolean;
  envPasscodeConfigured: boolean;
}

interface AuthContextValue {
  user: SafeUser | null;
  loading: boolean;
  authStatus: AuthStatus | null;
  statusError: string | null;
  refreshAuthStatus: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  setupAdmin: (name: string, email: string, password: string, passcode?: string) => Promise<void>;
  logout: () => Promise<void>;
  updateCurrentUser: (user: SafeUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const refreshAuthStatus = useCallback(async () => {
    setStatusError(null);
    try {
      const status = await apiRequest<AuthStatus>('/auth/status');
      setAuthStatus(status);
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the GymGuard backend API.'
      );
      setAuthStatus({
        needsSetup: false,
        envPasscodeConfigured: false,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthToken(null);
      setUser(null);
    });
    void refreshAuthStatus();
    return () => setUnauthorizedHandler(null);
  }, [refreshAuthStatus]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: SafeUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: SafeUser }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
  }, []);

  const setupAdmin = useCallback(
    async (name: string, email: string, password: string, passcode?: string) => {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, passcode }),
      });
      setAuthToken(res.token);
      setUser(res.user);
      setAuthStatus((prev) => (prev ? { ...prev, needsSetup: false } : prev));
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless of network outcome
    }
    setAuthToken(null);
    setUser(null);
    await refreshAuthStatus();
  }, [refreshAuthStatus]);

  const updateCurrentUser = useCallback((nextUser: SafeUser) => {
    setUser(nextUser);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authStatus,
        statusError,
        refreshAuthStatus,
        login,
        register,
        setupAdmin,
        logout,
        updateCurrentUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
