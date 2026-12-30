import React, { useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import type { HomePracticeLog } from '../../types';
import { RATING, lastDays, localDay } from '../../utils/homePractice';

const dayLabel = (iso: string, isAr: boolean, short = false) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(isAr ? 'ar' : undefined, short ? { weekday: 'narrow' } : { weekday: 'short', day: 'numeric', month: 'short' });
};

/** Seven dots, oldest to today: green on their own, amber with help, red not yet, empty no practice logged. */
export const WeekStrip: React.FC<{ logs: HomePracticeLog[]; isAr: boolean; goal?: number | null }> = ({ logs, isAr, goal }) => {
  const days = lastDays(7);
  const byDay = new Map(logs.map((l) => [l.date, l]));
  const done = days.filter((d) => byDay.has(d)).length;
  const today = localDay();
  return (
    <div className="flex items-center gap-2" aria-label={isAr ? `${done} من 7 أيام` : `${done} of the last 7 days`}>
      <div className="flex gap-1">
        {days.map((d) => {
          const l = byDay.get(d);
          return (
            <span key={d} className="flex flex-col items-center gap-0.5" title={`${dayLabel(d, isAr)}${l ? ` · ${RATING[l.rating][isAr ? 'ar' : 'en']}` : ''}`}>
              <span className={`w-3.5 h-3.5 rounded-full border ${l ? `${RATING[l.rating].dot} border-transparent` : 'border-[#CFC8BD] dark:border-[#4A4472]'} ${d === today ? 'ring-2 ring-offset-1 ring-indigo-300 dark:ring-offset-[#1F1B3A]' : ''}`} />
              <span className="text-[9px] text-[#6B6785] leading-none">{dayLabel(d, isAr, true)}</span>
            </span>
          );
        })}
      </div>
      <span className="text-[11px] font-semibold text-[#6B6785]">
        {done}{goal ? `/${goal}` : ''} {isAr ? 'هذا الأسبوع' : 'this week'}
      </span>
    </div>
  );
};

/** One check-in: the day, how it went, the parent's note and photo, and the therapist's reply. */
export const PracticeLogItem: React.FC<{
  log: HomePracticeLog;
  isAr: boolean;
  /** Therapist side: show a reply box. */
  onReply?: (text: string) => void;
}> = ({ log, isAr, onReply }) => {
  const [big, setBig] = useState(false);
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState(log.reply?.text ?? '');
  const r = RATING[log.rating];
  return (
    <div className="py-2 space-y-1.5 border-t border-[#EDE8DF] dark:border-[#38325E] first:border-t-0" data-testid="practice-log">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] font-semibold text-[#1F1B3A] dark:text-white">{dayLabel(log.date, isAr)}</span>
        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${r.chip}`}>{r[isAr ? 'ar' : 'en']}</span>
        {log.by && <span className="text-[10px] text-[#6B6785]">{log.by}</span>}
      </div>
      <div className="flex gap-2">
        {log.photo && (
          <button type="button" onClick={() => setBig(true)} className="shrink-0" aria-label={isAr ? 'عرض الصورة' : 'Show photo'}>
            <img src={log.photo} alt="" className="w-14 h-14 rounded-lg object-cover border border-[#E8E2D9] dark:border-[#38325E]" />
          </button>
        )}
        {log.note && <p className="text-xs text-[#4A4566] dark:text-gray-300 whitespace-pre-line" dir="auto">“{log.note}”</p>}
      </div>
      {log.reply && !replying && (
        <div className="ms-3 ps-2.5 border-s-2 border-indigo-300 dark:border-indigo-700">
          <p className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">{log.reply.by}</p>
          <p className="text-xs text-[#1F1B3A] dark:text-gray-200 whitespace-pre-line" dir="auto">{log.reply.text}</p>
        </div>
      )}
      {onReply && !replying && (
        <button type="button" onClick={() => setReplying(true)} className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
          <MessageCircle className="w-3.5 h-3.5" />
          {log.reply ? (isAr ? 'تعديل الرد' : 'Edit reply') : (isAr ? 'ردّ على الأسرة' : 'Reply to the family')}
        </button>
      )}
      {onReply && replying && (
        <form
          className="flex gap-2"
          onSubmit={(e) => { e.preventDefault(); onReply(text); setReplying(false); }}
        >
          <input
            autoFocus
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
            dir="auto"
            placeholder={isAr ? 'مثال: أحسنتم! جرّبوا مساعدة أقل غداً' : 'e.g. Well done! Try one less prompt tomorrow'}
            className="flex-1 min-w-0 text-xs px-3 py-2 rounded-xl border border-[#DCE3E1] dark:border-[#38325E] bg-white dark:bg-transparent outline-none"
          />
          <button type="submit" className="px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">{isAr ? 'إرسال' : 'Send'}</button>
        </form>
      )}
      {big && log.photo && (
        <div className="fixed inset-0 z-[120] bg-black/80 flex items-center justify-center p-4" role="dialog" aria-modal="true" onClick={() => setBig(false)}>
          <img src={log.photo} alt="" className="max-w-full max-h-full rounded-xl" />
          <button type="button" aria-label={isAr ? 'إغلاق' : 'Close'} className="absolute top-4 end-4 p-2 rounded-full bg-white/90"><X className="w-5 h-5" /></button>
        </div>
      )}
    </div>
  );
};
