import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApprovedTemplates } from '../common/ApprovedTemplates';
import { SupervisorFeedbackCard } from '../common/SupervisorFeedbackCard';
import { MedicalRecordsPanel } from '../medical/MedicalRecords';
import { useApp } from '../../context/AppContext';
import { useVoiceDictation } from '../../hooks/useVoiceDictation';
import { DictationPanel } from '../common/DictationPanel';
import { ParentChat, HomeTasksManager } from '../common/FamilyPanel';
import { ShareToTeamModal } from '../common/ShareToTeamModal';
import type { ObservationRecord } from '../../types';
import {
  Save,
  Camera,
  Mic,
  MicOff,
  Users,
  Sparkles,
  BookOpen,
  FileText,
  Plus,
  Share2,
  CheckCircle2,
  ShieldAlert,
  Lightbulb,
  Filter,
  X
} from 'lucide-react';

type ResultKind = ObservationRecord['result'];

const RESULT_SCORE: Record<ResultKind, number> = {
  'Completed independently': 100,
  'Partially completed': 65,
  'Needed help': 40,
  'Not completed': 0,
};

const PRESET_CLASSROOM_GOALS = [
  'Answers questions in class',
  'Follows 2-step classroom routine',
  'Remains seated during group instruction',
  'Uses gentle hands and shares supplies',
  'Transitions smoothly between activities',
];

const QUICK_ACTIVITIES = [
  'Science: parts of a plant',
  'Morning Circle & Calendar',
  'Small-Group Reading Station',
  'Math Manipulatives & Counting',
  'Art & Fine-Motor Craft',
  'Recess / Classroom Transition',
];

const QUICK_OBSERVATION_CHIPS = [
  'Raised hand spontaneously',
  'Used desk visual schedule',
  'Needed 1 verbal prompt',
  'Worked cooperatively with peer partner',
  'Self-regulated using calm corner',
];

