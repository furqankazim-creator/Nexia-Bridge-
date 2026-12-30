import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart2,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  FolderHeart,
  Hand,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Receipt,
  Smile,
  Sparkles,
  Target as TargetIcon,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import type { SavedSession, Target } from '../../types';
import { DISCIPLINE_LABEL } from '../../utils/org';
import { HomeTasksCard } from './HomeTasksCard';
import { VoiceTipsCard } from './VoiceTipsCard';
import { BehaviorPlanCard } from './BehaviorPlanCard';
import { api, getToken } from '../../api/client';

/** The parent's Home, Progress and Sessions built only from what the child's team really saved. */

const CARD = 'bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] shadow-card';
const DAY = 86_400_000;

const useT = () => {
  const { language } = useApp();
  const isAr = language === 'ar';
  return { isAr, t: (en: string, ar: string) => (isAr ? ar : en) };
};

const ago = (iso: string, isAr: boolean): string => {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return '';
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return isAr ? 'الآن' : 'Just now';
  if (h < 24) return isAr ? `منذ ${h} ساعة` : `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return isAr ? 'أمس' : 'Yesterday';
  if (d < 7) return isAr ? `منذ ${d} أيام` : `${d} days ago`;
  return new Date(iso).toLocaleDateString(isAr ? 'ar' : 'en-GB', { day: 'numeric', month: 'short' });
};

const result = (s: SavedSession, isAr: boolean): string => {
  const m = s.summary;
  if (m.percentIndependent != null) return isAr ? `${m.percentIndependent}% باستقلالية` : `${m.percentIndependent}% independent`;
  if (m.frequency != null) return isAr ? `${m.frequency} مرات` : `${m.frequency} times`;
  if (m.ratePerMinute != null) return isAr ? `${m.ratePerMinute} في الدقيقة` : `${m.ratePerMinute} per minute`;
  if (m.meanDurationSec != null) return isAr ? `${m.meanDurationSec} ثانية` : `${m.meanDurationSec}s on average`;
  return isAr ? `${m.scoredTrials} محاولات` : `${m.scoredTrials} trials`;
};

const progressOf = (t: Target) => Math.max(0, Math.min(100, Math.round((t.currentPerformance / Math.max(1, t.criterionThreshold)) * 100)));

const TONE = {
  green: 'bg-emerald-50 text-emerald-700 border border-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/50',
  amber: 'bg-amber-50 text-amber-700 border border-amber-200/70 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/50',
  grey: 'bg-[#F4F1EA] text-[#5C5975] border border-[#E5E0D8] dark:bg-white/10 dark:text-gray-300 dark:border-white/10',
  indigo: 'bg-[#EEF2FF] text-[#4338CA] border border-[#D8E0FF] dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/50',
} as const;

const DISC_META: Record<string, { icon: React.ReactNode; bg: string; bar: string; pill: string }> = {
  speech: {
    icon: <MessageSquare className="w-4 h-4" />,
    bg: 'bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300',
    bar: 'from-violet-500 to-indigo-500',
    pill: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
  },
  ot: {
    icon: <Hand className="w-4 h-4" />,
    bg: 'bg-teal-50 text-teal-600 dark:bg-teal-950/50 dark:text-teal-300',
    bar: 'from-teal-500 to-emerald-500',
    pill: 'bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300',
  },
  behavior: {
    icon: <Activity className="w-4 h-4" />,
    bg: 'bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/50 dark:text-indigo-300',
    bar: 'from-indigo-500 to-blue-500',
    pill: 'bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/50 dark:text-indigo-300',
  },
  remedial: {
    icon: <BookOpen className="w-4 h-4" />,
    bg: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300',
    bar: 'from-amber-500 to-orange-500',
    pill: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  },
  teacher: {
    icon: <Sparkles className="w-4 h-4" />,
    bg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300',
    bar: 'from-emerald-500 to-teal-500',
    pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
};

const discMetaOf = (d: string) => DISC_META[d] ?? DISC_META.behavior;

/** One plain word for how a discipline's goals are going. */
const skillState = (ts: Target[], isAr: boolean): { label: string; tone: keyof typeof TONE } => {
  if (ts.every((x) => x.status === 'mastered')) return { label: isAr ? 'تم الإتقان' : 'Mastered', tone: 'indigo' };
  const improving = ts.some((x) => x.lastThreeSessions.length >= 2 && x.lastThreeSessions[x.lastThreeSessions.length - 1] > x.lastThreeSessions[0]);
  if (improving) return { label: isAr ? 'في تحسن' : 'Improving', tone: 'green' };
  if (ts.every((x) => x.lastThreeSessions.length === 0)) return { label: isAr ? 'بداية' : 'Getting started', tone: 'grey' };
  return { label: isAr ? 'قيد التطور' : 'Developing', tone: 'amber' };
};

const goalStatusLabel = (status: string, isAr: boolean): string => {
  if (status === 'mastered') return isAr ? 'متقن ✓' : 'Mastered ✓';
  if (status === 'generalization' || status === 'maintenance') return isAr ? 'تعميم' : 'Generalizing';
  if (status === 'baseline') return isAr ? 'خط الأساس' : 'Baseline';
  return isAr ? 'قيد التدريب' : 'In Teaching';
};

/** Compact circular SVG progress ring. */
const ProgressRing: React.FC<{ value: number; size?: number; stroke?: number; light?: boolean }> = ({ value, size = 68, stroke = 6, light }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className={light ? 'stroke-white/25' : 'stroke-[#EAE5DC] dark:stroke-[#2E294D]'} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className={light ? 'stroke-white transition-all duration-700' : 'stroke-[#4F46E5] dark:stroke-[#818CF8] transition-all duration-700'}
        />
      </svg>
      <span className={`absolute font-heading font-extrabold tabular-nums ${size >= 68 ? 'text-[15px]' : 'text-xs'} ${light ? 'text-white' : 'text-[#17152B] dark:text-white'}`}>
        {clamped}%
      </span>
    </div>
  );
};

const Empty: React.FC<{ icon: React.ReactNode; title: string; text: string }> = ({ icon, title, text }) => (
  <div className={`${CARD} p-7 text-center space-y-2.5`}>
    <div className="w-12 h-12 mx-auto rounded-2xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center">{icon}</div>
    <p className="font-heading font-bold text-[15px] text-[#17152B] dark:text-white">{title}</p>
    <p className="text-xs text-[#6B6785] dark:text-[#9D99B8] max-w-xs mx-auto leading-relaxed">{text}</p>
  </div>
);

interface Nav {
  goTab: (tab: string) => void;
  goDiscipline: (d: string) => void;
  openGoal: (t: Target) => void;
}

const useChildData = () => {
  const { activeChild, targets, savedSessions, homeTasks, observations } = useApp();
  return useMemo(() => {
    const notes = observations.filter((o) => (o.childId ?? o.studentId) === activeChild.id && o.at).sort((a, b) => b.at!.localeCompare(a.at!));
    const goals = targets.filter((t) => t.childId === activeChild.id && t.approvalStatus === 'approved');
    const waiting = targets.filter((t) => t.childId === activeChild.id && t.approvalStatus !== 'approved').length;
    const sessions = savedSessions.filter((s) => s.childId === activeChild.id).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    const tasks = homeTasks.filter((h) => h.childId === activeChild.id);
    return { child: activeChild, goals, waiting, sessions, tasks, notes };
  }, [activeChild, targets, savedSessions, homeTasks, observations]);
};

/* ------------------------------------------------------------------ Home */

export const RealHome: React.FC<Nav> = ({ goTab, goDiscipline, openGoal }) => {
  const { isAr, t } = useT();
  const { setChildScheduleMode, contacts } = useApp();
  const { child, goals, waiting, sessions, tasks, notes } = useChildData();

  const byDiscipline = (Object.keys(DISCIPLINE_LABEL) as string[])
    .map((d) => ({ d, ts: goals.filter((g) => g.discipline === d) }))
    .filter((x) => x.ts.length > 0);

  const overallAvg = goals.length ? Math.round(goals.reduce((a, g) => a + progressOf(g), 0) / goals.length) : 0;
  const masteredCount = goals.filter((g) => g.status === 'mastered').length;

  const updates = useMemo(() => {
    const items: { id: string; at: string; title: string; text: string; icon: React.ReactNode; tone: string; go: () => void }[] = [];
    for (const s of sessions.slice(0, 4)) {
      items.push({
        id: s.id,
        at: s.savedAt,
        icon: <CalendarDays className="w-4.5 h-4.5" />,
        tone: 'bg-[#EEF2FF] text-[#4F46E5] dark:bg-[#272252] dark:text-[#A5B4FC]',
        go: () => goTab('Sessions'),
        title: isAr ? `جلسة ${DISCIPLINE_LABEL[s.role]?.ar ?? ''}` : `${DISCIPLINE_LABEL[s.role]?.en ?? s.role} session`,
        text: `${s.therapistName} · ${s.targetName} · ${result(s, isAr)}${s.familyNote ? ` — ${s.familyNote}` : ''}`,
      });
    }
    for (const n of notes.slice(0, 3)) {
      items.push({
        id: n.id,
        at: n.at!,
        icon: <Sparkles className="w-4.5 h-4.5" />,
        tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300',
        go: () => goTab('Sessions'),
        title: t('Classroom note', 'ملاحظة من الفصل'),
        text: `${n.teacherName} · ${n.activity} · ${n.result}${n.observation ? ` — ${n.observation}` : ''}`,
      });
    }
    for (const h of tasks.filter((x) => x.createdAt && !x.done).slice(0, 3)) {
      items.push({
        id: h.id,
        at: h.createdAt!,
        icon: <CheckCircle2 className="w-4.5 h-4.5" />,
        tone: 'bg-teal-50 text-teal-600 dark:bg-teal-950/50 dark:text-teal-300',
        go: () => undefined,
        title: t('New home task', 'مهمة منزلية جديدة'),
        text: `${h.title}${h.assignedBy ? ` · ${h.assignedBy}` : ''}`,
      });
    }
    for (const g of goals.filter((x) => x.status === 'mastered')) {
      const at = g.history?.filter((e) => e.action === 'approved' || e.action === 'edited').map((e) => e.at).sort().pop();
      if (at) {
        items.push({
          id: g.id,
          at,
          icon: <Award className="w-4.5 h-4.5" />,
          tone: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300',
          go: () => openGoal(g),
          title: t('Goal mastered', 'تم إتقان هدف'),
          text: g.name,
        });
      }
    }
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, tasks, goals, notes, isAr]);

  const week = useMemo(() => {
    const since = Date.now() - 7 * DAY;
    const ss = sessions.filter((s) => new Date(s.savedAt).getTime() >= since);
    const done = tasks.filter((h) => h.done && h.doneAt && new Date(h.doneAt).getTime() >= since).length;
    const byRole = new Map<string, number>();
    ss.forEach((s) => byRole.set(s.role, (byRole.get(s.role) ?? 0) + 1));
    return { sessions: ss.length, done, open: tasks.filter((h) => !h.done).length, byRole: [...byRole.entries()] };
  }, [sessions, tasks]);

  const teamCount = contacts.length;

  return (
    <div className="space-y-5 pb-28 animate-in fade-in" data-testid="real-home">
      {/* Executive Care Overview Hero */}
      <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#4F46E5] via-[#4338CA] to-[#312E81] text-white p-5 sm:p-6 shadow-md">
        <div className="absolute -top-12 -end-12 w-40 h-40 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="relative flex items-center justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-semibold tracking-wide backdrop-blur-xs">
              <Sparkles className="w-3 h-3" />
              {t('Weekly Care Overview', 'ملخص الرعاية الأسبوعي')}
            </span>
            <h2 className="font-heading text-[22px] sm:text-[26px] leading-tight font-extrabold tracking-tight truncate">
              {t(`${child.name}’s week`, `أسبوع ${child.name}`)}
            </h2>
            <p className="text-xs sm:text-[13px] text-indigo-100/90 leading-relaxed max-w-md">
              {t('What the care team is working on, and how you can support at home.', 'ما يعمل عليه فريق الرعاية، وكيف يمكنك الدعم في المنزل.')}
            </p>
          </div>
          {goals.length > 0 && (
            <button type="button" onClick={() => goTab('Progress')} className="flex flex-col items-center gap-1 shrink-0 active:scale-95 transition" aria-label={t('View progress', 'عرض التقدم')}>
              <ProgressRing value={overallAvg} size={66} stroke={6} light />
              <span className="text-[10px] font-semibold text-indigo-100">{t('Avg progress', 'متوسط التقدم')}</span>
            </button>
          )}
        </div>

        {/* 3 Weekly KPI Pills */}
        <div className="relative grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-white/15 text-center">
          {[
            { n: week.sessions, l: t('Sessions (7d)', 'جلسات الأسبوع') },
            { n: week.done, l: t('Tasks done', 'مهام مكتملة') },
            { n: `${masteredCount}/${goals.length}`, l: t('Mastered', 'أهداف متقنة') },
          ].map((x) => (
            <div key={x.l} className="rounded-2xl bg-white/12 backdrop-blur-xs px-2 py-2.5">
              <span className="font-heading font-extrabold text-lg sm:text-xl leading-none tabular-nums block">{x.n}</span>
              <span className="text-[10.5px] text-indigo-100/90 font-medium mt-1 block truncate">{x.l}</span>
            </div>
          ))}
        </div>
        {week.byRole.length > 0 && (
          <p className="relative text-[11px] text-indigo-100/80 mt-2.5 truncate">
            {week.byRole.map(([r, n]) => `${isAr ? DISCIPLINE_LABEL[r]?.ar : DISCIPLINE_LABEL[r]?.en ?? r}: ${n}`).join(' · ')}
          </p>
        )}
      </section>

      {waiting > 0 && (
        <button type="button" onClick={() => goTab('Targets')} className="w-full rounded-[20px] p-4 flex items-center justify-between gap-3 text-start bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/60 hover:border-amber-400 transition">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Clock className="w-4.5 h-4.5" />
            </span>
            <span className="text-xs sm:text-sm text-[#17152B] dark:text-amber-100 leading-snug">
              <strong>{waiting} {t(waiting === 1 ? 'new goal is' : 'new goals are', waiting === 1 ? 'هدف جديد' : 'أهداف جديدة')}</strong>{' '}
              {t('waiting for supervisor approval. View in Targets.', 'بانتظار اعتماد المشرف. اطّلع عليها في الأهداف.')}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-700 shrink-0 rtl:rotate-180" />
        </button>
      )}

      {/* Care Domains / Skills */}
      <section className="space-y-2.5" aria-label={t('Skills', 'المهارات')}>
        <div className="flex items-center justify-between px-0.5">
          <h3 className="font-heading text-[17px] font-bold text-[#17152B] dark:text-white">{t('Care plan domains', 'مجالات خطة الرعاية')}</h3>
          {byDiscipline.length > 0 && (
            <button type="button" onClick={() => goTab('Progress')} className="text-xs font-bold text-[#4F46E5] dark:text-[#A5B4FC] inline-flex items-center gap-0.5">
              {t('All progress', 'كل التقدم')} <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          )}
        </div>
        <div className={`${CARD} divide-y divide-[#EFECE5] dark:divide-[#2B2648] overflow-hidden`}>
          {byDiscipline.length === 0 && (
            <div className="p-5 text-sm text-[#6B6785] dark:text-[#9D99B8] leading-relaxed">
              {t('Goals will appear here when your child’s therapists add them and a supervisor approves them.', 'ستظهر الأهداف هنا عندما يضيفها المعالجون ويعتمدها المشرف.')}
            </div>
          )}
          {byDiscipline.map(({ d, ts }) => {
            const st = skillState(ts, isAr);
            const lead = ts.find((x) => x.status !== 'mastered') ?? ts[0];
            const avg = Math.round(ts.reduce((a, g) => a + progressOf(g), 0) / ts.length);
            const dm = discMetaOf(d);
            return (
              <button key={d} type="button" onClick={() => goDiscipline(d)} className="w-full p-4 flex items-center gap-3 text-start hover:bg-[#FAF8F5] dark:hover:bg-[#231F3D] active:bg-[#F4F1EA] transition">
                <span className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${dm.bg}`}>{dm.icon}</span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-heading font-bold text-[14.5px] text-[#17152B] dark:text-white truncate">{isAr ? DISCIPLINE_LABEL[d].ar : DISCIPLINE_LABEL[d].en}</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 ${TONE[st.tone]}`}>{st.label}</span>
                  </div>
                  <p className="text-[11.5px] text-[#6B6785] dark:text-[#9D99B8] truncate" dir="auto">
                    {ts.length} {t(ts.length === 1 ? 'goal' : 'goals', 'أهداف')} · {lead.name}
                  </p>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 bg-[#F0ECE4] dark:bg-[#2B2648] rounded-full overflow-hidden">
                      <div className={`h-full bg-gradient-to-r ${dm.bar} rounded-full`} style={{ width: `${avg}%` }} />
                    </div>
                    <span className="text-[11px] font-bold text-[#5C5975] dark:text-[#B9B5D6] tabular-nums">{avg}%</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#9D99B8] shrink-0 rtl:rotate-180" />
              </button>
            );
          })}
        </div>
      </section>

      {/* Home Practice, Spoken Tips, Behavior Plan */}
      <HomeTasksCard />
      <VoiceTipsCard />
      <BehaviorPlanCard />

      {/* Recent Care Updates */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="font-heading text-[17px] font-bold text-[#17152B] dark:text-white">{t('Recent updates', 'آخر التحديثات')}</h3>
          {updates.length > 0 && (
            <button type="button" onClick={() => goTab('Sessions')} className="text-xs font-bold text-[#4F46E5] dark:text-[#A5B4FC] inline-flex items-center gap-0.5">
              {t('All sessions', 'كل الجلسات')} <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          )}
        </div>
        {updates.length === 0 ? (
          <Empty icon={<Smile className="w-5 h-5" />} title={t('Nothing yet', 'لا شيء بعد')} text={t('After the first session, you will see what was worked on and how it went.', 'بعد الجلسة الأولى سترى ما تم العمل عليه وكيف سارت.')} />
        ) : (
          <div className={`${CARD} divide-y divide-[#EFECE5] dark:divide-[#2B2648] overflow-hidden`}>
            {updates.map((u) => (
              <button key={u.id} type="button" onClick={u.go} className="w-full p-3.5 sm:p-4 flex items-start gap-3 text-start hover:bg-[#FAF8F5] dark:hover:bg-[#231F3D] transition">
                <div className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${u.tone}`}>{u.icon}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-heading font-bold text-[13.5px] text-[#17152B] dark:text-white truncate">{u.title}</h4>
                    <span className="text-[11px] text-[#7C7896] dark:text-[#9D99B8] shrink-0 tabular-nums">{ago(u.at, isAr)}</span>
                  </div>
                  <p className="text-xs text-[#6B6785] dark:text-[#A5A0C2] mt-0.5 leading-relaxed line-clamp-2" dir="auto">{u.text}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Quick Actions 2x2 Grid */}
      <section className="space-y-2.5">
        <h3 className="font-heading text-[17px] font-bold text-[#17152B] dark:text-white px-0.5">{t('Quick actions', 'إجراءات سريعة')}</h3>
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          {[
            {
              icon: <MessageSquare className="w-5 h-5" />,
              tone: 'bg-[#EEF2FF] text-[#4F46E5] dark:bg-[#272252] dark:text-[#A5B4FC]',
              title: t('Care Team', 'فريق الرعاية'),
              sub: teamCount ? t(`${teamCount} specialists`, `${teamCount} مختصين`) : t('Message team', 'راسل الفريق'),
              onClick: () => goTab('Messages'),
            },
            {
              icon: <FolderHeart className="w-5 h-5" />,
              tone: 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300',
              title: t('Medical Vault', 'السجلات الطبية'),
              sub: t('Reports & sharing', 'التقارير والمشاركة'),
              onClick: () => goTab('Records'),
            },
            {
              icon: <TargetIcon className="w-5 h-5" />,
              tone: 'bg-teal-50 text-teal-600 dark:bg-teal-950/50 dark:text-teal-300',
              title: t('Care Goals', 'الأهداف'),
              sub: t(`${goals.length} approved`, `${goals.length} معتمدة`),
              onClick: () => goTab('Targets'),
            },
            {
              icon: <Smile className="w-5 h-5" />,
              tone: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300',
              title: t('Child Mode', 'وضع الطفل'),
              sub: t('Visual routine', 'روتين مصوّر'),
              onClick: () => setChildScheduleMode(true),
            },
          ].map((item) => (
            <button key={item.title} type="button" onClick={item.onClick} className={`${CARD} p-3.5 sm:p-4 text-start hover:border-[#4F46E5]/50 active:scale-[0.98] transition space-y-2.5`}>
              <span className={`w-10 h-10 rounded-2xl flex items-center justify-center ${item.tone}`}>{item.icon}</span>
              <div>
                <p className="font-heading font-bold text-[14px] text-[#17152B] dark:text-white leading-tight">{item.title}</p>
                <p className="text-[11.5px] text-[#6B6785] dark:text-[#9D99B8] mt-0.5 truncate">{item.sub}</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};

/* -------------------------------------------------------------- Progress */

export const RealProgress: React.FC<Nav> = ({ goDiscipline, openGoal }) => {
  const { isAr, t } = useT();
  const { child, goals, sessions, tasks } = useChildData();
  const [discFilter, setDiscFilter] = useState<string>('all');
  const monthAgo = Date.now() - 30 * DAY;
  const mastered = goals.filter((g) => g.status === 'mastered').length;
  const recentSessionCount = sessions.filter((s) => new Date(s.savedAt).getTime() >= monthAgo).length;
  const overallAvg = goals.length ? Math.round(goals.reduce((a, g) => a + progressOf(g), 0) / goals.length) : 0;

  const allRows = (Object.keys(DISCIPLINE_LABEL) as string[])
    .map((d) => ({ d, ts: goals.filter((g) => g.discipline === d) }))
    .filter((x) => x.ts.length);
  const rows = discFilter === 'all' ? allRows : allRows.filter((x) => x.d === discFilter);
  const doneTasks = tasks.filter((h) => h.done).length;
  const taskPct = tasks.length ? Math.round((doneTasks / tasks.length) * 100) : 0;

  return (
    <div className="space-y-5 pb-28 animate-in fade-in" data-testid="real-progress">
      <div>
        <h2 className="font-heading text-[24px] sm:text-[26px] leading-tight font-extrabold text-[#17152B] dark:text-white tracking-tight">
          {t('Progress & Mastery', 'التقدم والإتقان')}
        </h2>
        <p className="text-xs sm:text-sm text-[#6B6785] dark:text-[#9D99B8] mt-1 leading-relaxed">
          {t(`How ${child.name} is advancing across goals. Mastery is reached when the criterion is met across 3 sessions.`, `كيف يتقدم ${child.name} في كل هدف. يُتقن الهدف عند تحقيق المعيار في ثلاث جلسات.`)}
        </p>
      </div>

      {/* Mastery Hero + 4 KPI Cards */}
      <section className={`${CARD} p-4 sm:p-5 space-y-4`}>
        <div className="flex items-center gap-4">
          <ProgressRing value={overallAvg} size={74} stroke={7} />
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#4F46E5] dark:text-[#A5B4FC]">
              <TrendingUp className="w-3.5 h-3.5" />
              {t('Overall goal attainment', 'معدل تحقيق الأهداف')}
            </span>
            <p className="font-heading font-bold text-[15px] sm:text-base text-[#17152B] dark:text-white mt-0.5">
              {mastered > 0
                ? t(`${mastered} of ${goals.length} goals mastered`, `تم إتقان ${mastered} من ${goals.length} أهداف`)
                : t(`${goals.length} active goals in progress`, `${goals.length} أهداف نشطة قيد التقدم`)}
            </p>
            <p className="text-[11.5px] text-[#6B6785] dark:text-[#9D99B8] mt-0.5">
              {t(`${recentSessionCount} clinical sessions recorded in the last 30 days`, `${recentSessionCount} جلسة مسجلة خلال آخر ٣٠ يوماً`)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          {[
            { n: goals.length, l: t('Approved goals', 'أهداف معتمدة'), tone: 'text-[#4F46E5] dark:text-[#A5B4FC]' },
            { n: goals.length - mastered, l: t('In teaching', 'قيد التدريب'), tone: 'text-teal-600 dark:text-teal-300' },
            { n: mastered, l: t('Mastered', 'متقنة'), tone: 'text-emerald-600 dark:text-emerald-300' },
            { n: recentSessionCount, l: t('Sessions (30d)', 'جلسات / ٣٠ يوماً'), tone: 'text-amber-600 dark:text-amber-300' },
          ].map((x) => (
            <div key={x.l} className="rounded-2xl bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EFECE5] dark:border-[#302B50] p-3">
              <span className={`font-heading font-extrabold text-xl tabular-nums block ${x.tone}`}>{x.n}</span>
              <p className="text-[10.5px] text-[#6B6785] dark:text-[#9D99B8] font-semibold mt-0.5">{x.l}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Discipline Filter Chips */}
      {allRows.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={discFilter === 'all'}
            onClick={() => setDiscFilter('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 transition ${discFilter === 'all' ? 'bg-[#4F46E5] text-white shadow-xs' : 'bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] text-[#5C5975] dark:text-[#A9A5C7]'}`}
          >
            {t('All domains', 'كل المجالات')} ({goals.length})
          </button>
          {allRows.map(({ d, ts }) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={discFilter === d}
              onClick={() => setDiscFilter(d)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 transition ${discFilter === d ? 'bg-[#4F46E5] text-white shadow-xs' : 'bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] text-[#5C5975] dark:text-[#A9A5C7]'}`}
            >
              {isAr ? DISCIPLINE_LABEL[d].ar : DISCIPLINE_LABEL[d].en} ({ts.length})
            </button>
          ))}
        </div>
      )}

      {rows.length === 0 && (
        <Empty icon={<BarChart2 className="w-5 h-5" />} title={t('No goals yet', 'لا توجد أهداف بعد')} text={t('Progress appears once your child’s therapists add goals and a supervisor approves them.', 'يظهر التقدم بعد أن يضيف المعالجون الأهداف ويعتمدها المشرف.')} />
      )}

      {/* Discipline Progress Cards */}
      <div className="space-y-3.5">
        {rows.map(({ d, ts }) => {
          const avg = Math.round(ts.reduce((a, g) => a + progressOf(g), 0) / ts.length);
          const dm = discMetaOf(d);
          return (
            <section key={d} className={`${CARD} p-4 sm:p-5 space-y-3.5`}>
              <button type="button" onClick={() => goDiscipline(d)} className="w-full flex items-center justify-between gap-3 text-start group">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${dm.bg}`}>{dm.icon}</span>
                  <div className="min-w-0">
                    <h3 className="font-heading font-bold text-[15px] text-[#17152B] dark:text-white truncate">{isAr ? DISCIPLINE_LABEL[d].ar : DISCIPLINE_LABEL[d].en}</h3>
                    <p className="text-[11px] text-[#6B6785] dark:text-[#9D99B8]">{ts.length} {t(ts.length === 1 ? 'goal' : 'goals', 'أهداف')}</p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#EEF2FF] dark:bg-[#272252] text-xs font-extrabold text-[#4F46E5] dark:text-[#A5B4FC] tabular-nums shrink-0">
                  {avg}%
                </span>
              </button>

              <div className="h-2 w-full bg-[#F0ECE4] dark:bg-[#2B2648] rounded-full overflow-hidden">
                <div className={`h-full bg-gradient-to-r ${dm.bar} rounded-full transition-all duration-500`} style={{ width: `${avg}%` }} />
              </div>

              <div className="divide-y divide-[#EFECE5] dark:divide-[#2B2648]">
                {ts.map((g) => (
                  <button key={g.id} type="button" onClick={() => openGoal(g)} className="w-full py-3 first:pt-1 last:pb-0 text-start space-y-2 hover:opacity-90 transition">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13.5px] font-bold text-[#17152B] dark:text-white leading-snug" dir="auto">{g.name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${g.status === 'mastered' ? TONE.green : TONE.indigo}`}>
                        {goalStatusLabel(g.status, isAr)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#F0ECE4] dark:bg-[#2B2648] rounded-full overflow-hidden">
                      <div className="h-full bg-[#0D9488] rounded-full transition-all duration-500" style={{ width: `${progressOf(g)}%` }} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B6785] dark:text-[#9D99B8]">
                      <span className="tabular-nums">
                        <strong className="text-[#17152B] dark:text-white">{g.currentPerformance}%</strong> {t('now', 'الآن')} · {t('criterion', 'المعيار')} {g.masteryCriterion}
                      </span>
                      {g.lastThreeSessions.length > 0 && (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          {g.lastThreeSessions.map((sc, idx) => (
                            <span
                              key={idx}
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${sc >= g.criterionThreshold ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-[#F4F1EA] text-[#5C5975] dark:bg-[#231F3D] dark:text-[#B9B5D6]'}`}
                            >
                              {sc}%
                            </span>
                          ))}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* Home Practice Consistency Footer */}
      {tasks.length > 0 && (
        <section className={`${CARD} p-4 space-y-2`}>
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-[#17152B] dark:text-white">{t('Home practice consistency', 'الالتزام بالتدريب المنزلي')}</span>
            <span className="font-bold text-[#4F46E5] dark:text-[#A5B4FC] tabular-nums">{doneTasks}/{tasks.length} ({taskPct}%)</span>
          </div>
          <div className="h-2 w-full bg-[#F0ECE4] dark:bg-[#2B2648] rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-[#4F46E5] to-teal-500 rounded-full" style={{ width: `${taskPct}%` }} />
          </div>
        </section>
      )}
    </div>
  );
};

/* -------------------------------------------------------------- Sessions */

export const RealSessions: React.FC<Nav> = ({ goTab }) => {
  const { isAr, t } = useT();
  const { child, sessions, notes } = useChildData();
  const { org } = useApp();
  const centre = useAuth().children_.find((c) => c.id === child.id)?.center;
  const contact = { phone: centre?.phone || org.contactPhone || '', email: centre?.email || org.contactEmail || '', address: centre?.address || org.contactAddress || '' };
  const [invoices, setInvoices] = useState<{ id: string; childId: string; number: string; description: string; amount: number; total?: number; vatPercent?: number; currency: string; status: 'issued' | 'paid'; dueDate?: string | null }[]>([]);
  const [appointments, setAppointments] = useState<{ id: string; childId: string; title: string; startsAt: string; endsAt?: string | null; location?: string; status: 'scheduled' | 'cancelled'; providerName?: string }[]>([]);
  const [section, setSection] = useState<'all' | 'upcoming' | 'history' | 'invoices'>('all');

  useEffect(() => {
    let live = true;
    api<{ invoices: typeof invoices }>('/api/me/invoices', { token: getToken() }).then((r) => { if (live) setInvoices(r.invoices); }).catch(() => { if (live) setInvoices([]); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    const refreshAppointments = () => api<{ appointments: typeof appointments }>(`/api/appointments?childId=${encodeURIComponent(child.id)}`, { token: getToken() }).then((r) => { if (live) setAppointments(r.appointments); }).catch(() => { if (live) setAppointments([]); });
    void refreshAppointments();
    const timer = window.setInterval(() => { void refreshAppointments(); }, 15_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [child.id]);

  const upcomingAppointments = useMemo(
    () => appointments.filter((a) => a.status === 'scheduled' && new Date(a.startsAt).getTime() >= Date.now()).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [appointments],
  );
  const childInvoices = useMemo(() => invoices.filter((i) => i.childId === child.id), [invoices, child.id]);

  const groups = useMemo(() => {
    const g = new Map<string, SavedSession[]>();
    sessions.forEach((s) => {
      const k = new Date(s.savedAt).toLocaleDateString(isAr ? 'ar' : 'en-GB', { month: 'long', year: 'numeric' });
      (g.get(k) ?? g.set(k, []).get(k)!).push(s);
    });
    return [...g.entries()];
  }, [sessions, isAr]);

  const tabs: { id: typeof section; label: string; count?: number }[] = [
    { id: 'all', label: t('All', 'الكل') },
    { id: 'upcoming', label: t('Upcoming', 'القادمة'), count: upcomingAppointments.length },
    { id: 'history', label: t('History', 'السجل'), count: sessions.length + notes.length },
    ...(childInvoices.length > 0 ? [{ id: 'invoices' as const, label: t('Invoices', 'الفواتير'), count: childInvoices.length }] : []),
  ];

  const showUpcoming = section === 'all' || section === 'upcoming';
  const showInvoices = (section === 'all' || section === 'invoices') && childInvoices.length > 0;
  const showHistory = section === 'all' || section === 'history';

  return (
    <div className="space-y-5 pb-28 animate-in fade-in" data-testid="real-sessions">
      <div>
        <h2 className="font-heading text-[24px] sm:text-[26px] leading-tight font-extrabold text-[#17152B] dark:text-white tracking-tight">
          {t('Sessions & Schedule', 'الجلسات والمواعيد')}
        </h2>
        <p className="text-xs sm:text-sm text-[#6B6785] dark:text-[#9D99B8] mt-1 leading-relaxed">
          {t(`Upcoming appointments and completed therapy logs for ${child.name}.`, `المواعيد القادمة وسجل الجلسات المكتملة لـ ${child.name}.`)}
        </p>
      </div>

      {/* Segmented Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5" role="tablist">
        {tabs.map((tab) => {
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSection(tab.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 shrink-0 transition ${active ? 'bg-[#4F46E5] text-white shadow-xs' : 'bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] text-[#5C5975] dark:text-[#A9A5C7]'}`}
            >
              {tab.label}
              {!!tab.count && (
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${active ? 'bg-white/25 text-white' : 'bg-[#F4F1EA] dark:bg-[#272252] text-[#5C5975] dark:text-[#A5B4FC]'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Upcoming Appointments */}
      {showUpcoming && (
        <section className="space-y-2.5" aria-label={t('Upcoming appointments', 'المواعيد القادمة')} data-testid="parent-appointments">
          <h3 className="text-[11px] font-bold tracking-wider text-[#6B6785] dark:text-[#9D99B8] uppercase px-0.5">
            {t('Upcoming appointments', 'المواعيد القادمة')}
          </h3>
          {upcomingAppointments.length > 0 ? (
            <div className="space-y-2.5">
              {upcomingAppointments.map((a) => {
                const d = new Date(a.startsAt);
                const dayNum = d.toLocaleDateString(isAr ? 'ar' : 'en-GB', { day: 'numeric' });
                const monthShort = d.toLocaleDateString(isAr ? 'ar' : 'en-GB', { month: 'short' });
                const timeStr = d.toLocaleTimeString(isAr ? 'ar' : undefined, { hour: 'numeric', minute: '2-digit' });
                const weekday = d.toLocaleDateString(isAr ? 'ar' : 'en-GB', { weekday: 'short' });
                return (
                  <div key={a.id} className={`${CARD} p-3.5 sm:p-4 flex items-center gap-3.5`}>
                    <div className="w-13 h-14 rounded-2xl bg-[#EEF2FF] dark:bg-[#272252] border border-[#D8E0FF] dark:border-[#3A3370] flex flex-col items-center justify-center shrink-0">
                      <span className="text-[10px] font-bold uppercase text-[#4F46E5] dark:text-[#A5B4FC] leading-none">{monthShort}</span>
                      <span className="font-heading font-extrabold text-xl text-[#17152B] dark:text-white leading-tight tabular-nums">{dayNum}</span>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-heading font-bold text-[14.5px] text-[#17152B] dark:text-white truncate" dir="auto">{a.title}</p>
                      <p className="text-xs text-[#5C5975] dark:text-[#B9B5D6] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#4F46E5] dark:text-[#A5B4FC]">
                          <Clock className="w-3 h-3" /> {weekday} · {timeStr}
                        </span>
                        {a.providerName && <span>· {a.providerName}</span>}
                      </p>
                      {a.location && (
                        <p className="text-[11px] text-[#6B6785] dark:text-[#9D99B8] inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 shrink-0" /> <span dir="auto">{a.location}</span>
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={`${CARD} p-4 flex items-center gap-3 text-xs text-[#6B6785] dark:text-[#9D99B8]`}>
              <span className="w-9 h-9 rounded-xl bg-[#F4F1EA] dark:bg-[#231F3D] flex items-center justify-center shrink-0">
                <CalendarDays className="w-4 h-4 text-[#7C7896]" />
              </span>
              {t('No upcoming appointments are scheduled yet.', 'لا توجد مواعيد قادمة مجدولة حالياً.')}
            </div>
          )}

          {(contact.phone || contact.email || contact.address) && (
            <div className={`${CARD} p-4 space-y-2.5 bg-[#FAF8F5] dark:bg-[#1F1C36]`} data-testid="clinic-contact">
              <p className="text-xs font-semibold text-[#5C5975] dark:text-[#B9B5D6]">
                {t('Need to reschedule or ask about billing? Contact the clinic:', 'لتغيير موعد أو الاستفسار عن فاتورة، تواصل مع المركز:')}
              </p>
              <div className="flex flex-wrap gap-2">
                {contact.phone && (
                  <a dir="ltr" href={`tel:${contact.phone.replace(/[^+\d]/g, '')}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#272252] border border-[#EAE5DC] dark:border-[#3A3370] text-xs font-bold text-[#4F46E5] dark:text-[#A5B4FC]">
                    <Phone className="w-3.5 h-3.5" /> {contact.phone}
                  </a>
                )}
                {contact.email && (
                  <a dir="ltr" href={`mailto:${contact.email}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#272252] border border-[#EAE5DC] dark:border-[#3A3370] text-xs font-bold text-[#4F46E5] dark:text-[#A5B4FC]">
                    <Mail className="w-3.5 h-3.5" /> {contact.email}
                  </a>
                )}
              </div>
              {contact.address && (
                <p className="text-[11px] text-[#6B6785] dark:text-[#9D99B8] flex items-center gap-1" dir="auto">
                  <MapPin className="w-3 h-3 shrink-0" /> {contact.address}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Invoices */}
      {showInvoices && (
        <section className="space-y-2.5" aria-label={t('Invoices', 'الفواتير')} data-testid="parent-invoices">
          <h3 className="text-[11px] font-bold tracking-wider text-[#6B6785] dark:text-[#9D99B8] uppercase px-0.5">
            {t('Invoices & Billing', 'الفواتير والمدفوعات')}
          </h3>
          <div className="space-y-2.5">
            {childInvoices.map((i) => (
              <div key={i.id} className={`${CARD} p-4 flex items-center justify-between gap-3`}>
                <div className="flex items-start gap-3 min-w-0">
                  <span className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${i.status === 'paid' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300'}`}>
                    <Receipt className="w-4.5 h-4.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-heading font-bold text-sm text-[#17152B] dark:text-white truncate">{i.description}</p>
                    <p className="text-[11px] text-[#6B6785] dark:text-[#9D99B8] tabular-nums">{i.number}{i.dueDate ? ` · ${t('Due', 'الاستحقاق')} ${i.dueDate}` : ''}</p>
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <p className="font-heading font-extrabold text-sm text-[#17152B] dark:text-white tabular-nums">
                    {new Intl.NumberFormat(isAr ? 'ar' : 'en', { style: 'currency', currency: i.currency }).format(i.total ?? i.amount)}
                  </p>
                  {(i.vatPercent ?? 0) > 0 && <p className="text-[10px] text-[#6B6785]">{t(`incl. VAT ${i.vatPercent}%`, `شامل الضريبة ${i.vatPercent}%`)}</p>}
                  <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${i.status === 'paid' ? TONE.green : TONE.amber}`}>
                    {i.status === 'paid' ? t('Paid', 'مدفوعة') : t('Issued', 'صادرة')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Classroom Notes & Completed Therapy Sessions */}
      {showHistory && (
        <>
          {notes.length > 0 && (
            <section className="space-y-2.5" aria-label={t('Classroom notes', 'ملاحظات الفصل')} data-testid="classroom-notes">
              <h3 className="text-[11px] font-bold tracking-wider text-[#6B6785] dark:text-[#9D99B8] uppercase px-0.5">
                {t('From the classroom', 'من الفصل')}
              </h3>
              <div className="space-y-2.5">
                {notes.slice(0, 20).map((n) => (
                  <div key={n.id} className={`${CARD} p-4 space-y-1.5`}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-heading font-bold text-sm text-[#17152B] dark:text-white leading-snug" dir="auto">{n.activity}</p>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0">{n.result}</span>
                    </div>
                    {n.observation && <p className="text-xs text-[#5C5975] dark:text-[#B9B5D6] leading-relaxed" dir="auto">{n.observation}</p>}
                    <p className="text-[11px] text-[#7C7896] dark:text-[#9D99B8]">{n.teacherName} · {n.goal} · {ago(n.at!, isAr)}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {groups.length === 0 && notes.length === 0 && (
            <Empty icon={<CalendarDays className="w-5 h-5" />} title={t('No sessions yet', 'لا توجد جلسات بعد')} text={t('When a therapist saves a session, it shows up here with the result.', 'عندما يحفظ المعالج جلسة تظهر هنا مع النتيجة.')} />
          )}

          {groups.map(([month, list]) => (
            <section key={month} className="space-y-2.5" aria-label={month}>
              <div className="flex items-center justify-between px-0.5">
                <h3 className="text-[11px] font-bold tracking-wider text-[#6B6785] dark:text-[#9D99B8] uppercase">{month}</h3>
                <span className="text-[11px] font-semibold text-[#7C7896] tabular-nums">{list.length} {t(list.length === 1 ? 'session' : 'sessions', 'جلسات')}</span>
              </div>
              <div className="space-y-2.5">
                {list.map((s) => {
                  const dm = discMetaOf(s.role);
                  return (
                    <div key={s.id} className={`${CARD} p-4 space-y-2`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${dm.pill}`}>
                            {isAr ? DISCIPLINE_LABEL[s.role]?.ar : DISCIPLINE_LABEL[s.role]?.en ?? s.role}
                          </span>
                          <p className="font-heading font-bold text-[14px] text-[#17152B] dark:text-white leading-snug" dir="auto">{s.targetName}</p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-[#EEF2FF] dark:bg-[#272252] text-[11.5px] font-extrabold text-[#4F46E5] dark:text-[#A5B4FC] shrink-0 tabular-nums">
                          {result(s, isAr)}
                        </span>
                      </div>
                      <p className="text-[11.5px] text-[#6B6785] dark:text-[#9D99B8]">
                        {new Date(s.savedAt).toLocaleDateString(isAr ? 'ar' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · {s.therapistName}
                      </p>
                      {s.familyNote && (
                        <div className="mt-1 rounded-2xl bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EAE5DC] dark:border-[#342F58] px-3.5 py-2.5 space-y-0.5" data-testid="session-family-note">
                          <p className="text-[10.5px] font-bold text-[#4F46E5] dark:text-[#A5B4FC]">{t(`Note from ${s.therapistName}`, `ملاحظة من ${s.therapistName}`)}</p>
                          <p className="text-xs text-[#17152B] dark:text-gray-200 whitespace-pre-line leading-relaxed" dir="auto">{s.familyNote}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      )}

      <button type="button" onClick={() => goTab('Messages')} className="w-full py-3.5 px-4 rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition">
        <MessageSquare className="w-4 h-4" />
        {t('Ask the team about a session', 'اسأل الفريق عن جلسة')}
      </button>
    </div>
  );
};
