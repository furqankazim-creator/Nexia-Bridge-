import React, { useState } from 'react';
import { SupervisorFeedbackCard } from '../common/SupervisorFeedbackCard';
import { Check, ClipboardList, RotateCcw, ChevronDown, Sparkles, Sliders } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PLAN_CONFIG, procedureName, measureName } from '../../data/planConfig';
import { TherapyRole } from '../../types';

interface Props {
  role: TherapyRole;
  /** Called after the plan is saved so the portal can open the datasheet. */
  onSaved: () => void;
}

const pillClass = (selected: boolean, tone: 'indigo' | 'teal' = 'indigo') =>
  `px-3.5 py-2 rounded-full text-[12.5px] leading-snug text-start border transition-all active:scale-[0.97] ${
    selected
      ? tone === 'indigo'
        ? 'bg-[#4F46E5] border-[#4F46E5] text-white font-bold shadow-xs'
        : 'bg-[#0D9488] border-[#0D9488] text-white font-bold shadow-xs'
      : 'bg-[#FAF8F5] border-[#EAE5DC] text-[#17152B] hover:border-[#4F46E5]/50 dark:bg-[#231F3D] dark:border-[#302B50] dark:text-gray-200 font-medium'
  }`;

export const SessionPlanner: React.FC<Props> = ({ role, onSaved }) => {
  const {
    activeChild,
    childrenList,
    setSelectedChildId,
    language,
    getSessionPlan,
    saveSessionPlan,
    showNotification,
  } = useApp();
  const isAr = language === 'ar';
  const config = PLAN_CONFIG[role];

  const stored = getSessionPlan(activeChild.id, role);
  const [procedureIds, setProcedureIds] = useState<string[]>(stored.procedureIds);
  const [measureIds, setMeasureIds] = useState<string[]>(stored.measureIds);
  const [childMenuOpen, setChildMenuOpen] = useState(false);
  // The saved plan can arrive from the server, or the child can change, while this screen is open.
  const version = `${activeChild.id}|${role}|${stored.updatedAt}`;
  const [shownVersion, setShownVersion] = useState(version);
  if (shownVersion !== version) {
    setShownVersion(version);
    setProcedureIds(stored.procedureIds);
    setMeasureIds(stored.measureIds);
  }

  const toggle = (list: string[], setList: (v: string[]) => void, id: string) =>
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const handleSave = () => {
    if (measureIds.length === 0 && !procedureIds.includes('dtt')) {
      showNotification(
        isAr ? 'اختر طريقة قياس واحدة على الأقل لبناء ورقة البيانات.' : 'Pick at least one measurement method to build the datasheet.'
      );
      return;
    }
    saveSessionPlan(activeChild.id, role, procedureIds, measureIds);
    showNotification(
      isAr ? 'تم حفظ الخطة وبناء ورقة البيانات بنجاح.' : 'Plan saved. Datasheet configured from your choices.'
    );
    onSaved();
  };

  return (
    <div className="space-y-4 pb-28 animate-in fade-in" data-testid="session-planner">
      {/* What the supervisor said about your work lives in the plan */}
      <SupervisorFeedbackCard />

      {/* Executive Indigo Hero Card */}
      <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#4F46E5] via-[#4338CA] to-[#312E81] text-white p-5 sm:p-6 shadow-md">
        <div className="absolute -top-12 -end-12 w-40 h-40 rounded-full bg-white/10 blur-2xl pointer-events-none" />

        <div className="relative flex items-center justify-between gap-2 mb-3">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-semibold tracking-wide backdrop-blur-xs">
            <Sparkles className="w-3 h-3" />
            {isAr ? config.roleLabelAr : config.roleLabelEn}
          </span>

          <div className="relative">
            <button
              type="button"
              onClick={() => setChildMenuOpen(!childMenuOpen)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold text-white backdrop-blur-xs transition"
            >
              <span className="truncate max-w-[140px]">{activeChild.name}</span>
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            </button>
            {childMenuOpen && (
              <div className="absolute end-0 mt-1.5 w-48 bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-2xl shadow-float py-1.5 z-30">
                {childrenList.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedChildId(c.id);
                      setChildMenuOpen(false);
                    }}
                    className={`w-full text-start px-3.5 py-2 text-xs flex items-center justify-between hover:bg-[#FAF8F5] dark:hover:bg-[#252044] ${
                      c.id === activeChild.id ? 'font-bold text-[#4F46E5] dark:text-[#A5B4FC]' : 'text-[#17152B] dark:text-gray-200'
                    }`}
                  >
                    <span className="truncate">{c.name}</span>
                    {c.id === activeChild.id && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="relative space-y-1">
          <h2 className="font-heading text-[22px] sm:text-[26px] leading-tight font-extrabold tracking-tight">
            {isAr ? 'تخطيط الجلسة' : 'Plan the session'}
          </h2>
          <p className="text-xs sm:text-[13px] text-indigo-100/90 leading-relaxed">
            {isAr
              ? 'اختر الإجراءات وطرق القياس، وستُبنى ورقة البيانات تلقائياً.'
              : 'Choose your procedures and measures. Your selections build the live datasheet.'}
          </p>
        </div>

        <div className="relative grid grid-cols-2 gap-2 mt-4 pt-3.5 border-t border-white/15 text-center">
          <div className="rounded-2xl bg-white/12 backdrop-blur-xs py-2 px-3">
            <span className="font-heading font-extrabold text-lg leading-none tabular-nums block">{procedureIds.length}</span>
            <span className="text-[10.5px] text-indigo-100/90 font-medium mt-1 block">{isAr ? 'إجراءات مختارة' : 'Procedures selected'}</span>
          </div>
          <div className="rounded-2xl bg-white/12 backdrop-blur-xs py-2 px-3">
            <span className="font-heading font-extrabold text-lg leading-none tabular-nums block">{measureIds.length}</span>
            <span className="text-[10.5px] text-indigo-100/90 font-medium mt-1 block">{isAr ? 'طرق قياس مختارة' : 'Measures selected'}</span>
          </div>
        </div>
      </section>

      {/* Procedures Card */}
      <section className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFECE5] dark:border-[#2B2648]">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center shrink-0">
              <Sliders className="w-4 h-4" />
            </span>
            <h3 className="font-heading text-base font-bold text-[#17152B] dark:text-white">
              {isAr ? config.procedureHeadingAr : config.procedureHeadingEn}
            </h3>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-[#EEF2FF] dark:bg-[#272252] text-[11px] font-bold text-[#4F46E5] dark:text-[#A5B4FC] tabular-nums">
            {procedureIds.length}
          </span>
        </div>

        <div className="space-y-4">
          {config.procedureSections.map((section) => (
            <div key={section.key}>
              <h4 className="text-[11.5px] font-bold uppercase tracking-wider text-[#6B6785] dark:text-[#9D99B8] mb-2">
                {isAr ? section.titleAr : section.titleEn}
              </h4>
              <div className="flex flex-wrap gap-2">
                {section.items.map((item) => {
                  const selected = procedureIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggle(procedureIds, setProcedureIds, item.id)}
                      className={pillClass(selected, 'indigo')}
                    >
                      {selected && '✓ '}
                      {isAr ? procedureName(item.id, true) : item.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Measurement Methods Card */}
      <section className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFECE5] dark:border-[#2B2648]">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#0D9488] dark:text-teal-300 flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </span>
            <h3 className="font-heading text-base font-bold text-[#17152B] dark:text-white">
              {isAr ? 'طرق القياس' : 'Measurement methods'}
            </h3>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/60 text-[11px] font-bold text-[#0D9488] dark:text-teal-300 tabular-nums">
            {measureIds.length}
          </span>
        </div>

        <div className="space-y-4">
          {config.measureSections.map((section) => (
            <div key={section.key}>
              <h4 className="text-[11.5px] font-bold uppercase tracking-wider text-[#6B6785] dark:text-[#9D99B8] mb-2">
                {isAr ? section.titleAr : section.titleEn}
              </h4>
              <div className="flex flex-wrap gap-2">
                {section.items.map((item) => {
                  const selected = measureIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggle(measureIds, setMeasureIds, item.id)}
                      className={pillClass(selected, 'teal')}
                    >
                      {selected && '✓ '}
                      {isAr ? measureName(item.id, true) : item.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Sticky Footer Actions */}
      <div className="sticky bottom-[70px] md:bottom-4 z-10 pt-2">
        <div className="rounded-[22px] bg-white/95 dark:bg-[#1B1833]/95 backdrop-blur-xl border border-[#EAE5DC] dark:border-[#2E294D] shadow-lg p-3 space-y-2">
          <div className="flex items-center justify-between px-1 text-xs text-[#6B6785] dark:text-[#9D99B8]">
            <span className="font-semibold tabular-nums">
              {procedureIds.length} {isAr ? 'إجراءات' : 'procedures'} · {measureIds.length} {isAr ? 'قياسات' : 'measures'}
            </span>
            <button
              type="button"
              onClick={() => {
                setProcedureIds([]);
                setMeasureIds([]);
              }}
              className="flex items-center gap-1 font-bold text-[#4F46E5] dark:text-[#A5B4FC] hover:underline"
            >
              <RotateCcw className="w-3 h-3" />
              {isAr ? 'مسح الكل' : 'Clear all'}
            </button>
          </div>
          <button
            type="button"
            onClick={handleSave}
            className="w-full py-3 rounded-2xl bg-gradient-to-tr from-[#4F46E5] to-[#6366F1] hover:from-[#4338CA] hover:to-[#4F46E5] text-white font-heading font-bold text-sm shadow-sm active:scale-[0.99] transition flex items-center justify-center gap-2"
          >
            {procedureIds.length || measureIds.length ? <Check className="w-4 h-4" /> : <ClipboardList className="w-4 h-4" />}
            <span>{isAr ? 'حفظ الخطة وفتح ورقة البيانات' : 'Save plan & open datasheet'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
