import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardList, Sparkles, Target as TargetIcon, X } from 'lucide-react';
import type { Target } from '../../types';

export const SPEECH_DOMAINS = [
  'Articulation & Phonology',
  'Expressive Language',
  'Receptive Language',
  'AAC Core',
  'Pragmatics & Social Communication',
  'Fluency',
  'Voice',
];

/** Pull the mastery percentage out of text like "80% across 3 consecutive sessions". */
export const parseCriterion = (text: string): { threshold: number | null; sessions: number | null } => {
  const pct = text.match(/(\d{1,3})\s*%/);
  const sess = text.match(/across\s+(\d{1,2})/i);
  const threshold = pct ? Number(pct[1]) : null;
  return {
    threshold: threshold !== null && threshold >= 1 && threshold <= 100 ? threshold : null,
    sessions: sess ? Number(sess[1]) : null,
  };
};

const INPUT =
  'w-full text-sm px-3.5 py-2.5 rounded-2xl border border-[#EAE5DC] dark:border-[#302B50] bg-[#FAF8F5] dark:bg-[#231F3D] text-[#17152B] dark:text-white placeholder:text-[#8E8AAB] outline-none focus:border-[#4F46E5] focus:bg-white dark:focus:bg-[#231F3D] focus:ring-2 focus:ring-[#4F46E5]/15 transition';
const LABEL = 'text-xs font-bold text-[#17152B] dark:text-white block mb-1.5';
const SECTION = 'rounded-2xl border border-[#EFECE5] dark:border-[#2E294D] bg-white dark:bg-[#1B1833] p-4 space-y-3';

export interface GoalValues {
  name: string;
  domain: string;
  operationalDefinition: string;
  masteryCriterion: string;
  criterionThreshold: number;
  baseline: number;
  status: Target['status'];
  procedureNotes: string;
  procedureSteps: string[];
  materials: string[];
}

export const OT_DOMAINS = ['Fine motor', 'Gross motor', 'Self-care & daily living', 'Sensory processing', 'Visual-motor & handwriting', 'Feeding', 'Play & social participation'];
export const REMEDIAL_DOMAINS = ['Reading', 'Writing', 'Math', 'Study skills', 'Executive function', 'Attention & classroom behavior'];

interface Props {
  isAr: boolean;
  /** Goal being edited, or null to add a new one. */
  target: Target | null;
  childName: string;
  /** Domains offered in the dropdown (the first is the default). */
  domains: string[];
  /** Dialog title, e.g. "Speech Clinical Target". */
  noun: { en: string; ar: string };
  /** Domain preselected for a new goal (e.g. "AAC Core"). */
  initialDomain?: string;
  onClose: () => void;
  onSave: (v: GoalValues) => void;
  onDelete?: () => void;
}

const lines = (x: string) => x.split('\n').map((l) => l.trim()).filter(Boolean);
const criterionText = (pct: number, sessions: number) => `${pct}% across ${sessions} consecutive sessions`;

