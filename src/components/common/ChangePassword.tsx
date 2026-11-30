import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const INPUT = 'w-full text-base px-3 py-2.5 rounded-xl border border-[#E8E2D9] dark:border-[#38325E] bg-white dark:bg-[#1F1B3A] text-[#1F1B3A] dark:text-white';

/** Real system only: change your own password from Settings. */
export const ChangePassword: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const { changePassword } = useAuth();
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < 8) return setNote({ ok: false, text: t('The new password must be at least 8 characters.', 'يجب ألا تقل كلمة المرور الجديدة عن 8 أحرف.') });
    if (next !== again) return setNote({ ok: false, text: t('The new passwords do not match.', 'كلمتا المرور غير متطابقتين.') });
    setBusy(true);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setAgain('');
      setNote({ ok: true, text: t('Password changed. Other devices were signed out.', 'تم تغيير كلمة المرور وتسجيل خروج الأجهزة الأخرى.') });
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : t('Something went wrong.', 'حدث خطأ.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-3.5 rounded-2xl bg-[#FAF6F0] dark:bg-[#252044] border border-[#E8E2D9] dark:border-[#38325E] space-y-2" data-testid="change-password">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center gap-2 text-xs font-bold text-[#1F1B3A] dark:text-white">
        <KeyRound className="w-4 h-4 text-[#4F46E5]" />
        {t('Change password', 'تغيير كلمة المرور')}
      </button>
      {open && (
        <form onSubmit={submit} className="space-y-2" noValidate>
          <input type="password" autoComplete="current-password" aria-label={t('Current password', 'كلمة المرور الحالية')} placeholder={t('Current password', 'كلمة المرور الحالية')} value={current} onChange={(e) => setCurrent(e.target.value)} className={INPUT} />
          <input type="password" autoComplete="new-password" aria-label={t('New password', 'كلمة المرور الجديدة')} placeholder={t('New password (8+ characters)', 'كلمة مرور جديدة (8 أحرف على الأقل)')} value={next} onChange={(e) => setNext(e.target.value)} className={INPUT} />
          <input type="password" autoComplete="new-password" aria-label={t('Repeat new password', 'أعد كتابة كلمة المرور الجديدة')} placeholder={t('Repeat new password', 'أعد كتابة كلمة المرور الجديدة')} value={again} onChange={(e) => setAgain(e.target.value)} className={INPUT} />
          {note && <p role="alert" className={note.ok ? 'text-xs text-emerald-700 dark:text-emerald-300' : 'text-xs text-rose-700 dark:text-rose-300'}>{note.text}</p>}
          <button type="submit" disabled={busy || !current || !next} className="w-full py-2.5 rounded-xl bg-[#4F46E5] disabled:opacity-50 text-white text-xs font-bold">{t('Save new password', 'حفظ كلمة المرور')}</button>
        </form>
      )}
    </div>
  );
};
