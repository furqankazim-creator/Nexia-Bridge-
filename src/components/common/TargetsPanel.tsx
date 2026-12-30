import React, { useMemo, useState } from 'react';
import { Plus, Share2, Sparkles } from 'lucide-react';
import type { SavedSession, Target } from '../../types';
import { primaryPercent } from '../../utils/primaryPercent';

interface Props {
  isAr: boolean;
  /** This child's targets for one discipline. */
  targets: Target[];
  /** This child's saved sessions for the same discipline. */
  sessions: SavedSession[];
  title: { en: string; ar: string };
  subtitle: { en: string; ar: string };
  addLabel: { en: string; ar: string };
  /** What one item is called in this discipline, e.g. "target" or "goal". */
  noun: { en: string; ar: string };
  onAdd: () => void;
  onEdit: (t: Target) => void;
  onReport: () => void;
  /** When set, each goal shows a "Launch in session" button. */
  onLaunch?: (t: Target) => void;
  /** How goals are grouped into filter chips. Defaults to the speech-style domain groups. */
  groupOf?: (domain: string) => string;
}

/** Group a free-text domain into the filter chips shown above the list. */
export const domainGroup = (domain: string): string => {
  const d = domain.toLowerCase();
  if (d.includes('artic') || d.includes('phon')) return 'Articulation';
  if (d.includes('aac')) return 'AAC Core';
  if (d.includes('receptive')) return 'Receptive';
  if (d.includes('expressive')) return 'Expressive';
  if (d.includes('pragmatic') || d.includes('social')) return 'Pragmatics';
  return 'Other';
};

