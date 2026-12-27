import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/axios';
import { queryClient } from '../lib/queryClient';
import { prefetchRoute } from '../utils/prefetch';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchMe = useCallback(async () => {
    const token = localStorage.getItem('pv_token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return null;
    }

    // Break the /auth/me -> mount -> page data serial waterfall on authenticated Home loads
    if (window.location.pathname === '/') {
      prefetchRoute('/');
    }

    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      return data.user;
    } catch {
      localStorage.removeItem('pv_token');
      queryClient.clear();
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  useEffect(() => {
    const handleUnauthorized = () => {
      localStorage.removeItem('pv_token');
      queryClient.clear();
      setUser(null);
    };
    window.addEventListener('pv:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('pv:unauthorized', handleUnauthorized);
  }, []);

  const loginSuccess = useCallback((token, userData) => {
    localStorage.setItem('pv_token', token);
    queryClient.clear();
    setUser(userData);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('pv_token');
    queryClient.clear();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        refreshUser: fetchMe,
        loginSuccess,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
