import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api';
import type { AuthUser, PermissionId, PermissionMeta, RoleMeta } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  roles: RoleMeta[];
  permissionsCatalog: PermissionMeta[];
  loading: boolean;
  hasPermission: (perm: PermissionId) => boolean;
  refreshMe: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  demoLogin: (email?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [roles, setRoles] = useState<RoleMeta[]>([]);
  const [permissionsCatalog, setPermissionsCatalog] = useState<PermissionMeta[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiRequest<{
        user: AuthUser;
        roles: RoleMeta[];
        permissionsCatalog: PermissionMeta[];
      }>('/api/auth/me');
      setUser(data.user);
      setRoles(data.roles);
      setPermissionsCatalog(data.permissionsCatalog);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (email: string, password: string) => {
    await apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    await refreshMe();
  };

  const demoLogin = async (email?: string) => {
    await apiRequest('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    await refreshMe();
  };

  const logout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setUser(null);
  };

  const hasPermission = useCallback(
    (perm: PermissionId) => {
      if (!user) return false;
      return user.permissions.includes(perm);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        roles,
        permissionsCatalog,
        loading,
        hasPermission,
        refreshMe,
        login,
        demoLogin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth måste användas inom AuthProvider');
  return ctx;
}

