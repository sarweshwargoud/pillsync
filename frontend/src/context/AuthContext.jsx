import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  clearTokens,
  enforceSessionOnly,
  getAccessToken,
  onUnauthorized,
  setRememberMe,
  setTokens,
} from "@/services/api";
import { authService } from "@/services/authService";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authOptions, setAuthOptions] = useState({ demo: false, google: false, password_reset: false });

  useEffect(() => {
    let active = true;
    authService.getOptions().then((options) => {
      if (active) setAuthOptions(options);
    }).catch(() => {
      // Keep optional sign-in methods hidden until the API confirms availability.
    });
    return () => { active = false; };
  }, []);

  const refreshMe = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const me = await authService.me();
      setUser(me);
      return me;
    } catch {
      clearTokens();
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    enforceSessionOnly();
    void refreshMe();
    const unsub = onUnauthorized(() => {
      setUser(null);
    });
    return unsub;
  }, [refreshMe]);

  const signIn = useCallback(async ({ email, password, role, remember = true }) => {
    const res = await authService.login({ email: email.trim(), password, role, remember });
    setTokens(res.access_token, res.refresh_token);
    setRememberMe(remember);
    setUser(res.user);
    return res.user;
  }, []);

  const signUp = useCallback(async ({ full_name, email, password, role, timezone, management_preference }) => {
    const res = await authService.register({ full_name, email: email.trim(), password, role, timezone, management_preference });
    if (res.verification_required) return null;
    setTokens(res.access_token, res.refresh_token);
    setRememberMe(true);
    setUser(res.user);
    return res.user;
  }, []);

  const completeOAuthSignIn = useCallback((tokenRes, remember = true) => {
    setTokens(tokenRes.access_token, tokenRes.refresh_token);
    setRememberMe(remember);
    setUser(tokenRes.user);
    return tokenRes.user;
  }, []);

  const signOut = useCallback(async () => {
    try {
      if (getAccessToken()) await authService.logout();
    } catch {
      // ignore logout audit failure
    } finally {
      clearTokens();
      setUser(null);
    }
  }, []);

  const value = {
    user,
    authOptions,
    loading,
    isAuthenticated: Boolean(user),
    refreshMe,
    signIn,
    signUp,
    completeOAuthSignIn,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
