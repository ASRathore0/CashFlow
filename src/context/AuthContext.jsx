import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, getToken, setToken } from '../utils/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [enterprise, setEnterprise] = useState({
    name: 'CashFlow FinServe Pvt. Ltd.',
    currency_symbol: '₹',
  });
  const [loading, setLoading] = useState(true);
  const [dark, setDark] = useState(() => localStorage.getItem('cf_theme') === 'dark');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('cf_theme', dark ? 'dark' : 'light');
  }, [dark]);

  const refreshMe = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await api('/api/auth/me');
      setUser(data.user);
      if (data.enterprise?.name) setEnterprise(data.enterprise);
    } catch {
      setToken('');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (identifier, password) => {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: { identifier, password },
    });
    setToken(data.token);
    setUser(data.user);
    await refreshMe();
    return data.user;
  };

  const loginWithOtp = async (mobile, otp) => {
    const data = await api('/api/auth/verify-otp', {
      method: 'POST',
      body: { mobile, otp },
    });
    setToken(data.token);
    setUser(data.user);
    await refreshMe();
    return data.user;
  };

  const logout = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setToken('');
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        enterprise,
        setEnterprise,
        loading,
        dark,
        toggleDark: () => setDark((d) => !d),
        login,
        loginWithOtp,
        logout,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
