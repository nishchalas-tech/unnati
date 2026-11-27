import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, clearSession, getStoredMember, getToken, storeSession, type Member } from './api';

type AuthCtx = {
  member: Member | null;
  ready: boolean;
  login: (phone: string, pin: string) => Promise<Member>;
  logout: () => void;
  refresh: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>({
  member: null,
  ready: false,
  login: async () => {
    throw new Error('not ready');
  },
  logout: () => {},
  refresh: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  // a stored member without a token is a dead session — never let it past the guards
  const [member, setMember] = useState<Member | null>(getToken() ? getStoredMember() : null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      clearSession();
      setMember(null);
      setReady(true);
      return;
    }
    try {
      const me = await api<Member>('/auth/me');
      setMember(me);
      localStorage.setItem('unnati.member', JSON.stringify(me));
    } catch (err: any) {
      // Only a real rejection of the credentials ends the session. A backend that is
      // briefly unreachable must not look like "your data is gone".
      if (err?.status === 401 || err?.status === 403) {
        clearSession();
        setMember(null);
      } else {
        setMember(getStoredMember());
      }
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const drop = () => {
      clearSession();
      setMember(null);
    };
    window.addEventListener('unnati:unauthorized', drop);
    return () => window.removeEventListener('unnati:unauthorized', drop);
  }, []);

  const login = useCallback(async (phone: string, pin: string) => {
    const res = await api<{ token: string; member: Member }>('/auth/login', {
      method: 'POST',
      body: { phone, pin },
    });
    storeSession(res.token, res.member);
    setMember(res.member);
    // The login payload is deliberately small; hydrate the full profile (group name,
    // skills, capacity) straight away so the first screen is never half-populated.
    try {
      const me = await api<Member>('/auth/me');
      setMember(me);
      localStorage.setItem('unnati.member', JSON.stringify(me));
      return me;
    } catch {
      return res.member;
    }
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setMember(null);
    window.location.href = '/login';
  }, []);

  const value = useMemo(() => ({ member, ready, login, logout, refresh }), [member, ready, login, logout, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  return useContext(Ctx);
}

export function isLeader(member: Member | null) {
  return member?.role === 'leader' || member?.role === 'facilitator';
}
