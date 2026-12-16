import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setUser((await api.get('/auth/me')).user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const onExpired = () => setUser(null);
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [refresh]);

  const value = useMemo(() => ({
    user,
    loading,
    setUser,
    refresh,
    can: (perm) => !!user?.permissions.includes(perm),
    login: async (employeeId, password) => setUser((await api.post('/auth/login', { employeeId, password })).user),
    register: async (data) => {
      const r = await api.post('/auth/register', data);
      if (r.user && !r.pendingApproval) setUser(r.user);
      return r;
    },
    logout: async () => {
      await api.post('/auth/logout').catch(() => {});
      setUser(null);
    },
  }), [user, loading, refresh]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