/** Goals and target lessons: definition, materials, teaching steps, data and a recommendation. */
export const TargetsPanel: React.FC<Props> = ({ isAr, targets, sessions, title, subtitle, addLabel, noun, onAdd, onEdit, onReport, onLaunch, groupOf = domainGroup }) => {
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const [group, setGroup] = useState('All');
  const groups = useMemo(() => ['All', ...Array.from(new Set(targets.map((x) => groupOf(x.domain))))], [targets]);
  const active = groups.includes(group) ? group : 'All';
  const shown = active === 'All' ? targets : targets.filter((x) => groupOf(x.domain) === active);
  const masteredCount = targets.filter((x) => x.status === 'mastered').length;
  const pendingCount = targets.filter((x) => x.approvalStatus === 'awaiting_approval' || x.approvalStatus === 'needs_review').length;
  const activeCount = targets.length - masteredCount;

  return (
    <div className="space-y-4 pb-28 animate-in fade-in">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-heading text-[24px] sm:text-[26px] leading-tight font-extrabold text-[#17152B] dark:text-white tracking-tight">{t(title.en, title.ar)}</h2>
          <p className="text-xs sm:text-sm text-[#6B6785] dark:text-[#9D99B8] mt-1 leading-relaxed">{t(subtitle.en, subtitle.ar)}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={onAdd} className="px-3.5 py-2 rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-xs active:scale-95 transition flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            <span>{t(addLabel.en, addLabel.ar)}</span>
          </button>
          <button onClick={onReport} className="px-3 py-2 rounded-2xl bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] text-xs font-bold text-[#4F46E5] dark:text-[#A5B4FC] hover:border-[#4F46E5]/50 active:scale-95 transition flex items-center gap-1.5">
            <Share2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('Report', 'تقرير')}</span>
          </button>
        </div>
      </div>

      {targets.length > 0 && (
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            { n: activeCount, l: t('In teaching', 'قيد التدريب'), tone: 'text-[#4F46E5] dark:text-[#A5B4FC]' },
            { n: masteredCount, l: t('Mastered', 'متقنة'), tone: 'text-emerald-600 dark:text-emerald-300' },
            { n: pendingCount, l: t('Pending review', 'بانتظار المراجعة'), tone: 'text-amber-600 dark:text-amber-300' },
          ].map((s) => (
            <div key={s.l} className="rounded-2xl bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] p-3 shadow-card">
              <span className={`font-heading font-extrabold text-xl tabular-nums block ${s.tone}`}>{s.n}</span>
              <span className="text-[10.5px] font-semibold text-[#6B6785] dark:text-[#9D99B8] mt-0.5 block truncate">{s.l}</span>
            </div>
          ))}
        </div>
      )}

      {groups.length > 2 && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5" role="tablist" aria-label={t('Filter by domain', 'تصفية حسب المجال')}>
          {groups.map((g) => (
            <button key={g} type="button" role="tab" aria-selected={active === g} onClick={() => setGroup(g)}
              className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap border transition ${active === g ? 'bg-[#4F46E5] border-[#4F46E5] text-white font-semibold shadow-xs' : 'bg-white dark:bg-[#1B1833] border-[#EAE5DC] dark:border-[#2E294D] text-[#5C5975] dark:text-[#A9A5C7]'}`}>
              {g === 'All' ? t('All Targets', 'كل الأهداف') : g}
            </button>
          ))}
        </div>
      )}

      {targets.length === 0 && (
        <section className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-7 text-center shadow-card space-y-3">
          <p className="text-sm font-medium text-[#5C5975] dark:text-[#B9B5D6]">{t(`No ${noun.en}s for this child yet.`, 'لا توجد أهداف لهذا الطفل بعد.')}</p>
          <button onClick={onAdd} className="px-5 py-2.5 rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-bold shadow-xs active:scale-95 transition">{t(`Add the first ${noun.en}`, 'أضف أول هدف')}</button>
        </section>
      )}

      {shown.map((target) => {
        const own = sessions.filter((s) => s.targetId === target.id && !s.notes.startsWith('[SOAP NOTE]'));
        const contributing = [
          ...own.map((s) => ({
            id: s.id,
            date: new Date(s.savedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
            therapistName: s.therapistName,
            scorePercent: primaryPercent(s.summary) ?? 0,
            notes: s.notes,
          })),
          ...(target.contributingSessions || []).map((c) => ({ id: c.id, date: c.date, therapistName: c.therapistName, scorePercent: c.scorePercent, notes: c.notes })),
        ];
        return (
          <article key={target.id} className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-3.5" data-testid="target-card">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10.5px] font-bold text-[#4F46E5] dark:text-[#A5B4FC] bg-[#EEF2FF] dark:bg-[#272252] px-2.5 py-0.5 rounded-full">{target.domain}</span>
                <h3 className="font-heading font-bold text-[15px] sm:text-base text-[#17152B] dark:text-white mt-1.5 leading-snug" dir="auto">{target.name}</h3>
              </div>
              <span className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full capitalize shrink-0 ${target.status === 'mastered' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-[#EEF2FF] text-[#4338CA] border border-[#D8E0FF] dark:bg-indigo-950/60 dark:text-indigo-300'}`}>{target.status}</span>
            </div>
            {target.approvalStatus === 'awaiting_approval' && <p data-testid="approval-badge" className="text-xs font-medium rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200/60 dark:border-amber-800/40 px-3 py-2">{t('Awaiting supervisor approval', 'بانتظار موافقة المشرف')}</p>}
            {target.approvalStatus === 'needs_review' && <p data-testid="approval-badge" className="text-xs font-medium rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border border-rose-200/60 dark:border-rose-800/40 px-3 py-2" dir="auto">{t('Supervisor asked for changes', 'طلب المشرف تعديلات')}{target.reviewNote ? `: ${target.reviewNote}` : ''}</p>}
            {target.approvalStatus === 'rejected' && <p data-testid="approval-badge" className="text-xs font-medium rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border border-rose-200/60 dark:border-rose-800/40 px-3 py-2" dir="auto">{t('Supervisor rejected this goal', 'رفض المشرف هذا الهدف')}{target.reviewNote ? `: ${target.reviewNote}` : ''}</p>}
            {target.approvalStatus === 'approved' && <p data-testid="approval-badge" className="text-xs font-medium rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200/60 dark:border-emerald-800/40 px-3 py-2">{t('Approved by supervisor', 'اعتمده المشرف')}</p>}

            {/* Visual Progress Meter */}
            <div className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EFECE5] dark:border-[#302B50] space-y-2">
              <div className="flex items-center justify-between text-[11px] tabular-nums">
                <span className="text-[#6B6785] dark:text-[#9D99B8] font-medium">{t('Current mastery', 'الإتقان الحالي')}</span>
                <span className="font-extrabold text-[#4F46E5] dark:text-[#A5B4FC] text-xs">{target.currentPerformance}% / {target.criterionThreshold}%</span>
              </div>
              <div className="relative h-2 w-full bg-[#E8E2D9] dark:bg-[#332E56] rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-[#4F46E5] to-teal-500 rounded-full transition-all duration-500" style={{ width: `${Math.min(100, target.currentPerformance)}%` }} />
                {target.criterionThreshold > 0 && target.criterionThreshold < 100 && (
                  <span className="absolute top-0 bottom-0 w-0.5 bg-[#17152B]/40 dark:bg-white/60" style={{ insetInlineStart: `${target.criterionThreshold}%` }} aria-hidden="true" />
                )}
              </div>
            </div>

            {target.operationalDefinition.trim() && target.operationalDefinition.trim() !== target.name.trim() && (
            <div>
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#6B6785] dark:text-[#9D99B8] mb-1">{t('Operational definition', 'التعريف الإجرائي')}</h4>
              <p className="text-xs text-[#17152B] dark:text-gray-200 leading-relaxed" dir="auto">{target.operationalDefinition}</p>
            </div>
            )}

            {target.procedureNotes?.trim() && (
              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#6B6785] dark:text-[#9D99B8] mb-1">{t('Procedure & materials', 'الإجراء والأدوات')}</h4>
                <p className="text-xs text-[#17152B] dark:text-gray-200 leading-relaxed whitespace-pre-line" dir="auto">{target.procedureNotes}</p>
              </div>
            )}

            {target.materials.length > 0 && (
              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#6B6785] dark:text-[#9D99B8] mb-1">{t('Materials', 'الأدوات والمواد')}</h4>
                <ul className="text-xs text-[#5C5975] dark:text-gray-300 list-disc list-inside space-y-0.5">
                  {target.materials.map((m, i) => <li key={i} dir="auto">{m}</li>)}
                </ul>
              </div>
            )}

            {target.procedureSteps.length > 0 && (
              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#6B6785] dark:text-[#9D99B8] mb-1">{t('Lesson steps', 'خطوات الدرس')}</h4>
                <ol className="text-xs text-[#5C5975] dark:text-gray-300 space-y-1">
                  {target.procedureSteps.map((st, i) => (
                    <li key={i} className="flex gap-2" dir="auto"><span className="font-bold text-[#4F46E5] dark:text-[#A5B4FC] shrink-0">{i + 1}.</span><span>{st.replace(/^\d+\.\s*/, '')}</span></li>
                  ))}
                </ol>
              </div>
            )}

            <div className="p-3.5 rounded-2xl bg-[#EEF2FF]/65 dark:bg-[#231F45] border border-[#D8E0FF] dark:border-[#342F63] space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#4F46E5] dark:text-[#A5B4FC]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t('Clinical decision support', 'دعم القرار الإكلينيكي')}</span>
              </div>
              <p className="text-xs font-medium text-[#17152B] dark:text-white">
                {t('Performance:', 'الأداء الحالي:')} <span className="font-bold text-[#4F46E5] dark:text-[#A5B4FC] tabular-nums">{target.currentPerformance}%</span> {t('independent. Mastery criterion:', 'مستقل. معيار الإتقان:')} {target.masteryCriterion}.
              </p>
              <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">{t('Suggested action:', 'الإجراء المقترح:')} {target.suggestedAction}</p>
              <p className="text-xs text-[#6B6785] dark:text-[#A9A5C7]">{t('Suggested next step:', 'الخطوة التالية:')} {target.suggestedNextStep}</p>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFECE5] dark:border-[#2B2648]">
              <button type="button" onClick={() => onEdit(target)} className="px-3.5 py-2 rounded-xl bg-[#F4F1EA] dark:bg-[#231F3D] text-xs font-bold text-[#17152B] dark:text-white hover:bg-[#EAE5DC] transition">
                {t(`Edit ${noun.en}`, 'تعديل الهدف')}
              </button>
              {onLaunch && (
                <button type="button" onClick={() => onLaunch(target)} className="px-4 py-2 rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-bold shadow-xs active:scale-95 transition">
                  {t('Launch In Session', 'ابدأ في الجلسة')}
                </button>
              )}
            </div>

            {contributing.length > 0 && (
              <div className="pt-2 border-t border-[#E8E2D9] dark:border-gray-800">
                <h4 className="text-xs font-bold text-[#1F1B3A] dark:text-white mb-2 flex items-center justify-between">
                  <span>{t(`Recorded sessions for this ${noun.en}`, 'الجلسات المسجلة لهذا الهدف')}</span>
                  <span className="text-[10px] text-[#6B6785] font-normal">{contributing.length}</span>
                </h4>
                <div className="space-y-2">
                  {contributing.slice(0, 4).map((cs, idx) => (
                    <div key={cs.id || idx} className="p-3 rounded-xl bg-[#FAF6F0] dark:bg-[#252044] border border-[#E8E2D9] dark:border-[#38325E] text-xs flex items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#1F1B3A] dark:text-white">{cs.date}</span>
                          <span className="text-[10px] text-[#6B6785] dark:text-gray-400 truncate">· {cs.therapistName}</span>
                        </div>
                        <p className="text-[11px] text-[#6B6785] dark:text-gray-300 line-clamp-1" dir="auto">{cs.notes}</p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full font-bold text-xs bg-emerald-100 text-emerald-800 shrink-0">{cs.scorePercent}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
};