/** Goal form: title, domain, definition, mastery criterion, procedure & materials, steps, phase. */
export const GoalModal: React.FC<Props> = ({ isAr, target, childName, domains: domainOptions, noun, initialDomain, onClose, onSave, onDelete }) => {
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const startCrit = target?.masteryCriterion ?? criterionText(80, 3);
  const startParsed = parseCriterion(startCrit);

  const [name, setName] = useState(target?.name ?? '');
  const [domain, setDomain] = useState(target?.domain ?? initialDomain ?? domainOptions[0]);
  const [definition, setDefinition] = useState(target && target.operationalDefinition !== target.name ? target.operationalDefinition : '');
  const [criterion, setCriterion] = useState(startCrit);
  const [pct, setPct] = useState(String(target?.criterionThreshold ?? startParsed.threshold ?? 80));
  const [sessions, setSessions] = useState(String(startParsed.sessions ?? 3));
  const [baseline, setBaseline] = useState(String(target?.baseline ?? 0));
  const [status, setStatus] = useState<Target['status']>(target?.status ?? 'baseline');
  const [notes, setNotes] = useState(target?.procedureNotes ?? '');
  const [steps, setSteps] = useState((target?.procedureSteps ?? []).map((x) => x.replace(/^\d+\.\s*/, '')).join('\n'));
  const [materials, setMaterials] = useState((target?.materials ?? []).join('\n'));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tried, setTried] = useState(false);

  // Mastery % and Sessions write the criterion text; typing the text updates them back.
  const onCriterion = (v: string) => {
    setCriterion(v);
    const p = parseCriterion(v);
    if (p.threshold !== null) setPct(String(p.threshold));
    if (p.sessions !== null) setSessions(String(p.sessions));
  };
  const onPct = (v: string) => {
    setPct(v);
    const n = Number(v);
    const s = Number(sessions);
    if (Number.isInteger(n) && n >= 1 && n <= 100) setCriterion(criterionText(n, Number.isInteger(s) && s >= 1 ? s : 3));
  };
  const onSessions = (v: string) => {
    setSessions(v);
    const s = Number(v);
    const n = Number(pct);
    if (Number.isInteger(s) && s >= 1 && s <= 10 && Number.isInteger(n) && n >= 1 && n <= 100) setCriterion(criterionText(n, s));
  };

  const pctN = Number(pct);
  const sessN = Number(sessions);
  const baseN = Number(baseline);
  const errors: string[] = [];
  if (!name.trim()) errors.push(t('Name is required.', 'الاسم مطلوب.'));
  if (!definition.trim()) errors.push(t('Operational definition is required.', 'التعريف الإجرائي مطلوب.'));
  if (parseCriterion(criterion).threshold === null) errors.push(t('Mastery criterion needs a percentage from 1 to 100, e.g. "80% across 3 consecutive sessions".', 'معيار الإتقان يحتاج نسبة من 1 إلى 100، مثل «80% عبر 3 جلسات متتالية».'));
  if (!Number.isInteger(pctN) || pctN < 1 || pctN > 100) errors.push(t('Mastery % must be 1–100.', 'نسبة الإتقان يجب أن تكون بين 1 و100.'));
  if (!Number.isInteger(sessN) || sessN < 1 || sessN > 10) errors.push(t('Sessions must be 1–10.', 'عدد الجلسات يجب أن يكون بين 1 و10.'));
  if (!Number.isFinite(baseN) || baseN < 0 || baseN > 100) errors.push(t('Baseline must be 0–100.', 'الخط القاعدي يجب أن يكون بين 0 و100.'));

  // A seeded goal may use a domain that is not in the standard list: keep it selectable.
  const domains = domainOptions.includes(domain) ? domainOptions : [domain, ...domainOptions];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (errors.length) return;
    onSave({
      name: name.trim(),
      domain,
      operationalDefinition: definition.trim(),
      masteryCriterion: criterion.trim(),
      criterionThreshold: pctN,
      baseline: baseN,
      status,
      procedureNotes: notes.trim(),
      procedureSteps: lines(steps),
      materials: lines(materials),
    });
  };

  const modal = (
    <div
      className="fixed inset-0 z-[80] bg-[#14122B]/60 backdrop-blur-sm flex items-end md:items-center justify-center md:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${t('Add New', 'إضافة')} ${t(noun.en, noun.ar)}`}
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        noValidate
        className="bg-[#FAF8F5] dark:bg-[#14122B] w-full md:max-w-xl max-h-[92%] flex flex-col overflow-hidden rounded-t-[28px] md:rounded-[28px] border border-[#EAE5DC] dark:border-[#2E294D] shadow-float animate-in slide-in-from-bottom-4"
      >
        {/* Mobile drag handle */}
        <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-[#D8D2C8] dark:bg-[#38325E] md:hidden" />

        {/* Sticky Header */}
        <header className="shrink-0 flex items-center justify-between gap-3 px-5 py-3.5 bg-white dark:bg-[#1B1833] border-b border-[#EAE5DC] dark:border-[#2E294D]">
          <div className="min-w-0">
            <h4 className="font-heading font-extrabold text-[17px] sm:text-lg text-[#17152B] dark:text-white leading-tight truncate">
              {target ? t(`Edit ${noun.en}`, `تعديل ${noun.ar}`) : t(`Add New ${noun.en}`, `إضافة ${noun.ar} جديد`)}
            </h4>
            <p className="text-xs font-semibold text-[#4F46E5] dark:text-[#A5B4FC] mt-0.5 truncate">{childName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center shrink-0 active:scale-95 transition"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </header>

        {/* Scrollable Body (no chunky scrollbar) */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar p-4 sm:p-5 space-y-4">
          {/* Section 1: Core Target Details */}
          <div className={SECTION}>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#4F46E5] dark:text-[#A5B4FC]">
              <TargetIcon className="w-3.5 h-3.5" />
              <span>{t('Goal Details', 'تفاصيل الهدف')}</span>
            </div>

            <label className="block">
              <span className={LABEL}>{t('Target Title:', 'عنوان الهدف:')}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} dir="auto" placeholder={t('e.g. Naming Action Verbs (Running, Jumping)', 'مثال: تسمية أفعال الحركة (يركض، يقفز)')} className={INPUT} />
            </label>

            <label className="block">
              <span className={LABEL}>{t('Clinical Domain:', 'المجال الإكلينيكي:')}</span>
              <select value={domain} onChange={(e) => setDomain(e.target.value)} className={INPUT}>
                {domains.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>

            <label className="block">
              <span className={LABEL}>{t('Operational definition', 'التعريف الإجرائي')}</span>
              <textarea rows={3} value={definition} onChange={(e) => setDefinition(e.target.value)} dir="auto" placeholder={t('What the child does, and how you will know it was done (observable and measurable)', 'ماذا يفعل الطفل وكيف تعرف أنه فعله (قابل للملاحظة والقياس)')} className={INPUT} />
            </label>
          </div>

          {/* Section 2: Mastery & Phase */}
          <div className={SECTION}>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#4F46E5] dark:text-[#A5B4FC]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('Mastery & Phase', 'معيار الإتقان والمرحلة')}</span>
            </div>

            <label className="block">
              <span className={LABEL}>{t('Mastery Criterion:', 'معيار الإتقان:')}</span>
              <input value={criterion} onChange={(e) => onCriterion(e.target.value)} dir="auto" placeholder="80% across 3 consecutive sessions" className={INPUT} />
            </label>

            <div className="grid grid-cols-3 gap-2">
              <label className="block"><span className={LABEL}>{t('Mastery %', 'نسبة الإتقان')}</span>
                <input inputMode="numeric" value={pct} onChange={(e) => onPct(e.target.value)} className={`${INPUT} tabular-nums text-center font-bold`} /></label>
              <label className="block"><span className={LABEL}>{t('Sessions', 'الجلسات')}</span>
                <input inputMode="numeric" value={sessions} onChange={(e) => onSessions(e.target.value)} className={`${INPUT} tabular-nums text-center font-bold`} /></label>
              <label className="block"><span className={LABEL}>{t('Baseline %', 'الخط القاعدي')}</span>
                <input inputMode="numeric" value={baseline} onChange={(e) => setBaseline(e.target.value)} className={`${INPUT} tabular-nums text-center font-bold`} /></label>
            </div>

            <label className="block">
              <span className={LABEL}>{t('Phase', 'المرحلة')}</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as Target['status'])} className={INPUT}>
                {(['baseline', 'teaching', 'generalizing', 'maintenance', 'mastered'] as const).map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
          </div>

          {/* Section 3: Procedure & Materials */}
          <div className={SECTION}>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0D9488] dark:text-teal-300">
              <ClipboardList className="w-3.5 h-3.5" />
              <span>{t('Procedure & Materials', 'الإجراء والأدوات')}</span>
            </div>

            <label className="block">
              <span className={LABEL}>{t('Clinical Procedure & Materials:', 'الإجراء الإكلينيكي والأدوات:')}</span>
              <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} dir="auto" placeholder={t("Present 2 stimulus cards, ask 'What is the boy doing?'...", "اعرض بطاقتين واسأل «ماذا يفعل الولد؟»...")} className={INPUT} />
            </label>

            <label className="block">
              <span className={LABEL}>{t('Teaching steps (one per line)', 'خطوات التعليم (خطوة في كل سطر)')}</span>
              <textarea rows={3} value={steps} onChange={(e) => setSteps(e.target.value)} dir="auto" className={INPUT} />
            </label>

            <label className="block">
              <span className={LABEL}>{t('Materials (one per line)', 'الأدوات (أداة في كل سطر)')}</span>
              <textarea rows={2} value={materials} onChange={(e) => setMaterials(e.target.value)} dir="auto" className={INPUT} />
            </label>
          </div>

          {target && (
            <p className="text-[11.5px] rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/50 text-amber-800 dark:text-amber-200 px-3.5 py-2.5">
              {t('Changing the mastery criterion sends the goal back to the supervisor for approval.', 'تغيير معيار الإتقان يعيد الهدف إلى المشرف للموافقة.')}
            </p>
          )}
          {tried && errors.length > 0 && (
            <ul role="alert" className="text-xs rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 text-rose-700 dark:text-rose-200 list-disc ps-7 pe-3.5 py-2.5 space-y-0.5">
              {errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}

          {target && onDelete && (
            confirmDelete ? (
              <button type="button" onClick={onDelete} className="w-full py-2.5 rounded-2xl bg-rose-600 text-white text-xs font-bold">{t('Tap again to delete this target', 'اضغط مرة أخرى لحذف الهدف')}</button>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="w-full py-2 text-xs font-semibold text-rose-600 hover:underline">{t('Delete target', 'حذف الهدف')}</button>
            )
          )}
        </div>

        {/* Sticky Footer */}
        <footer className="shrink-0 grid grid-cols-2 gap-2.5 px-5 py-3.5 pb-[calc(env(safe-area-inset-bottom)+0.875rem)] bg-white/95 dark:bg-[#1B1833]/95 backdrop-blur border-t border-[#EAE5DC] dark:border-[#2E294D]">
          <button type="button" onClick={onClose} className="py-3 rounded-2xl border border-[#EAE5DC] dark:border-[#342F58] text-[#5C5975] dark:text-[#B9B5D6] text-sm font-bold bg-white dark:bg-[#231F3D] active:scale-[0.99] transition">
            {t('Cancel', 'إلغاء')}
          </button>
          <button type="submit" className="py-3 rounded-2xl bg-gradient-to-tr from-[#4F46E5] to-[#6366F1] hover:from-[#4338CA] hover:to-[#4F46E5] text-white text-sm font-bold shadow-sm active:scale-[0.99] transition">
            {t('Save Target', 'حفظ الهدف')}
          </button>
        </footer>
      </form>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
