const URL_KEY = 'nexia.apiUrl';
const TOKEN_KEY = 'nexia.token';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const safe = {
  get: (k: string) => {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      window.localStorage.setItem(k, v);
    } catch {
      // storage unavailable
    }
  },
  del: (k: string) => {
    try {
      window.localStorage.removeItem(k);
    } catch {
      // storage unavailable
    }
  },
};

const clean = (u: string) => u.trim().replace(/\/+$/, '');

/** `?api=http://host:4000` in the page address switches a build to server mode. */
const fromQuery = () => {
  try {
    const q = new URLSearchParams(window.location.search).get('api');
    if (q) safe.set(URL_KEY, clean(q));
  } catch {
    // no window.location
  }
};
fromQuery();

export const getDefaultApiUrl = (): string => {
  const configured = clean(import.meta.env?.VITE_API_URL || '');
  if (configured) return configured;
  if (typeof window !== 'undefined' && /^https:\/\//.test(window.location.origin)) {
    return clean(window.location.origin);
  }
  return '';
};
export const getApiUrl = (): string => safe.get(URL_KEY) || getDefaultApiUrl();
export const setApiUrl = (u: string) => {
  const url = clean(u);
  if (url && url !== getDefaultApiUrl()) safe.set(URL_KEY, url);
  else safe.del(URL_KEY);
};
/** Server mode is only offered when a server address exists; otherwise the app runs as the local demo. */
export const serverConfigured = (): boolean => !!getApiUrl();

/**
 * A network address like 192.168.x.x changes when the router hands out a new one. When the app runs on the same
 * computer as the server, the server is still there as "localhost": this returns that address, otherwise null.
 */
export const localAlternative = (url: string, pageOrigin: string): string | null => {
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(pageOrigin)) return null;
  const m = url.match(/^(https?:\/\/)(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(?=[:/]|$)(.*)$/);
  return m ? `${m[1]}localhost${m[2]}` : null;
};

const answers = (url: string) => fetch(`${url}/api/health`, { signal: AbortSignal.timeout(3000) }).then((response) => response.ok, () => false);
const checked = new Map<string, Promise<string>>();

/**
 * Only for a network address used on this computer: check it before sending anything, because a dead address can
 * hang for minutes. If it does not answer and localhost does, use and remember localhost.
 */
const reachableBase = (base: string): Promise<string> => {
  const local = localAlternative(base, typeof window === 'undefined' ? '' : window.origin);
  if (!local) return Promise.resolve(base);
  let found = checked.get(base);
  if (!found) {
    found = answers(base).then(async (ok) => {
      if (ok) return base;
      if (await answers(local)) {
        setApiUrl(local);
        return local;
      }
      checked.delete(base); // neither answered: try again next time
      return base;
    });
    checked.set(base, found);
  }
  return found;
};

