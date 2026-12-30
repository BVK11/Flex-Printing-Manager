import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  clearAuthTokens,
  getStoredAccessToken,
  getStoredRefreshToken,
  getStoredUser,
  setAuthExpiredHandler,
  setAuthTokens,
} from '../api/client';
import { authApi, modulesApi } from '../api/services';
import { DEFAULT_MODULES } from '../constants/permissions';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [loading, setLoading] = useState(Boolean(getStoredAccessToken()));
  const [modules, setModules] = useState(DEFAULT_MODULES);
  const [moduleLabels, setModuleLabels] = useState({});
  const [orderFields, setOrderFields] = useState([]);

  const clearSession = useCallback(() => {
    clearAuthTokens();
    setUser(null);
    setModules(DEFAULT_MODULES);
    setOrderFields([]);
  }, []);

  useEffect(() => {
    setAuthExpiredHandler(clearSession);
    return () => setAuthExpiredHandler(null);
  }, [clearSession]);

  const reloadModules = useCallback(async () => {
    if (!getStoredAccessToken()) return null;
    try {
      const cfg = await modulesApi.get();
      if (cfg?.modules) setModules({ ...DEFAULT_MODULES, ...cfg.modules });
      if (cfg?.labels) setModuleLabels(cfg.labels);
      if (Array.isArray(cfg?.order_fields)) setOrderFields(cfg.order_fields);
      return cfg;
    } catch {
      // Fall back gracefully to v1 simple defaults if endpoint unavailable
      setModules(DEFAULT_MODULES);
      return null;
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = getStoredAccessToken();
    if (!token) {
      setLoading(false);
      return null;
    }
    try {
      const profile = await authApi.me();
      setUser(profile);
      setAuthTokens({ user: profile });
      await reloadModules();
      return profile;
    } catch {
      clearSession();
      return null;
    } finally {
      setLoading(false);
    }
  }, [clearSession, reloadModules]);

  useEffect(() => {
    if (getStoredAccessToken()) {
      refreshProfile();
    } else {
      setLoading(false);
    }
  }, [refreshProfile]);

  const login = useCallback(async (identifier, password) => {
    const data = await authApi.login(identifier, password);
    setAuthTokens(data);
    setUser(data.user);
    await reloadModules();
    return data.user;
  }, [reloadModules]);

  const logout = useCallback(async () => {
    try {
      const rt = getStoredRefreshToken();
      if (getStoredAccessToken()) {
        await authApi.logout(rt);
      }
    } catch {
      // ignore logout network errors
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const permissionSet = useMemo(() => new Set(user?.permissions || []), [user]);

  const hasPermission = useCallback(
    (key) => {
      if (!key) return true;
      return permissionSet.has(key);
    },
    [permissionSet]
  );

  const hasAnyPermission = useCallback(
    (...keys) => keys.some((k) => permissionSet.has(k)),
    [permissionSet]
  );

  const isModuleEnabled = useCallback(
    (flagKey) => {
      if (!flagKey) return true;
      return Boolean(modules[flagKey]);
    },
    [modules]
  );

  const isAdminPortal = useMemo(() => {
    const roleName = (user?.role_name || '').toLowerCase();
    return (
      roleName === 'admin' ||
      permissionSet.has('roles.manage') ||
      permissionSet.has('settings.manage') ||
      permissionSet.has('users.manage')
    );
  }, [user, permissionSet]);

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      isAdminPortal,
      permissions: permissionSet,
      modules,
      moduleLabels,
      orderFields,
      isModuleEnabled,
      reloadModules,
      hasPermission,
      hasAnyPermission,
      login,
      logout,
      refreshProfile,
    }),
    [
      user,
      loading,
      isAdminPortal,
      permissionSet,
      modules,
      moduleLabels,
      orderFields,
      isModuleEnabled,
      reloadModules,
      hasPermission,
      hasAnyPermission,
      login,
      logout,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
