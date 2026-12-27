import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import adminApi from '../api/adminAxios';
import { queryClient } from '../lib/queryClient';

const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchAdmin = useCallback(async () => {
    const token = localStorage.getItem('pv_admin_token');
    if (!token) {
      setAdmin(null);
      setLoading(false);
      return null;
    }

    try {
      const { data } = await adminApi.get('/auth/me');
      setAdmin(data.admin);
      return data.admin;
    } catch {
      localStorage.removeItem('pv_admin_token');
      setAdmin(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAdmin();
  }, [fetchAdmin]);

  useEffect(() => {
    const handleUnauth = () => {
      localStorage.removeItem('pv_admin_token');
      queryClient.clear();
      setAdmin(null);
    };
    window.addEventListener('pv:admin_unauthorized', handleUnauth);
    return () => window.removeEventListener('pv:admin_unauthorized', handleUnauth);
  }, []);

  const adminLoginSuccess = useCallback((token, adminData) => {
    localStorage.setItem('pv_admin_token', token);
    queryClient.clear();
    setAdmin(adminData);
  }, []);

  const adminLogout = useCallback(() => {
    localStorage.removeItem('pv_admin_token');
    queryClient.clear();
    setAdmin(null);
  }, []);

  return (
    <AdminAuthContext.Provider
      value={{
        admin,
        loading,
        refreshAdmin: fetchAdmin,
        adminLoginSuccess,
        adminLogout,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return ctx;
}
