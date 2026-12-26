import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type User } from './api';
import { clearReportDrafts } from './offline-drafts';

type AuthValue = { user: User | null; loading: boolean; login(email: string,password: string): Promise<User>; register(fullName: string,email: string,password: string): Promise<User>; guestLogin(): Promise<User>; logout(): Promise<void>; updateUser(user: User): void };
const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,setUser] = useState<User | null>(null);
  const [loading,setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    api<{ user: User }>('/auth/me').then((data) => { if (alive) setUser(data.user); })
      .catch(() => { if (alive) setUser(null); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  },[]);

  const login = useCallback(async (email: string,password: string) => {
    const data = await api<{ user: User }>('/auth/login',{ method:'POST',body:JSON.stringify({email,password}) });
    if(user&&user.id!==data.user.id)await clearReportDrafts(user.id).catch(()=>undefined);
    setUser(data.user); return data.user;
  },[user]);
  const register = useCallback(async (fullName: string,email: string,password: string) => {
    const data = await api<{ user: User }>('/auth/register',{ method:'POST',body:JSON.stringify({fullName,email,password}) });
    setUser(data.user); return data.user;
  },[]);
  const guestLogin = useCallback(async () => {
    const data = await api<{ user: User }>('/auth/guest-login',{ method:'POST' });
    if(user&&user.id!==data.user.id)await clearReportDrafts(user.id).catch(()=>undefined);
    setUser(data.user); return data.user;
  },[user]);
  const logout = useCallback(async () => {
    try { await api('/auth/logout',{ method:'POST' }); } finally { if(user)await clearReportDrafts(user.id).catch(()=>undefined);setUser(null); }
  },[user]);
  const value = useMemo(() => ({ user,loading,login,register,guestLogin,logout,updateUser:setUser }),[user,loading,login,register,guestLogin,logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
