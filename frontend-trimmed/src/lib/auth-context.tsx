import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, clearToken, getToken, setToken } from "./api";
import type { SessionUser } from "./types";

interface AuthState {
  user: SessionUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<SessionUser>;
  signup: (payload: Record<string, unknown>) => Promise<SessionUser>;
  /**
   * Returns the signed-in user on success. If this is a brand-new Google
   * account and no role was given yet, returns { needsRole: true, ... }
   * instead -- the caller should ask which role and call this again with
   * the same credential + that role.
   */
  loginWithGoogle: (
    credential: string,
    role?: string
  ) => Promise<SessionUser | { needsRole: true; name: string; email: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => clearToken())
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password);
    setToken(res.token);
    setUser(res.user);
    return res.user as SessionUser;
  }, []);

  const signup = useCallback(async (payload: Record<string, unknown>) => {
    const res = await api.signup(payload);
    setToken(res.token);
    setUser(res.user);
    return res.user as SessionUser;
  }, []);

  const loginWithGoogle = useCallback(async (credential: string, role?: string) => {
    const res = await api.googleSignIn(credential, role);
    if ("needsRole" in res) return res;
    setToken(res.token);
    setUser(res.user);
    return res.user as SessionUser;
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, loginWithGoogle, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