export const getToken = () => safe.get(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? safe.set(TOKEN_KEY, t) : safe.del(TOKEN_KEY));

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'parent' | 'behavior' | 'speech' | 'ot' | 'remedial' | 'teacher' | 'supervisor' | 'admin';
  childIds: string[];
  /** Administrators: the centre they are limited to (none = whole organisation). */
  centerId?: string | null;
  scope?: 'assigned' | 'center' | 'all';
  title?: string;
  phone?: string;
  avatar?: string;
  centerName?: string | null;
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; token?: string | null; baseUrl?: string } = {}): Promise<T> {
  const base = clean(opts.baseUrl ?? getApiUrl());
  if (!base) throw new ApiError(0, 'No server address is set.');
  const target = await reachableBase(base);
  let res: Response;
  try {
    res = await fetch(`${target}${path}`, {
      method: opts.method ?? 'GET',
      headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError(0, `Can't reach the server at ${target}. Check that it is running and your connection.`);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (json as { error?: string }).error || `Request failed (${res.status}).`);
  return json as T;
}

/* ---------- Administrator endpoints ---------- */

export type CenterType = 'special_education' | 'speech_therapy' | 'clinic';
export type StaffScope = 'assigned' | 'center' | 'all';
export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'void';

export interface StaffProfile { specialty?: string; registrationNumber?: string; registrationAuthority?: string }
export interface AdminUser extends StaffProfile { id: string; name: string; email: string; role: AuthUser['role']; childIds: string[]; disabled?: boolean; centerId: string | null; scope: StaffScope; title?: string; phone?: string; avatar?: string; pending?: boolean; mustChangePassword?: boolean }
export type ChildGender = '' | 'male' | 'female' | 'other';
export type ChildSupportLevel = '' | 'level_1' | 'level_2' | 'level_3';
export interface ChildProfile {
  preferredName?: string;
  dateOfBirth?: string;
  enrolmentDate?: string;
  gender?: ChildGender;
  nationalId?: string;
  primaryLanguage?: string;
  diagnosis?: string;
  supportLevel?: ChildSupportLevel;
  medicalAlerts?: string;
  intakeNotes?: string;
  guardianName?: string;
  guardianRelation?: string;
  guardianPhone?: string;
  emergencyContact?: string;
  school?: string;
  classroom?: string;
}
export interface AdminChild extends ChildProfile { id: string; name: string; inviteCode: string; centerId: string | null; archived: boolean }
export interface CenterDetails {
  city?: string;
  address?: string;
  contactRole?: 'manager' | 'supervisor';
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  /** A centre's own rules; null = the organisation's (Settings). */
  hours?: OrgHours | null;
  vatPercent?: number | null;
  timeZone?: string | null;
}
type CenterInput = CenterDetails & { name: string; type: CenterType };
type CenterPatch = Partial<CenterInput> & { archived?: boolean };
export interface AdminCenter extends CenterInput { id: string; archived: boolean }
export interface AdminInvoice { id: string; number: string; centerId: string | null; childId: string | null; description: string; amount: number; vatPercent?: number; vatAmount?: number; total?: number; currency: string; status: InvoiceStatus; dueDate: string | null; issuedAt: string | null; paidAt: string | null; createdAt: string }
export interface InvoiceTotals { draft: number; outstanding: number; paid: number }
export interface AdminAuditEvent { id: string; at: string; userName: string | null; role: string | null; action: string; details?: Record<string, unknown> }

export interface OrgPlan { name: string; seats: number; billingCycle: 'monthly' | 'annual'; billedOn: string; renewalDate: string; status: 'active' | 'paused' }
export interface OrgSettings {
  name: string;
  plan: OrgPlan;
  access: { staffSelfRegistration: boolean; familySignup: boolean };
  policy: { requireGoalApproval: boolean; parentMessaging: boolean; integrityMin: number; ioaMin: number; observationDays: number; stalledDays: number };
  general: OrgGeneral;
  hours: OrgHours;
  security: OrgSecurity;
  staffCode: string | null;
}
/** Everyday clinic settings: the currency of new invoices, the usual session length, payment terms and how families reach the clinic. */
export interface OrgGeneral {
  currency: string; appointmentMinutes: number; invoiceDueDays: number; phone: string; email: string;
  address: string; timeZone: string; defaultLanguage: 'en' | 'ar'; reminderHours: number;
  vatPercent: number; taxNumber: string; invoicePrefix: string; logo: string; logoAt: number;
}
/** When on, appointments outside these days (0 = Sunday) and times are refused. */
export interface OrgHours { on: boolean; days: number[]; start: string; end: string }
/** null = what the server was started with. */
export interface OrgSecurity { emailVerification: boolean | null; twoStep: 'off' | 'staff' | 'all' | null }
export const CURRENCIES = ['SAR', 'AED', 'QAR', 'KWD', 'BHD', 'OMR', 'EGP', 'JOD', 'PKR', 'INR', 'USD', 'EUR', 'GBP'] as const;
export const DEFAULT_GENERAL: OrgGeneral = { currency: 'SAR', appointmentMinutes: 45, invoiceDueDays: 14, phone: '', email: '', address: '', timeZone: 'Asia/Riyadh', defaultLanguage: 'en', reminderHours: 24, vatPercent: 0, taxNumber: '', invoicePrefix: 'INV-', logo: '', logoAt: 0 };
export const DEFAULT_HOURS: OrgHours = { on: false, days: [0, 1, 2, 3, 4], start: '08:00', end: '18:00' };
export const DEFAULT_SECURITY: OrgSecurity = { emailVerification: null, twoStep: null };
export interface SettingsReply { settings: OrgSettings; seatsUsed: number; canEdit: boolean; staffSetupEmail?: boolean; emailReady?: boolean; securityDefaults?: { emailVerification: boolean; twoStep: 'off' | 'staff' | 'all' } }
export interface SettingsPatch { name?: string; plan?: Partial<OrgPlan>; access?: Partial<OrgSettings['access']>; policy?: Partial<OrgSettings['policy']>; general?: Partial<OrgGeneral>; hours?: Partial<OrgHours>; security?: Partial<OrgSecurity> }
/** What every signed-in person may know about the organisation. */
export interface PublicOrg { name: string; requireGoalApproval: boolean; parentMessaging: boolean; integrityMin?: number; ioaMin?: number; observationDays?: number; stalledDays?: number; currency?: string; appointmentMinutes?: number; contactPhone?: string; contactEmail?: string; contactAddress?: string; timeZone?: string; defaultLanguage?: 'en' | 'ar'; logo?: string; hours?: { days: number[]; start: string; end: string } | null }

export interface AdminApi {
  settings(): Promise<SettingsReply>;
  patchSettings(b: SettingsPatch): Promise<SettingsReply>;
  rotateStaffCode(): Promise<{ staffCode: string }>;
  users(): Promise<AdminUser[]>;
  createUser(b: StaffProfile & { name: string; email: string; password: string; role: AuthUser['role']; title?: string; phone?: string; centerId?: string | null; scope?: StaffScope; childIds?: string[]; requirePasswordChange?: boolean }): Promise<AdminUser>;
  patchUser(id: string, b: StaffProfile & { name?: string; title?: string; phone?: string; password?: string; role?: AuthUser['role']; centerId?: string | null; scope?: StaffScope; childIds?: string[]; disabled?: boolean; approved?: true }): Promise<AdminUser>;
  sendStaffSetup(id: string): Promise<{ ok: true }>;
  deleteUser(id: string): Promise<{ ok: true }>;
  children(): Promise<AdminChild[]>;
  createChild(b: ChildProfile & { name: string; centerId?: string | null }): Promise<AdminChild>;
  patchChild(id: string, b: ChildProfile & { name?: string; centerId?: string | null; archived?: boolean }): Promise<AdminChild>;
  setTeam(id: string, userIds: string[]): Promise<{ ok: true }>;
  regenerateCode(id: string): Promise<AdminChild>;
  centers(): Promise<AdminCenter[]>;
  createCenter(b: CenterInput): Promise<AdminCenter>;
  patchCenter(id: string, b: CenterPatch): Promise<AdminCenter>;
  invoices(): Promise<{ invoices: AdminInvoice[]; totals: InvoiceTotals }>;
  createInvoice(b: { description: string; amount: number; centerId?: string | null; childId?: string | null; dueDate?: string | null }): Promise<AdminInvoice>;
  patchInvoice(id: string, b: { status?: InvoiceStatus; description?: string; amount?: number; dueDate?: string | null }): Promise<AdminInvoice>;
  audit(limit?: number): Promise<AdminAuditEvent[]>;
  access(): Promise<unknown>;
}

const admin = <T,>(path: string, method = 'GET', body?: unknown) => api<T>(`/api/admin${path}`, { method, body, token: getToken() });

export const adminApi: AdminApi = {
  settings: () => admin<SettingsReply>('/settings'),
  patchSettings: (b) => admin<SettingsReply>('/settings', 'PATCH', b),
  rotateStaffCode: () => admin<{ staffCode: string }>('/settings/staff-code', 'POST'),
  users: () => admin<{ users: AdminUser[] }>('/users').then((r) => r.users),
  createUser: (b: StaffProfile & { name: string; email: string; password: string; role: AuthUser['role']; title?: string; phone?: string; centerId?: string | null; scope?: StaffScope; childIds?: string[]; requirePasswordChange?: boolean }) => admin<{ user: AdminUser }>('/users', 'POST', b).then((r) => r.user),
  patchUser: (id: string, b: StaffProfile & { name?: string; title?: string; phone?: string; password?: string; role?: AuthUser['role']; centerId?: string | null; scope?: StaffScope; childIds?: string[]; disabled?: boolean; approved?: true }) => admin<{ user: AdminUser }>(`/users/${id}`, 'PATCH', b).then((r) => r.user),
  sendStaffSetup: (id: string) => admin<{ ok: true }>(`/users/${id}/setup-email`, 'POST'),
  deleteUser: (id: string) => admin<{ ok: true }>(`/users/${id}`, 'DELETE'),
  children: () => admin<{ children: AdminChild[] }>('/children').then((r) => r.children),
  createChild: (b: ChildProfile & { name: string; centerId?: string | null }) => admin<{ child: AdminChild }>('/children', 'POST', b).then((r) => r.child),
  patchChild: (id: string, b: ChildProfile & { name?: string; centerId?: string | null; archived?: boolean }) => admin<{ child: AdminChild }>(`/children/${id}`, 'PATCH', b).then((r) => r.child),
  setTeam: (id: string, userIds: string[]) => admin<{ ok: true }>(`/children/${id}/staff`, 'PUT', { userIds }),
  regenerateCode: (id: string) => admin<{ child: AdminChild }>(`/children/${id}/regenerate-code`, 'POST').then((r) => r.child),
  centers: () => admin<{ centers: AdminCenter[] }>('/centers').then((r) => r.centers),
  createCenter: (b: CenterInput) => admin<{ center: AdminCenter }>('/centers', 'POST', b).then((r) => r.center),
  patchCenter: (id: string, b: CenterPatch) => admin<{ center: AdminCenter }>(`/centers/${id}`, 'PATCH', b).then((r) => r.center),
  invoices: () => admin<{ invoices: AdminInvoice[]; totals: InvoiceTotals }>('/invoices'),
  createInvoice: (b: { description: string; amount: number; centerId?: string | null; childId?: string | null; dueDate?: string | null }) => admin<{ invoice: AdminInvoice }>('/invoices', 'POST', b).then((r) => r.invoice),
  patchInvoice: (id: string, b: { status?: InvoiceStatus; description?: string; amount?: number; dueDate?: string | null }) => admin<{ invoice: AdminInvoice }>(`/invoices/${id}`, 'PATCH', b).then((r) => r.invoice),
  audit: (limit = 100) => admin<{ events: AdminAuditEvent[] }>(`/audit?limit=${limit}`).then((r) => r.events),
  access: () => admin<{ matrix: unknown }>('/access').then((r) => r.matrix),
};

/** Where to load the clinic logo from: a data URL as it is (demo, or right after saving), or the server's /api/org/logo address. */
export const orgLogoSrc = (logo?: string | null): string => (!logo ? '' : logo.startsWith('data:') ? logo : `${getApiUrl()}${logo}`);
