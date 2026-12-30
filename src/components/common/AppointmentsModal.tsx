import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, X } from 'lucide-react';
import { api, getToken } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { ROLE_TITLE } from '../../utils/threads';
import type { RoleType } from '../../types';

type Appointment = { id: string; childId: string; title: string; startsAt: string; endsAt?: string | null; location?: string; status: 'scheduled' | 'cancelled'; providerId?: string | null; providerName?: string };
const input = 'w-full rounded-xl border border-[#E8E2D9] dark:border-[#38325E] bg-white dark:bg-[#1F1B3A] px-3 py-2 text-sm';
const CLINICAL: RoleType[] = ['behavior', 'speech', 'ot', 'remedial', 'teacher', 'supervisor'];

/** <input type="datetime-local"> wants local time without a zone. */
const toLocalInput = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * The shared timetable for the care team: book a session with a therapist, move it, cancel it.
 * The family and the therapist are told about each change and reminded the day before (server side).
 */
export const AppointmentsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { user, children_ } = useAuth();
  const { language, showNotification, org } = useApp();
  const ar = language === 'ar';
  const minutes = org.appointmentMinutes ?? 45;
  const DAY = ar ? ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const isClinician = !!user && CLINICAL.includes(user.role as RoleType);
  const [view, setView] = useState<'child' | 'mine'>('child');
  const [childId, setChildId] = useState(children_[0]?.id ?? user?.childIds[0] ?? '');
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [title, setTitle] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [location, setLocation] = useState('');
  const [providerId, setProviderId] = useState<string>('');
  const [items, setItems] = useState<Appointment[]>([]);
  const [busy, setBusy] = useState(false);

  const team = (children_.find((c) => c.id === childId)?.team ?? []).filter((m) => CLINICAL.includes(m.role as RoleType));
  // The chosen child's centre may keep its own hours and clock; otherwise the organisation's apply.
  const centre = children_.find((c) => c.id === childId)?.center;
  const hours = centre ? centre.hours : org.hours;
  const zone = centre?.timeZone || org.timeZone;
  const openHours = hours ? `${hours.days.map((d) => DAY[d]).join(ar ? '، ' : ', ')} · ${hours.start}–${hours.end}${zone ? ` (${zone.replace(/_/g, ' ')})` : ''}` : '';
  // A therapist books for themselves unless they pick a colleague.
  const defaultProvider = user && team.some((m) => m.id === user.id) && user.role !== 'supervisor' ? user.id : '';

  const refresh = useCallback(async () => {
    try {
      if (view === 'mine') {
        setItems((await api<{ appointments: Appointment[] }>('/api/appointments?mine=1', { token: getToken() })).appointments);
        return;
      }
      if (!childId) { setItems([]); return; }
      setItems((await api<{ appointments: Appointment[] }>(`/api/appointments?childId=${encodeURIComponent(childId)}`, { token: getToken() })).appointments);
    } catch (e) { showNotification(e instanceof Error ? e.message : 'Could not load appointments.'); }
  }, [childId, view, showNotification]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 15_000);
    return () => window.clearInterval(timer);
  }, [refresh]);
  useEffect(() => { if (!editing) setProviderId(defaultProvider); }, [childId, defaultProvider, editing]);

  const resetForm = () => { setEditing(null); setTitle(''); setStartsAt(''); setEndsAt(''); setLocation(''); setProviderId(defaultProvider); };
  const startEdit = (a: Appointment) => {
    setView('child');
    setChildId(a.childId);
    setEditing(a);
    setTitle(a.title);
    setStartsAt(toLocalInput(a.startsAt));
    setEndsAt(toLocalInput(a.endsAt));
    setLocation(a.location ?? '');
    setProviderId(a.providerId ?? '');
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true);
    const body = {
      title,
      startsAt: new Date(startsAt).toISOString(),
      ...(endsAt ? { endsAt: new Date(endsAt).toISOString() } : {}),
      location,
      providerId: providerId || null,
    };
    try {
      if (editing) {
        await api(`/api/appointments/${encodeURIComponent(editing.id)}`, { method: 'PATCH', token: getToken(), body });
        showNotification(ar ? 'تم تحديث الموعد وإبلاغ الأسرة.' : 'Appointment updated. The family has been told.');
      } else {
        await api('/api/appointments', { method: 'POST', token: getToken(), body: { childId, ...body } });
        showNotification(ar ? 'تمت إضافة الموعد وإبلاغ الأسرة.' : 'Appointment added. The family has been told.');
      }
      resetForm();
      await refresh();
    } catch (e) { showNotification(e instanceof Error ? e.message : 'Could not save appointment.'); }
    finally { setBusy(false); }
  };

  const cancel = async (a: Appointment) => {
    if (!window.confirm(ar ? `إلغاء "${a.title}"؟ سيتم إبلاغ الأسرة.` : `Cancel "${a.title}"? The family will be told.`)) return;
    try {
      await api(`/api/appointments/${encodeURIComponent(a.id)}/cancel`, { method: 'PATCH', token: getToken(), body: {} });
      if (editing?.id === a.id) resetForm();
      await refresh();
    } catch (e) { showNotification(e instanceof Error ? e.message : 'Could not cancel appointment.'); }
  };

  const upcoming = items.filter((a) => a.status === 'scheduled' && new Date(a.endsAt ?? a.startsAt).getTime() >= Date.now());
  const roleName = (role: string) => ROLE_TITLE[role as RoleType]?.[ar ? 'ar' : 'en'] ?? role;
  const tab = (key: 'child' | 'mine', label: string) => (
    <button type="button" onClick={() => { setView(key); if (key === 'mine') resetForm(); }} aria-pressed={view === key}
      className={`flex-1 rounded-xl py-2 text-xs font-bold ${view === key ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-[#1F1B3A] border border-[#E8E2D9] dark:border-[#38325E]'}`}>{label}</button>
  );

  return <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 p-2 sm:items-center" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="appointments-title" dir={ar ? 'rtl' : 'ltr'} className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl bg-[#FAF6F0] dark:bg-[#17142D] p-5 shadow-2xl">
      <header className="mb-4 flex items-center justify-between"><h2 id="appointments-title" className="flex items-center gap-2 font-heading text-xl font-bold"><CalendarDays className="size-5 text-indigo-600" />{ar ? 'المواعيد' : 'Appointments'}</h2><button type="button" aria-label={ar ? 'إغلاق' : 'Close'} onClick={onClose} className="grid size-10 place-items-center rounded-xl hover:bg-black/5"><X className="size-5" /></button></header>

      {isClinician && <div className="mb-4 flex gap-2">{tab('child', ar ? 'حسب الطفل' : 'By child')}{tab('mine', ar ? 'جدولي' : 'My schedule')}</div>}

      {view === 'child' && <form onSubmit={save} className="mb-5 space-y-2 rounded-2xl border border-[#E8E2D9] dark:border-[#38325E] bg-white dark:bg-[#1F1B3A] p-4">
        {editing && <p className="rounded-lg bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">{ar ? `تعديل: ${editing.title}` : `Changing: ${editing.title}`}</p>}
        <label className="block text-xs font-semibold">{ar ? 'الطفل' : 'Child'}<select required disabled={!!editing} value={childId} onChange={(e) => setChildId(e.target.value)} className={`${input} mt-1`}>{children_.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="block text-xs font-semibold">{ar ? 'اسم الجلسة' : 'Session'}<input required minLength={2} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} className={`${input} mt-1`} placeholder={ar ? 'مثال: جلسة نطق' : 'e.g. Speech therapy'} /></label>
        <label className="block text-xs font-semibold">{ar ? 'الأخصائي' : 'Therapist'}<select value={providerId} onChange={(e) => setProviderId(e.target.value)} className={`${input} mt-1`}>
          <option value="">{ar ? '— بدون تحديد —' : '— Not set —'}</option>
          {team.map((m) => <option key={m.id} value={m.id}>{m.name} · {roleName(m.role)}</option>)}
        </select></label>
        {openHours && <p className="text-[11px] text-[#6B6785]" data-testid="open-hours">{ar ? 'ساعات العمل: ' : 'Opening hours: '}{openHours}</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><label className="block text-xs font-semibold">{ar ? 'البداية' : 'Starts'}<input required type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={`${input} mt-1`} /></label><label className="block text-xs font-semibold">{ar ? `النهاية (اختياري، ${minutes} دقيقة افتراضياً)` : `Ends (optional, ${minutes} min if empty)`}<input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={`${input} mt-1`} /></label></div>
        <label className="block text-xs font-semibold">{ar ? 'الموقع (اختياري)' : 'Location (optional)'}<input maxLength={160} value={location} onChange={(e) => setLocation(e.target.value)} className={`${input} mt-1`} /></label>
        <div className="flex gap-2">
          {editing && <button type="button" onClick={resetForm} className="flex-1 rounded-xl border border-[#E8E2D9] dark:border-[#38325E] py-2.5 text-sm font-semibold">{ar ? 'تراجع' : 'Discard'}</button>}
          <button disabled={busy || !childId || !startsAt || !title.trim()} className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : editing ? (ar ? 'حفظ التغيير' : 'Save change') : (ar ? 'إضافة موعد' : 'Add appointment')}</button>
        </div>
        <p className="text-[10px] text-[#6B6785]">{ar ? 'تُبلَّغ الأسرة والأخصائي بكل تغيير، ويصلهم تذكير قبل الموعد بيوم. لا يُسمح بحجزين متداخلين لنفس الطفل أو الأخصائي.' : 'The family and therapist are told about every change and reminded the day before. Overlapping bookings for the same child or therapist are refused.'}</p>
      </form>}

      <div className="space-y-2">
        {upcoming.map((a) => <article key={a.id} className="flex items-start justify-between gap-3 rounded-2xl border border-[#E8E2D9] dark:border-[#38325E] bg-white dark:bg-[#1F1B3A] p-3">
          <div className="min-w-0">
            <p className="font-bold text-sm">{a.title}</p>
            <p className="text-xs text-[#6B6785]">{new Date(a.startsAt).toLocaleString(ar ? 'ar' : undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{a.endsAt ? `–${new Date(a.endsAt).toLocaleTimeString(ar ? 'ar' : undefined, { hour: 'numeric', minute: '2-digit' })}` : ''}</p>
            <p className="text-xs text-[#6B6785]">{[children_.find((c) => c.id === a.childId)?.name, a.providerName, a.location].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="flex shrink-0 flex-col gap-1">
            <button type="button" onClick={() => startEdit(a)} className="rounded-lg border border-indigo-200 px-2 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">{ar ? 'تعديل' : 'Change'}</button>
            <button type="button" onClick={() => void cancel(a)} className="rounded-lg border border-rose-200 px-2 py-1 text-xs font-semibold text-rose-700">{ar ? 'إلغاء' : 'Cancel'}</button>
          </div>
        </article>)}
        {!upcoming.length && <p className="p-4 text-center text-sm text-[#6B6785]">{ar ? 'لا توجد مواعيد قادمة.' : 'No upcoming appointments.'}</p>}
      </div>
    </section>
  </div>;
};
