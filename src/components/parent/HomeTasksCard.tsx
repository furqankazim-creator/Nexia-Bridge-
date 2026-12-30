import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, ChevronDown, Circle, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { HomeTask, PracticeRating } from '../../types';
import { RATING, RATINGS, lastDays, localDay, logsFor, shrinkPhoto, weeklyGoal } from '../../utils/homePractice';
import { PracticeLogItem, WeekStrip } from '../common/HomePracticeViews';

/**
 * Parent side of home practice. For each task the therapist set: a week at a glance, "log today" in three taps
 * (how it went, an optional note and photo), and the therapist's replies. The therapist is told about each check-in.
 */
export const HomeTasksCard: React.FC = () => {
  const { activeChild, homeTasks, homePractice, setHomeTaskDone, language } = useApp();
  const isAr = language === 'ar';
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const tasks = homeTasks.filter((h) => h.childId === activeChild.id);
  if (tasks.length === 0) return null;
  const today = localDay();
  const open = tasks.filter((h) => (h.frequency === 'Once' ? !h.done : !homePractice.some((l) => l.taskId === h.id && l.date === today))).length;

  return (
    <section className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-3" data-testid="home-tasks-card">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-heading font-bold text-[15px] sm:text-base text-[#17152B] dark:text-white">{t('Home practice from your therapist', 'التدريب المنزلي من المعالج')}</h3>
          <p className="text-[11.5px] text-[#6B6785] dark:text-[#9D99B8] mt-0.5">{t('Tap to log today’s practice in 3 quick taps', 'اضغط لتسجيل تدريب اليوم بسهولة')}</p>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 tabular-nums ${open === 0 ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-[#EEF2FF] text-[#4F46E5] dark:bg-[#272252] dark:text-[#A5B4FC]'}`}>
          {open === 0 ? t('All done today ✓', 'مكتمل اليوم ✓') : `${open} ${t('to do today', 'متبقية اليوم')}`}
        </span>
      </div>
      <div className="divide-y divide-[#EFECE5] dark:divide-[#2B2648]">
        {tasks.map((h) => <TaskRow key={h.id} task={h} isAr={isAr} onUndo={() => setHomeTaskDone(h.id, false)} />)}
      </div>
    </section>
  );
};

const TaskRow: React.FC<{ task: HomeTask; isAr: boolean; onUndo: () => void }> = ({ task: h, isAr, onUndo }) => {
  const { homePractice, logHomePractice, showNotification } = useApp();
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const logs = logsFor(homePractice, h.id);
  const today = localDay();
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState(false);
  const [date, setDate] = useState(today);
  const existing = logs.find((l) => l.date === date);
  const [rating, setRating] = useState<PracticeRating | null>(existing?.rating ?? null);
  const [note, setNote] = useState(existing?.note ?? '');
  const [photo, setPhoto] = useState<string | undefined>(existing?.photo);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const once = h.frequency === 'Once';
  const todayLog = logs.find((l) => l.date === today);
  const latestReply = logs.find((l) => l.reply);

  const startFor = (day: string) => {
    const was = logs.find((l) => l.date === day);
    setDate(day);
    setRating(was?.rating ?? null);
    setNote(was?.note ?? '');
    setPhoto(was?.photo);
  };

  const pickPhoto = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try { setPhoto(await shrinkPhoto(file)); }
    catch (e) { showNotification(e instanceof Error ? e.message : t('That photo could not be added.', 'تعذّر إضافة الصورة.')); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ''; }
  };

  const save = () => {
    if (!rating) return;
    logHomePractice(h.id, { date, rating, note, photo });
    setOpen(false);
    showNotification(t('Saved. Your therapist can see it.', 'تم الحفظ. يمكن للمعالج رؤيته.'));
  };

  return (
    <div className="py-2.5 border-t border-[#EDE8DF] dark:border-[#38325E] first:border-t-0 space-y-2" data-testid="home-task">
      <div className="flex items-start gap-3">
        {(once ? h.done : !!todayLog) ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" /> : <Circle className="w-5 h-5 text-[#9AA7A4] shrink-0 mt-0.5" />}
        <div className="min-w-0 flex-1 space-y-1">
          <p className={`text-sm font-semibold ${once && h.done ? 'line-through text-[#6B6785]' : 'text-[#1F1B3A] dark:text-white'}`} dir="auto">{h.title}</p>
          {h.instructions && <p className="text-xs text-[#6B6785] whitespace-pre-line" dir="auto">{h.instructions}</p>}
          <p className="text-[11px] text-[#6B6785]">{h.frequency}{h.dueDate ? ` · ${t('due', 'الموعد')} ${h.dueDate}` : ''}{h.assignedBy ? ` · ${h.assignedBy}` : ''}</p>
          {!once && <WeekStrip logs={logs} isAr={isAr} goal={weeklyGoal(h.frequency)} />}
        </div>
      </div>

      {latestReply?.reply && !open && (
        <div className="ms-8 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 px-3 py-2">
          <p className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">{latestReply.reply.by} · {t('reply', 'ردّ')}</p>
          <p className="text-xs text-[#1F1B3A] dark:text-gray-200" dir="auto">{latestReply.reply.text}</p>
        </div>
      )}

      {!open && (
        <div className="ms-8 flex flex-wrap items-center gap-2">
          {once && h.done ? (
            <button type="button" onClick={onUndo} className="text-[11.5px] font-semibold text-[#6B6785] underline">{t('Not done yet', 'لم تُنجز بعد')}</button>
          ) : (
            <button type="button" onClick={() => { startFor(today); setOpen(true); }} className="px-3.5 py-1.5 rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-bold shadow-xs active:scale-95 transition">
              {todayLog ? t("Change today's practice", 'تعديل تدريب اليوم') : t("Log today's practice", 'سجّل تدريب اليوم')}
            </button>
          )}
          {todayLog && <span className={`px-2.5 py-0.5 rounded-full border text-[10.5px] font-bold ${RATING[todayLog.rating].chip}`}>{t('Today', 'اليوم')}: {RATING[todayLog.rating][isAr ? 'ar' : 'en']}</span>}
          {logs.length > 0 && (
            <button type="button" onClick={() => setHistory((v) => !v)} aria-expanded={history} className="inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-[#6B6785] hover:text-[#17152B] dark:hover:text-white">
              {t('History', 'السجل')} ({logs.length}) <ChevronDown className={`w-3.5 h-3.5 transition ${history ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
      )}

      {open && (
        <div className="ms-0 sm:ms-8 space-y-2.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EAE5DC] dark:border-[#342F58] p-3.5" data-testid="log-practice">
          <label className="flex items-center gap-2 text-[11.5px] font-semibold text-[#6B6785] dark:text-[#9D99B8]">
            {t('Day', 'اليوم')}
            <select value={date} onChange={(e) => startFor(e.target.value)} className="px-2.5 py-1 rounded-lg border border-[#E2DDD4] dark:border-[#38325E] bg-white dark:bg-[#1B1833] text-xs font-medium">
              {lastDays(7).reverse().map((d, i) => <option key={d} value={d}>{i === 0 ? t('Today', 'اليوم') : i === 1 ? t('Yesterday', 'أمس') : d}</option>)}
            </select>
          </label>
          <p className="text-xs font-bold text-[#17152B] dark:text-white">{t('How did it go?', 'كيف سار التدريب؟')}</p>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup">
            {RATINGS.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={rating === r} onClick={() => setRating(r)}
                className={`py-2 rounded-xl border text-[11px] font-bold transition ${rating === r ? RATING[r].chip + ' ring-2 ring-offset-1 ring-[#4F46E5]/40' : 'bg-white dark:bg-[#1B1833] border-[#E2DDD4] dark:border-[#38325E] text-[#4A4566] dark:text-gray-300'}`}>
                {RATING[r][isAr ? 'ar' : 'en']}
              </button>
            ))}
          </div>
          <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} dir="auto" placeholder={t('A short note (optional)', 'ملاحظة قصيرة (اختياري)')}
            className="w-full text-sm px-3 py-2 rounded-xl border border-[#E2DDD4] dark:border-[#38325E] bg-white dark:bg-[#1B1833] outline-none focus:border-[#4F46E5]" />
          <div className="flex items-center gap-2">
            {photo ? (
              <span className="relative">
                <img src={photo} alt="" className="w-14 h-14 rounded-xl object-cover border border-[#EAE5DC]" />
                <button type="button" aria-label={t('Remove photo', 'إزالة الصورة')} onClick={() => setPhoto(undefined)} className="absolute -top-1.5 -end-1.5 p-0.5 rounded-full bg-white shadow"><X className="w-3 h-3" /></button>
              </span>
            ) : (
              <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#1B1833] border border-[#E2DDD4] dark:border-[#38325E] text-xs font-semibold disabled:opacity-50">
                <Camera className="w-3.5 h-3.5 text-[#4F46E5]" /> {busy ? t('Preparing…', 'جارٍ التجهيز…') : t('Add a photo', 'أضف صورة')}
              </button>
            )}
            <input ref={fileInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pickPhoto(e.target.files?.[0])} />
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className="flex-1 py-2 rounded-xl bg-white dark:bg-[#1B1833] border border-[#E2DDD4] dark:border-[#38325E] text-xs font-semibold">{t('Cancel', 'إلغاء')}</button>
            <button type="button" disabled={!rating || busy} onClick={save} className="flex-1 py-2 rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-bold disabled:opacity-50 shadow-xs">
              {existing ? t('Save change', 'حفظ التعديل') : t('Save', 'حفظ')}
            </button>
          </div>
        </div>
      )}

      {history && !open && (
        <div className="ms-8">
          {logs.slice(0, 14).map((l) => <PracticeLogItem key={l.id} log={l} isAr={isAr} />)}
        </div>
      )}
    </div>
  );
};