export const TeacherPortal: React.FC = () => {
  const {
    activeChild,
    childrenList,
    selectedChildId,
    setSelectedChildId,
    activeTab,
    setActiveTab,
    language,
    targets,
    bips,
    addTarget,
    addSessionResult,
    addTeacherObservation,
    observations,
    currentUserName,
    showNotification,
    isServerMode,
    triggerConfetti,
  } = useApp();

  const isAr = language === 'ar';
  const t = (en: string, ar: string) => (isAr ? ar : en);

  // Combine child's real clinical/classroom targets with preset classroom generalization goals
  const childTargets = useMemo(
    () => targets.filter((g) => g.childId === activeChild.id && g.approvalStatus !== 'rejected'),
    [targets, activeChild.id]
  );

  const goalsList = useMemo(() => {
    const names = new Set<string>(childTargets.map((g) => g.name));
    PRESET_CLASSROOM_GOALS.forEach((g) => names.add(g));
    return Array.from(names);
  }, [childTargets]);

  const [selectedGoal, setSelectedGoal] = useState<string>('');
  const [activityText, setActivityText] = useState<string>('');
  const [selectedResult, setSelectedResult] = useState<ResultKind>('Completed independently');
  const [observationNote, setObservationNote] = useState<string>('');
  const [syncToClinicalGoal, setSyncToClinicalGoal] = useState<boolean>(true);
  // Start on the child's own first goal (never on sample text).
  useEffect(() => {
    if (!selectedGoal || !goalsList.includes(selectedGoal)) setSelectedGoal(childTargets[0]?.name ?? goalsList[0] ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goalsList, activeChild.id]);

  // Add new classroom generalization goal modal state
  const [showAddGoal, setShowAddGoal] = useState<boolean>(false);
  const [newGoalName, setNewGoalName] = useState<string>('');
  const [newGoalDomain, setNewGoalDomain] = useState<string>('Classroom Participation');
  const [newGoalDef, setNewGoalDef] = useState<string>('');

  // Notes filter & share modal
  const [studentFilter, setStudentFilter] = useState<string>('all');
  const [resultFilter, setResultFilter] = useState<string>('all');
  const [shareObs, setShareObs] = useState<ObservationRecord | null>(null);
  const [familySection, setFamilySection] = useState<'chat' | 'home' | 'records'>('chat');

  // Voice dictation for hands-free teacher observation notes
  const voice = useVoiceDictation({
    language,
    role: 'teacher',
  });
  const { isListening, activeField, startDictation, stopDictation, hasSpeechSupport, canRecord } = voice;
  const dictatingObs = isListening && activeField === 'teacher-obs';

  const matchedClinicalTarget = useMemo(
    () => childTargets.find((g) => g.name === selectedGoal),
    [childTargets, selectedGoal]
  );

  const activeBip = useMemo(
    () => bips.find((b) => b.childId === activeChild.id),
    [bips, activeChild.id]
  );

  const handleSaveObservation = () => {
    if (!selectedGoal) {
      showNotification(t('Choose a goal first.', 'اختر هدفاً أولاً.'));
      return;
    }
    const cleanActivity = activityText.trim() || 'Classroom activity';
    const cleanNote = observationNote.trim();
    addTeacherObservation({
      studentId: activeChild.id,
      studentName: activeChild.name,
      goal: selectedGoal,
      activity: cleanActivity,
      result: selectedResult,
      observation: cleanNote,
      teacherName: currentUserName || 'Teacher',
    });

    // If linked to an active clinical/classroom target, also feed generalization score into target progress
    if (syncToClinicalGoal && matchedClinicalTarget) {
      const score = RESULT_SCORE[selectedResult];
      addSessionResult(
        matchedClinicalTarget.id,
        score,
        `[Classroom Generalization · ${cleanActivity}] ${selectedResult}${cleanNote ? ` — ${cleanNote}` : ''}`
      );
    }

    if (selectedResult === 'Completed independently') {
      triggerConfetti();
    }
    showNotification(
      isAr
        ? 'تم حفظ الملاحظة الصفية ومشاركتها مع الفريق والأهل'
        : 'Classroom observation saved & synced with care team'
    );
  };

  const handleCreateClassroomGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (newGoalName.trim().length < 3) {
      showNotification(t('Enter a classroom goal title.', 'أدخل عنوان الهدف الصفي.'));
      return;
    }
    addTarget({
      childId: activeChild.id,
      discipline: 'teacher',
      name: newGoalName.trim(),
      domain: newGoalDomain.trim() || 'Classroom Inclusion',
      operationalDefinition:
        newGoalDef.trim() ||
        `During regular classroom activities, ${activeChild.name} will demonstrate "${newGoalName.trim()}" across settings and peers.`,
      materials: ['Classroom visual schedule', 'Peer partner station'],
      procedureSteps: [
        'Preview expectation using visual cue before activity starts',
        'Provide natural classroom instruction with peers',
        'Wait 5 seconds for independent initiation',
        'Deliver specific praise or gentle prompt as needed',
      ],
      masteryCriterion: '80% across 3 sessions',
      criterionThreshold: 80,
      status: 'teaching',
      therapistName: currentUserName || 'Teacher',
      origin: 'Classroom Generalization Target',
    });
    setSelectedGoal(newGoalName.trim());
    setNewGoalName('');
    setNewGoalDef('');
    setShowAddGoal(false);
    showNotification(t('Classroom goal added.', 'تمت إضافة الهدف الصفي.'));
  };

  /* ---------------------------------------------------- */
  /* TAB 1: RECORD AN ACTIVITY (4-Tap + Desktop Grid)     */
  /* ---------------------------------------------------- */
  const renderRecordActivityTab = () => {
    const todayStr = new Date().toDateString();
    const todayLogs = observations.filter((o) => o.at && new Date(o.at).toDateString() === todayStr).length;
    return (
    <div className="space-y-4 pb-28 md:pb-12 animate-in fade-in">
      {/* Executive Classroom Hero Card (matching Super Admin & Parent) */}
      <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#4F46E5] via-[#4338CA] to-[#312E81] text-white p-5 sm:p-6 shadow-md">
        <div className="absolute -top-12 -end-12 w-40 h-40 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-semibold tracking-wide backdrop-blur-xs">
              <Sparkles className="w-3 h-3" />
              {t('Classroom Inclusion', 'الدمج الصفي')}
            </span>
            <h2 className="font-heading text-[22px] sm:text-[26px] leading-tight font-extrabold tracking-tight">
              {isAr ? 'تسجيل نشاط مدرسي' : 'Record an activity'}
            </h2>
            <p className="text-xs sm:text-[13px] text-indigo-100/90 leading-relaxed">
              {isAr ? 'طالب ← هدف ← نشاط ← ملاحظة' : 'Student → Goal → Activity → Observation'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddGoal(true)}
            className="px-3.5 py-2 rounded-2xl bg-white text-[#4338CA] hover:bg-indigo-50 text-xs font-extrabold flex items-center gap-1.5 shadow-sm active:scale-95 transition shrink-0"
            data-testid="teacher-add-goal-btn"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('New goal', 'هدف جديد')}</span>
          </button>
        </div>

        {/* 3 Frosted Classroom KPI Pills */}
        <div className="relative grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-white/15 text-center">
          {[
            { n: childrenList.length, l: t('Students', 'الطلاب') },
            { n: todayLogs, l: t('Logged today', 'سُجّل اليوم') },
            { n: childTargets.length, l: t('Active goals', 'أهداف نشطة') },
          ].map((x) => (
            <div key={x.l} className="rounded-2xl bg-white/12 backdrop-blur-xs px-2 py-2.5">
              <span className="font-heading font-extrabold text-lg sm:text-xl leading-none tabular-nums block">{x.n}</span>
              <span className="text-[10.5px] text-indigo-100/90 font-medium mt-1 block truncate">{x.l}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Desktop 2-Column Layout: Left = 4-Tap Recorder, Right = Classroom Accommodations & Generalization Passport */}
      <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-12 md:gap-6 items-start">
        {/* Left Column (7 cols on desktop): Fast 4-Tap Activity Recorder */}
        <div className="space-y-4 md:col-span-7">
          {/* Student Selector Strip */}
          <div className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 shadow-card space-y-2.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-[#4F46E5] dark:text-[#A5B4FC] block">
              {t('1. Student in Class', '١. الطالب')}
            </label>
            <div className="flex flex-wrap gap-2">
              {childrenList.map((c) => {
                const active = c.id === activeChild.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedChildId(c.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition flex items-center gap-2 active:scale-95 ${
                      active
                        ? 'bg-[#4F46E5] text-white border-[#4F46E5] shadow-xs'
                        : 'bg-[#FAF8F5] dark:bg-[#231F3D] text-[#17152B] dark:text-gray-200 border-[#EAE5DC] dark:border-[#2E294D]'
                    }`}
                  >
                    <span>{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Goal Field */}
          <div className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-[#4F46E5] dark:text-[#A5B4FC] block">
                {isAr ? '٢. الهدف التعليمي / السلوكي' : '2. Goal'}
              </label>
              {matchedClinicalTarget && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC]">
                  {t(`Linked to ${matchedClinicalTarget.discipline.toUpperCase()} goal (${matchedClinicalTarget.currentPerformance}%)`, 'مرتبط بهدف إكلينيكي')}
                </span>
              )}
            </div>
            <select
              aria-label="Goal"
              value={selectedGoal}
              onChange={(e) => setSelectedGoal(e.target.value)}
              className="w-full text-sm font-semibold text-[#17152B] dark:text-white bg-transparent outline-hidden cursor-pointer"
            >
              {goalsList.map((g) => (
                <option key={g} value={g} className="bg-white dark:bg-[#1B1833] text-[#17152B] dark:text-white">
                  {g}
                </option>
              ))}
            </select>
            {matchedClinicalTarget && (
              <label className="flex items-center gap-2 pt-1 text-xs text-[#6B6785] dark:text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncToClinicalGoal}
                  onChange={(e) => setSyncToClinicalGoal(e.target.checked)}
                  className="rounded border-gray-300 text-[#4F46E5] focus:ring-[#4F46E5]"
                />
                <span>
                  {t(
                    'Count this classroom observation toward clinical goal generalization graph',
                    'احتساب هذه الملاحظة الصفية ضمن رسم تعميم الهدف الإكلينيكي'
                  )}
                </span>
              </label>
            )}
          </div>

          {/* Activity Field + Quick Lesson Chips */}
          <div className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-2.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-[#4F46E5] dark:text-[#A5B4FC] block">
              {isAr ? '٣. النشاط الدراسي' : '3. Activity'}
            </label>
            <input
              type="text"
              value={activityText}
              onChange={(e) => setActivityText(e.target.value)}
              placeholder="e.g. Science: parts of a plant"
              className="w-full text-sm font-semibold text-[#17152B] dark:text-white bg-transparent outline-hidden border-b border-[#EAE5DC] dark:border-[#2E294D] focus:border-[#4F46E5] pb-1.5 transition"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {QUICK_ACTIVITIES.map((act) => (
                <button
                  key={act}
                  type="button"
                  onClick={() => setActivityText(act)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                    activityText === act
                      ? 'bg-[#EEF2FF] dark:bg-[#272252] border-[#4F46E5]/50 text-[#4F46E5] dark:text-[#A5B4FC]'
                      : 'bg-[#FAF8F5] dark:bg-[#231F3D] border-[#EAE5DC] dark:border-[#2E294D] text-[#5C5975] dark:text-gray-300 hover:border-[#4F46E5]/40'
                  }`}
                >
                  {act}
                </button>
              ))}
            </div>
          </div>

          {/* 4 Result Buttons matching PDF 2 Page 5 */}
          <div className="space-y-2.5 sm:space-y-0 sm:grid sm:grid-cols-2 sm:gap-2.5">
            {[
              {
                id: 'Completed independently',
                labelAr: 'أنجز باستقلالية',
                subEn: 'No teacher prompt needed (100%)',
                color:
                  'border-emerald-500 bg-[#DDF5EA] text-[#1B9E6B] dark:bg-emerald-950 dark:text-emerald-300',
              },
              {
                id: 'Needed help',
                labelAr: 'احتاج مساعدة',
                subEn: 'Verbal, gestural or model prompt (40%)',
                color:
                  'border-amber-500 bg-[#FFF1CC] text-[#B7791F] dark:bg-amber-950 dark:text-amber-300',
              },
              {
                id: 'Partially completed',
                labelAr: 'أنجز جزئياً',
                subEn: 'Started or did part independently (65%)',
                color:
                  'border-indigo-500 bg-[#E0E7FF] text-[#4F46E5] dark:bg-indigo-950 dark:text-indigo-300',
              },
              {
                id: 'Not completed',
                labelAr: 'لم يكتمل',
                subEn: 'Refused or needed full redirection (0%)',
                color: 'border-rose-500 bg-[#FDE3E4] text-[#D63B3B] dark:bg-rose-950 dark:text-rose-300',
              },
            ].map((res) => {
              const isSelected = selectedResult === res.id;
              return (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => setSelectedResult(res.id as ResultKind)}
                  className={`w-full py-3.5 px-4 rounded-2xl font-semibold text-sm transition-all border-2 flex items-center justify-between text-left rtl:text-right shadow-card ${
                    isSelected
                      ? res.color + ' shadow-warm'
                      : 'bg-white dark:bg-[#1F1B3A] border-[#E8E2D9] dark:border-[#38325E] text-[#1F1B3A] dark:text-gray-200 hover:border-gray-300'
                  }`}
                >
                  <div>
                    <span className="block">{isAr ? res.labelAr : res.id}</span>
                    <span className="block text-[10px] opacity-80 font-normal mt-0.5">{res.subEn}</span>
                  </div>
                  {isSelected && <span className="font-bold text-base">✓</span>}
                </button>
              );
            })}
          </div>

          {/* Observation (optional) + Live Voice Dictation & Quick Chips */}
          <div className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase tracking-wider text-[#4F46E5] dark:text-[#A5B4FC]">
                {isAr ? '٤. ملاحظة المعلم (اختياري)' : '4. Observation (optional)'}
              </label>
              <div className="flex items-center gap-2">
                {!isServerMode && <button
                  type="button"
                  onClick={() => showNotification('Quick classroom photo attached')}
                  className="p-1.5 rounded-lg text-[#6B6785] hover:text-[#4F46E5] hover:bg-[#EEF2FF] dark:hover:bg-[#272252] transition"
                  title="Attach photo"
                >
                  <Camera className="w-4 h-4" />
                </button>}
                <button
                  type="button"
                  onClick={() => {
                    if (!hasSpeechSupport && !canRecord) {
                      showNotification('Voice dictation is not supported in this browser');
                      return;
                    }
                    if (dictatingObs) stopDictation();
                    else startDictation('teacher-obs', observationNote, setObservationNote);
                  }}
                  className={`px-2.5 py-1 rounded-xl text-xs font-bold flex items-center gap-1 transition ${
                    dictatingObs
                      ? 'bg-rose-500 text-white animate-pulse'
                      : 'bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-[#E0E7FF]'
                  }`}
                  title="Voice dictation"
                >
                  {dictatingObs ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  <span>{dictatingObs ? t('Stop', 'إيقاف') : t('Dictate', 'إملاء صوتي')}</span>
                </button>
              </div>
            </div>
            <DictationPanel v={voice} field="teacher-obs" isAr={language === 'ar'} />
            <textarea
              value={observationNote}
              onChange={(e) => setObservationNote(e.target.value)}
              placeholder="e.g. Answered 4 of 5 questions on their own"
              rows={3}
              className="w-full text-xs p-3 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] text-[#17152B] dark:text-white outline-hidden focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/15 resize-none transition"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_OBSERVATION_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() =>
                    setObservationNote((prev) =>
                      prev.trim() ? `${prev.trim().replace(/\.$/, '')}. ${chip}.` : `${chip}.`
                    )
                  }
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EAE5DC] dark:border-[#2E294D] text-[#5C5975] dark:text-gray-300 hover:border-[#4F46E5]/50 hover:text-[#4F46E5] transition"
                >
                  + {chip}
                </button>
              ))}
            </div>
          </div>

          {/* Save Button */}
          <button
            type="button"
            onClick={handleSaveObservation}
            className="w-full py-3.5 rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] text-white font-heading font-bold text-sm sm:text-base shadow-sm flex items-center justify-center gap-2 active:scale-[0.99] transition"
          >
            <Save className="w-4.5 h-4.5" />
            <span>{t('Save observation', 'حفظ الملاحظة')}</span>
          </button>
        </div>

        {/* Right Column (5 cols on desktop): Classroom Accommodation Passport & Clinical Bridge */}
        <div className="space-y-4 md:col-span-5">
          {/* Student Classroom Passport */}
          <div
            className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-3"
            data-testid="classroom-passport"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {activeChild.avatar ? (
                  <img
                    src={activeChild.avatar}
                    alt={activeChild.name}
                    className="w-10 h-10 rounded-2xl object-cover border border-[#EAE5DC] shrink-0"
                  />
                ) : (
                  <span className="w-10 h-10 rounded-2xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] font-heading font-extrabold text-sm flex items-center justify-center shrink-0">
                    {(activeChild.name.trim()[0] ?? '?').toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <h3 className="font-heading font-bold text-sm text-[#17152B] dark:text-white truncate">
                    {activeChild.name} · {t('Classroom Passport', 'بطاقة التسهيلات الصفية')}
                  </h3>
                  <p className="text-[11px] text-[#6B6785] truncate">
                    {[activeChild.school, activeChild.classroom].filter(Boolean).join(' · ') || t('Active classroom profile', 'ملف الفصل النشط')}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] shrink-0">
                {t('Generalization Bridge', 'جسر التعميم')}
              </span>
            </div>

            {!isServerMode && <div className="p-3 rounded-xl bg-[#FAF6F0] dark:bg-[#252044] space-y-1.5 text-xs">
              <p className="font-bold text-[#1F1B3A] dark:text-white flex items-center gap-1.5">
                <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                <span>{t('What works best in class (from Clinical Team):', 'ما ينجح في الفصل (توصيات الفريق الإكلينيكي):')}</span>
              </p>
              <ul className="list-disc ps-4 space-y-1 text-[#6B6785] dark:text-gray-300 text-[11px]">
                <li>
                  <b>{t('Visual First-Then:', 'جدول أولاً-ثم البصري:')}</b>{' '}
                  {t('Show the 2-step picture cue on the desk before transitions.', 'اعرض بطاقة الخطوتين على الطاولة قبل الانتقال.')}
                </li>
                <li>
                  <b>{t('5-Second Wait Time:', 'انتظار 5 ثوانٍ:')}</b>{' '}
                  {t('After asking a WH question, pause 5 seconds before repeating.', 'بعد طرح السؤال انتظر 5 ثوانٍ قبل الإعادة.')}
                </li>
                <li>
                  <b>{t('Sensory Regulation:', 'التنظيم الحسي:')}</b>{' '}
                  {t('Offer 2-minute heavy-work helper task (carrying books) before seated writing.', 'قدم مهمة حركية قصيرة قبل الكتابة.')}
                </li>
              </ul>
            </div>}

            {activeBip && (
              <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 space-y-1 text-xs">
                <p className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{t('Behavior Support Quick Tip:', 'دعم السلوك السريع:')}</span>
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  <b>{activeBip.targetBehavior}:</b> {activeBip.replacementBehavior || activeBip.antecedentStrategies}
                </p>
              </div>
            )}

            {/* Active Goals Being Generalized in Classroom */}
            <div className="space-y-2 pt-1">
              <p className="text-xs font-bold text-[#1F1B3A] dark:text-white">
                {t('Active Goals Being Generalized in School', 'الأهداف النشطة للتعميم في المدرسة')} ({childTargets.length})
              </p>
              <div className="space-y-1.5 max-h-52 overflow-y-auto pe-1">
                {childTargets.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGoal(g.name)}
                    className={`w-full text-left rtl:text-right p-2.5 rounded-2xl border text-xs transition flex items-center justify-between gap-2 ${
                      selectedGoal === g.name
                        ? 'border-[#4F46E5] bg-[#EEF2FF]/80 dark:bg-[#272252]'
                        : 'border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5]/80 dark:bg-[#231F3D]/70 hover:border-[#4F46E5]/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#4F46E5] dark:text-[#A5B4FC] block">
                        {g.discipline} · {g.domain}
                      </span>
                      <span className="font-semibold text-[#17152B] dark:text-white truncate block">{g.name}</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] text-[#4F46E5] dark:text-[#A5B4FC] tabular-nums shrink-0">
                      {g.currentPerformance}%
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Classroom Goal Modal (portaled above bottom tab bar) */}
      {showAddGoal && createPortal(
        <div
          className="fixed inset-0 z-[80] bg-[#141129]/60 backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-6"
          onClick={() => setShowAddGoal(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#1B1833] w-full md:max-w-lg rounded-t-[28px] md:rounded-[28px] shadow-float border border-[#EAE5DC] dark:border-[#2E294D] overflow-hidden flex flex-col max-h-[88dvh]"
          >
            <div className="md:hidden pt-2.5 pb-1 flex justify-center">
              <span className="w-10 h-1 rounded-full bg-[#D9D3C7] dark:bg-[#3A355B]" />
            </div>
            <div className="px-5 pt-3 pb-3.5 border-b border-[#EFECE6] dark:border-[#2E294D] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-heading font-extrabold text-base text-[#17152B] dark:text-white truncate">
                  {t(`New Classroom Goal`, `هدف صفي جديد`)}
                </h3>
                <p className="text-xs text-[#6B6785] dark:text-[#9D99B8] truncate">{activeChild.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddGoal(false)}
                aria-label={t('Close', 'إغلاق')}
                className="w-9 h-9 rounded-2xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center shrink-0 hover:bg-[#E0E7FF] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateClassroomGoal} className="p-5 space-y-3.5 overflow-y-auto">
              <label className="block">
                <span className="text-xs font-bold text-[#17152B] dark:text-white block mb-1.5">{t('Goal Title', 'عنوان الهدف الصفي')}</span>
                <input
                  value={newGoalName}
                  onChange={(e) => setNewGoalName(e.target.value)}
                  placeholder="e.g. Raises hand and waits to be called during group lesson"
                  className="w-full text-sm px-3.5 py-2.5 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] text-[#17152B] dark:text-white outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/15 transition"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[#17152B] dark:text-white block mb-1.5">{t('Classroom Area', 'المجال الصفي')}</span>
                <select
                  value={newGoalDomain}
                  onChange={(e) => setNewGoalDomain(e.target.value)}
                  className="w-full text-sm px-3.5 py-2.5 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] text-[#17152B] dark:text-white outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/15 transition"
                >
                  <option value="Classroom Participation">Classroom Participation</option>
                  <option value="Peer Social Interaction">Peer Social Interaction</option>
                  <option value="Transitions & Routines">Transitions & Routines</option>
                  <option value="Group Attention & Seating">Group Attention & Seating</option>
                  <option value="Self-Regulation in Class">Self-Regulation in Class</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[#17152B] dark:text-white block mb-1.5">{t('What it looks like in class (optional)', 'وصف السلوك المتوقع في الفصل')}</span>
                <textarea
                  rows={3}
                  value={newGoalDef}
                  onChange={(e) => setNewGoalDef(e.target.value)}
                  placeholder="e.g. Given a group question in a class of 15+ peers, the student raises their hand and waits 3 seconds."
                  className="w-full text-xs px-3.5 py-2.5 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] text-[#17152B] dark:text-white outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/15 transition resize-none"
                />
              </label>
              <div className="grid grid-cols-2 gap-2.5 pt-2 pb-[env(safe-area-inset-bottom)]">
                <button
                  type="button"
                  onClick={() => setShowAddGoal(false)}
                  className="py-3 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] text-xs font-bold text-[#5C5975] dark:text-gray-200 hover:bg-[#FAF8F5] transition"
                >
                  {t('Cancel', 'إلغاء')}
                </button>
                <button
                  type="submit"
                  className="py-3 rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-bold shadow-sm transition"
                >
                  {t('Save Classroom Goal', 'حفظ الهدف الصفي')}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
    );
  };

  /* ---------------------------------------------------- */
  /* TAB 2: STUDENTS (Real Roster & Generalization Stats) */
  /* ---------------------------------------------------- */
  const renderStudentsTab = () => (
    <div className="space-y-4 pb-28 md:pb-12 animate-in fade-in">
      <div>
        <h2 className="font-heading text-[24px] sm:text-[26px] leading-tight font-extrabold text-[#17152B] dark:text-white tracking-tight">
          {isAr ? 'طلاب الفصل' : 'Classroom Students'}
        </h2>
        <p className="text-xs sm:text-sm text-[#6B6785] dark:text-[#9D99B8] mt-1">
          {isAr
            ? 'المتابعة الأسبوعية للأهداف الصفية ونسبة الاستقلالية في الفصل'
            : 'Classroom inclusion, generalization independence & weekly progress across your roster'}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          { n: childrenList.length, l: t('Students', 'الطلاب'), tone: 'text-[#4F46E5] dark:text-[#A5B4FC]' },
          { n: targets.filter((g) => g.approvalStatus !== 'rejected').length, l: t('Active goals', 'أهداف نشطة'), tone: 'text-teal-600 dark:text-teal-300' },
          { n: observations.length, l: t('Logs saved', 'ملاحظات مسجلة'), tone: 'text-emerald-600 dark:text-emerald-300' },
        ].map((s) => (
          <div key={s.l} className="rounded-2xl bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] p-3 shadow-card">
            <span className={`font-heading font-extrabold text-xl tabular-nums block ${s.tone}`}>{s.n}</span>
            <span className="text-[10.5px] font-semibold text-[#6B6785] dark:text-[#9D99B8] mt-0.5 block truncate">{s.l}</span>
          </div>
        ))}
      </div>

      <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-4">
        {childrenList.map((st, idx) => {
          const stObs = observations.filter(
            (o) => o.studentId === st.id || o.studentName.toLowerCase() === st.name.toLowerCase()
          );
          const indepCount = stObs.filter((o) => o.result === 'Completed independently').length;
          const partialCount = stObs.filter((o) => o.result === 'Partially completed').length;
          const helpCount = stObs.filter((o) => o.result === 'Needed help').length;
          const notCount = stObs.filter((o) => o.result === 'Not completed').length;
          // No observations yet means no figure: nothing is invented.
          const indepPercent =
            stObs.length > 0
              ? Math.round(stObs.reduce((sum, o) => sum + (RESULT_SCORE[o.result] ?? 50), 0) / stObs.length)
              : null;
          const stGoals = targets.filter((g) => g.childId === st.id && g.approvalStatus !== 'rejected');
          const primaryGoal = stGoals[0]?.name ?? t('No classroom goal yet', 'لا يوجد هدف صفي بعد');
          const isCurrent = st.id === selectedChildId;

          return (
            <div
              key={st.id}
              className={`bg-white dark:bg-[#1B1833] border-2 rounded-[22px] p-4 shadow-card space-y-3 transition ${
                isCurrent
                  ? 'border-[#4F46E5]'
                  : 'border-[#EAE5DC] dark:border-[#2E294D]'
              }`}
              data-testid="teacher-student-card"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {st.avatar ? (
                    <img
                      src={st.avatar}
                      alt={st.name}
                      className="w-11 h-11 rounded-2xl object-cover border border-[#EAE5DC] shrink-0"
                    />
                  ) : (
                    <span className="w-11 h-11 rounded-2xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] font-heading font-extrabold text-base flex items-center justify-center shrink-0">
                      {(st.name.trim()[0] ?? '?').toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <h4 className="font-heading font-bold text-sm text-[#17152B] dark:text-white truncate">
                      {st.name}
                    </h4>
                    <p className="text-[11px] text-[#6B6785] truncate">
                      {st.classroom ? `${st.classroom} · ` : ''}{stGoals.length} {t('active goals', 'أهداف نشطة')}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#4F46E5] dark:text-[#A5B4FC] bg-[#EEF2FF] dark:bg-[#272252] px-2.5 py-1 rounded-full shrink-0 tabular-nums">
                  {indepPercent !== null ? `${indepPercent}% Indep` : t('No data yet', 'لا بيانات بعد')}
                </span>
              </div>

              <div className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EFECE6] dark:border-[#2E294D] text-xs space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#4F46E5] dark:text-[#A5B4FC] block">
                  {t('Focus Classroom Goal', 'الهدف الصفي الحالي')}
                </span>
                <p className="font-semibold text-[#17152B] dark:text-white truncate">{primaryGoal}</p>
              </div>

              {/* Outcome Breakdown Pills */}
              <div className="grid grid-cols-4 gap-1.5 text-center text-[10px]">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300">
                  <b className="block text-xs tabular-nums">{indepCount}</b>
                  <span>Indep</span>
                </div>
                <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-300">
                  <b className="block text-xs tabular-nums">{partialCount}</b>
                  <span>Partial</span>
                </div>
                <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300">
                  <b className="block text-xs tabular-nums">{helpCount}</b>
                  <span>Help</span>
                </div>
                <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300">
                  <b className="block text-xs tabular-nums">{notCount}</b>
                  <span>Not yet</span>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChildId(st.id);
                    setActiveTab('Today');
                  }}
                  className="flex-1 py-2.5 px-3 rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-bold shadow-xs transition"
                >
                  {t('Record Activity', 'تسجيل نشاط')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChildId(st.id);
                    setStudentFilter(st.id);
                    setActiveTab('Notes');
                  }}
                  className="py-2.5 px-3.5 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] text-xs font-bold text-[#17152B] dark:text-gray-200 hover:border-[#4F46E5] hover:text-[#4F46E5] transition"
                >
                  {t('Logs', 'السجل')} ({stObs.length})
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  /* ---------------------------------------------------- */
  /* TAB 3: NOTES (Filterable Logs & Team/Family Share)   */
  /* ---------------------------------------------------- */
  const renderNotesTab = () => {
    const filtered = observations.filter((o) => {
      if (studentFilter !== 'all' && o.studentId !== studentFilter) return false;
      if (resultFilter !== 'all' && o.result !== resultFilter) return false;
      return true;
    });

    return (
      <div className="space-y-4 pb-28 md:pb-12 animate-in fade-in">
        <ApprovedTemplates />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-[24px] sm:text-[26px] leading-tight font-extrabold text-[#17152B] dark:text-white tracking-tight">
              {t('Classroom Logs', 'سجل الملاحظات الصفية')}
            </h2>
            <p className="text-xs sm:text-sm text-[#6B6785] dark:text-[#9D99B8] mt-1">
              {t(
                'Shared observations visible to parents and the clinical therapy team',
                'الملاحظات الصفية المشتركة مع الأسرة والفريق الإكلينيكي'
              )}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              aria-label="Filter by student"
              value={studentFilter}
              onChange={(e) => setStudentFilter(e.target.value)}
              className="text-xs font-semibold px-3 py-2.5 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] bg-white dark:bg-[#1B1833] text-[#17152B] dark:text-white outline-none focus:border-[#4F46E5]"
            >
              <option value="all">{t('All students', 'جميع الطلاب')}</option>
              {childrenList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by outcome"
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value)}
              className="text-xs font-semibold px-3 py-2.5 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] bg-white dark:bg-[#1B1833] text-[#17152B] dark:text-white outline-none focus:border-[#4F46E5]"
            >
              <option value="all">{t('All outcomes', 'جميع النتائج')}</option>
              <option value="Completed independently">Completed independently</option>
              <option value="Partially completed">Partially completed</option>
              <option value="Needed help">Needed help</option>
              <option value="Not completed">Not completed</option>
            </select>
          </div>
        </div>

        <div className="space-y-3 md:space-y-0 md:grid md:grid-cols-2 md:gap-4">
          {filtered.map((obs) => (
            <div
              key={obs.id}
              className="p-4 rounded-[22px] bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] shadow-card space-y-2.5 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex justify-between items-start gap-2 text-xs">
                  <span className="font-bold text-[#4F46E5] dark:text-[#A5B4FC]">
                    {obs.studentName} · {obs.activity}
                  </span>
                  <span className="text-[11px] text-[#6B6785] shrink-0">{obs.timestamp}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-[#17152B] dark:text-white">{obs.goal}</p>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                      obs.result === 'Completed independently'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : obs.result === 'Needed help'
                        ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        : obs.result === 'Partially completed'
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                    }`}
                  >
                    {obs.result}
                  </span>
                </div>
                {obs.observation && (
                  <p className="text-xs text-[#5C5975] dark:text-gray-300 bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EFECE6] dark:border-[#2E294D] rounded-2xl px-3 py-2 leading-relaxed">
                    "{obs.observation}"
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-2.5 border-t border-[#EFECE6] dark:border-[#2E294D] text-[11px] text-[#6B6785]">
                <span className="font-medium">{obs.teacherName}</span>
                <button
                  type="button"
                  onClick={() => setShareObs(obs)}
                  className="inline-flex items-center gap-1 font-bold text-[#4F46E5] dark:text-[#A5B4FC] hover:underline"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t('Share with care team', 'مشاركة مع الفريق')}</span>
                </button>
              </div>
            </div>
          ))}
        </div>

        {shareObs && (
          <ShareToTeamModal
            role="teacher"
            isAr={isAr}
            title={t('Share Classroom Observation', 'مشاركة الملاحظة الصفية')}
            subtitle={t(
              `Choose who receives this classroom update for ${shareObs.studentName}`,
              `اختر من يستلم تحديث النشاط الصفي للطالب ${shareObs.studentName}`
            )}
            onClose={() => setShareObs(null)}
            childName={shareObs.studentName}
            authorName={shareObs.teacherName || currentUserName}
            tag={shareObs.goal}
            text={`[Classroom Observation · ${shareObs.activity}]\nStudent: ${shareObs.studentName}\nGoal: ${shareObs.goal}\nOutcome: ${shareObs.result}\nNote: ${shareObs.observation || '—'}`}
          />
        )}
      </div>
    );
  };

  /* ---------------------------------------------------- */
  /* TAB 4: FAMILY (Two-way Parent Chat & Home Alignment) */
  /* ---------------------------------------------------- */
  const renderFamilyTab = () => (
    <div className={`animate-in fade-in ${familySection === 'chat' ? 'space-y-2.5 pb-[68px] md:pb-8' : 'space-y-4 pb-28 md:pb-12'}`}>
      <div className={familySection === 'chat' ? 'hidden md:block' : 'block'}>
        <h2 className="font-heading text-[22px] sm:text-[26px] leading-tight font-extrabold text-[#17152B] dark:text-white tracking-tight">
          {t('School–Home Bridge', 'التواصل بين المدرسة والمنزل')}
        </h2>
        <p className="text-xs sm:text-sm text-[#6B6785] dark:text-[#9D99B8] mt-1">
          {t(
            `Coordinate classroom wins and home practice with ${activeChild.name}'s parents`,
            `تنسيق التقدم الصفي والتدريب المنزلي مع أسرة ${activeChild.name}`
          )}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#EFECE5] dark:bg-[#231F3D]" role="tablist">
        {([
          { id: 'chat' as const, en: 'Parent chat', ar: 'محادثة الأسرة' },
          { id: 'home' as const, en: 'Home tasks', ar: 'مهام المنزل' },
          { id: 'records' as const, en: 'Medical', ar: 'السجلات الطبية' },
        ]).map((it) => (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={familySection === it.id}
            onClick={() => setFamilySection(it.id)}
            className={`py-2 rounded-xl text-xs sm:text-sm font-bold transition ${familySection === it.id ? 'bg-white dark:bg-[#1B1833] shadow-xs text-[#4F46E5] dark:text-[#A5B4FC]' : 'text-[#5C5975] dark:text-[#A9A5C7]'}`}
          >
            {t(it.en, it.ar)}
          </button>
        ))}
      </div>
      {familySection === 'chat' && <ParentChat />}
      {familySection === 'home' && <HomeTasksManager />}
      {familySection === 'records' && <MedicalRecordsPanel mode="staff" embedded />}
    </div>
  );

  const tab = activeTab.toLowerCase();

  return (
    <div className="max-w-md md:max-w-6xl mx-auto px-4 md:px-8 pt-3 md:pt-6" data-testid="teacher-portal">
      {tab === 'today' && <><SupervisorFeedbackCard />{renderRecordActivityTab()}</>}
      {tab === 'students' && renderStudentsTab()}
      {tab === 'notes' && renderNotesTab()}
      {tab === 'family' && renderFamilyTab()}
    </div>
  );
};
