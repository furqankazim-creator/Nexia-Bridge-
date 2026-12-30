import React, { useEffect, useState } from 'react';
import { Bell, Clock, Smartphone } from 'lucide-react';
import { api, getToken } from '../../api/client';

interface Prefs {
  push: boolean;
  language: 'en' | 'ar';
  quietHours: { on: boolean; start: string; end: string; timeZone: string };
  devices: number;
}

const Toggle: React.FC<{ on: boolean; onClick: () => void; label: string; color: string; disabled?: boolean }> = ({ on, onClick, label, color, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
    className={`w-11 h-6 rounded-full transition p-1 flex items-center shrink-0 disabled:opacity-50 ${on ? `${color} justify-end` : 'bg-gray-300 dark:bg-gray-700 justify-start'}`}
  >
    <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
  </button>
);

/** Real system: phone alerts and quiet hours, saved on the account so they apply on every device. */
export const NotificationPrefs: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';

  useEffect(() => {
    let gone = false;
    api<{ prefs: Prefs }>('/api/me/prefs', { token: getToken() })
      .then(({ prefs }) => { if (!gone) setPrefs(prefs); })
      .catch((e) => { if (!gone) setError(e instanceof Error ? e.message : 'Could not load your settings.'); });
    return () => { gone = true; };
  }, []);

  const save = async (patch: Partial<Pick<Prefs, 'push' | 'quietHours'>>) => {
    if (!prefs) return;
    const before = prefs;
    setPrefs({ ...prefs, ...patch });
    setBusy(true);
    setError('');
    try {
      const body = patch.quietHours ? { ...patch, quietHours: { ...patch.quietHours, timeZone } } : patch;
      const { prefs: saved } = await api<{ prefs: Prefs }>('/api/me/prefs', { method: 'PUT', token: getToken(), body });
      setPrefs(saved);
    } catch (e) {
      setPrefs(before);
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  const card = 'p-3.5 rounded-[20px] bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] shadow-card';
  if (!prefs) {
    return error ? <p className="text-[11px] text-red-600">{error}</p> : null;
  }
  const q = prefs.quietHours;
  return (
    <div className="space-y-2" data-testid="notification-prefs">
      <div className={`${card} flex items-center justify-between gap-3`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <span className="font-bold text-[#17152B] dark:text-white block">{isAr ? 'إشعارات الهاتف' : 'Phone alerts'}</span>
            <span className="text-[10.5px] text-[#6B6785] dark:text-[#9D99B8] block leading-snug">
              {isAr ? 'رسائل، أهداف، جلسات، مواعيد — حتى عندما يكون التطبيق مغلقاً' : 'Messages, goals, sessions and appointments, even when the app is closed'}
            </span>
          </div>
        </div>
        <Toggle on={prefs.push} disabled={busy} color="bg-[#4F46E5]" label={isAr ? 'إشعارات الهاتف' : 'Phone alerts'} onClick={() => save({ push: !prefs.push })} />
      </div>

      <div className={`${card} space-y-2.5`}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-500 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <span className="font-bold text-[#17152B] dark:text-white block">{isAr ? 'ساعات الهدوء' : 'Quiet hours'}</span>
              <span className="text-[10.5px] text-[#6B6785] dark:text-[#9D99B8] block leading-snug">
                {isAr ? 'لا تنبيه على الهاتف في هذه الساعات؛ تبقى الإشعارات في التطبيق' : 'No phone alerts in these hours; notifications still wait in the app'}
              </span>
            </div>
          </div>
          <Toggle on={q.on} disabled={busy} color="bg-[#4F46E5]" label={isAr ? 'ساعات الهدوء' : 'Quiet hours'} onClick={() => save({ quietHours: { ...q, on: !q.on } })} />
        </div>
        {q.on && (
          <div className="flex items-center gap-2 text-[11px] text-[#6B6785] pt-1">
            <label className="flex items-center gap-1.5 font-semibold">
              {isAr ? 'من' : 'From'}
              <input type="time" value={q.start} disabled={busy} onChange={(e) => e.target.value && save({ quietHours: { ...q, start: e.target.value } })} className="px-2.5 py-1 rounded-xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] text-[#17152B] dark:text-white" />
            </label>
            <label className="flex items-center gap-1.5 font-semibold">
              {isAr ? 'إلى' : 'to'}
              <input type="time" value={q.end} disabled={busy} onChange={(e) => e.target.value && save({ quietHours: { ...q, end: e.target.value } })} className="px-2.5 py-1 rounded-xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] text-[#17152B] dark:text-white" />
            </label>
          </div>
        )}
      </div>

      <p className="flex items-center gap-1.5 text-[10px] text-[#6B6785] px-1">
        <Smartphone className="w-3.5 h-3.5" />
        {prefs.devices > 0
          ? (isAr ? `مسجّل على ${prefs.devices} هاتف` : `Registered on ${prefs.devices} phone${prefs.devices === 1 ? '' : 's'}`)
          : (isAr ? 'افتح تطبيق الهاتف وسجّل الدخول لتصلك التنبيهات على هاتفك' : 'Sign in on the phone app to get alerts on your phone')}
      </p>
      {error && <p className="text-[11px] text-red-600">{error}</p>}
    </div>
  );
};
