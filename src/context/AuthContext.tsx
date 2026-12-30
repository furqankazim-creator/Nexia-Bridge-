import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { phonePushToken } from '../utils/phoneBridge';
import { api, ApiError, AuthUser, ChildProfile, PublicOrg, getApiUrl, getToken, serverConfigured, setApiUrl, setToken } from '../api/client';
/** The child's centre as /api/me gives it: contact details, and the opening hours and time zone that apply there. */
export interface ChildCentre { id: string; name: string; city: string; address: string; phone: string; email: string; timeZone: string; hours: { days: number[]; start: string; end: string } | null }

type Gate = 'checking' | 'login' | 'demo' | 'server';

export interface SupervisedStaffMember {
  id: string;
  name: string;
  role: AuthUser['role'];
  title: string;
  childIds: string[];
}

interface AuthContextType {
  gate: Gate;
  user: AuthUser | null;
  /** After an administrator signs out: the portal to return to. */
  returnToAdminSignIn: AdminKind | null;
  token: string | null;
  apiUrl: string;
  /** Staff only: invite codes to give each family. */
  org: PublicOrg | null;
  children_: (ChildProfile & { id: string; name: string; age?: number; inviteCode?: string; team?: { id: string; name: string; role: AuthUser['role']; title: string }[]; center?: ChildCentre | null })[];
  staff_: SupervisedStaffMember[];
  refreshMe: () => Promise<void>;
  joinChildByCode: (code: string) => Promise<void>;
  /** `expect` is the set of roles the person chose on the welcome page; a different account is turned away. */
  login: (email: string, password: string, apiUrl: string, expect?: AuthUser['role'][], adminKind?: AdminKind) => Promise<AuthNext>;
  register: (v: { name: string; email: string; password: string; role: AuthUser['role']; code: string }, apiUrl: string) => Promise<AuthNext>;
  enterCode: (challenge: string, code: string) => Promise<AuthNext>;
  changeTemporaryPassword: (challenge: string, password: string) => Promise<AuthNext>;
  logout: () => void;
  /** Signs other devices out; this one carries on with a new session. */
  changePassword: (current: string, next: string) => Promise<void>;
  useDemo: () => void;
  leaveDemo: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** What still has to happen after the password was accepted. */
export type AuthNext =
  | { step: 'done' }
  | { step: 'pending' } // waiting for an administrator
  | { step: 'verify' | 'signin' | 'password'; challenge: string };

/** The two administrator portals: the owner of the whole organisation, or the administrator of one centre. */
export type AdminKind = 'super' | 'centre';

/** The account exists but belongs to another kind of user than the page the person came through. */
export class RoleMismatch extends Error {
  constructor(public actual: AuthUser['role'], public adminKind?: AdminKind) {
    super('wrong portal');
  }
}

type AuthResponse =
  | { step?: undefined; token: string; user: AuthUser }
  | { step: 'pending'; role: AuthUser['role'] }
  | { step: 'verify' | 'signin' | 'password'; role: AuthUser['role']; centerId?: string | null; challenge: string };

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [gate, setGate] = useState<Gate>(() => (serverConfigured() ? 'checking' : 'demo'));
  const [returnToAdminSignIn, setReturnToAdminSignIn] = useState<AdminKind | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setTok] = useState<string | null>(null);
  const [org, setOrg] = useState<PublicOrg | null>(null);
  const [kids, setKids] = useState<AuthContextType['children_']>([]);
  const [staff, setStaff] = useState<SupervisedStaffMember[]>([]);

  const loadMe = useCallback(async (t: string) => {
    const me = await api<{ user: AuthUser; org?: PublicOrg; children: AuthContextType['children_']; staff?: SupervisedStaffMember[] }>('/api/me', { token: t });
    setUser(me.user);
    setOrg(me.org ?? null);
    setKids(me.children);
    setStaff(me.staff ?? []);
    setTok(t);
    setGate('server');
  }, []);

  const refreshMe = useCallback(async () => {
    if (gate !== 'server' || !token) return;
    try {
      await loadMe(token);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setToken(null);
        setUser(null);
        setTok(null);
        setKids([]);
        setStaff([]);
        setGate('login');
      }
    }
  }, [gate, token, loadMe]);

  // Resume a previous sign-in.
  useEffect(() => {
    if (gate !== 'checking') return;
    const t = getToken();
    if (!t) {
      setGate('login');
      return;
    }
    loadMe(t).catch((e) => {
      // A rejected token means sign in again; an unreachable server must not wipe the saved sign-in.
      if (e instanceof ApiError && e.status === 401) setToken(null);
      setGate('login');
    });
  }, [gate, loadMe]);

  const finish = async (r: AuthResponse): Promise<AuthNext> => {
    if (r.step === 'pending') return { step: 'pending' };
    if (r.step) return { step: r.step, challenge: r.challenge };
    setToken(r.token);
    await loadMe(r.token);
    return { step: 'done' };
  };

  const value: AuthContextType = {
    gate,
    user,
    returnToAdminSignIn,
    token,
    apiUrl: getApiUrl(),
    org,
    children_: kids,
    staff_: staff,
    refreshMe,
    joinChildByCode: async (code: string) => {
      if (!token) throw new Error('Sign in required.');
      await api('/api/me/children', { method: 'POST', token, body: { code: code.trim().toUpperCase() } });
      await loadMe(token);
    },
    login: async (email, password, url, expect, adminKind) => {
      setApiUrl(url);
      const r = await api<AuthResponse>('/api/auth/login', { method: 'POST', body: { email, password } });
      const role = r.step ? r.role : r.user.role;
      const centre = r.step ? (r.step === 'pending' ? null : r.centerId) : r.user.centerId;
      // A server that does not say which centre (an older one) gives no answer: never guess "Super Admin" from silence.
      const kind: AdminKind | undefined = role === 'admin' && centre !== undefined ? (centre ? 'centre' : 'super') : undefined;
      if ((expect && !expect.includes(role)) || (adminKind && kind && kind !== adminKind)) throw new RoleMismatch(role, kind);
      return finish(r);
    },
    register: async (v, url) => {
      setApiUrl(url);
      return finish(await api<AuthResponse>('/api/auth/register', { method: 'POST', body: v }));
    },
    enterCode: async (challenge, code) => finish(await api<AuthResponse>('/api/auth/code', { method: 'POST', body: { challenge, code } })),
    changeTemporaryPassword: async (challenge, password) => finish(await api<AuthResponse>('/api/auth/change-temporary-password', {
      method: 'POST', body: { challenge, password },
    })),
    changePassword: async (current, next) => {
      const r = await api<{ token: string }>('/api/me/password', { method: 'POST', token, body: { current, next } });
      setToken(r.token);
      setTok(r.token);
    },
    logout: () => {
      // This phone stops getting the account's alerts.
      const pushToken = phonePushToken();
      if (pushToken && token) api('/api/me/push-token', { method: 'DELETE', token, body: { token: pushToken } }).catch(() => {});
      setReturnToAdminSignIn(user?.role === 'admin' ? (user.centerId ? 'centre' : 'super') : null);
      setToken(null);
      setUser(null);
      setTok(null);
      setKids([]);
      setStaff([]);
      setGate(serverConfigured() ? 'login' : 'demo');
    },
    useDemo: () => setGate('demo'),
    leaveDemo: () => setGate(serverConfigured() ? 'checking' : 'demo'),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const c = useContext(AuthContext);
  if (!c) throw new Error('useAuth must be used within an AuthProvider');
  return c;
};
