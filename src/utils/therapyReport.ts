import type { SavedSession, Target } from '../types';

export interface TherapyReportInput {
  heading: string; // e.g. "SPEECH & LANGUAGE SESSION REPORT"
  goalsHeading: string; // e.g. "SPEECH GOALS"
  childName: string;
  age?: number;
  therapist: string;
  targetName: string;
  summary: SavedSession['summary'];
  /** Extra sections (already formatted, one string each), e.g. weekly questions. */
  extra: string[];
  goals: Target[];
}

/** One line per measure that was actually recorded; unrecorded measures are left out. */
/** True when the datasheet holds a real figure. "0 trials scored" or a count of zero with no timer is not a result. */
export const hasRecordedData = (s: SavedSession['summary']): boolean =>
  summaryLines({
    ...s,
    percentIndependent: s.scoredTrials > 0 ? s.percentIndependent : null,
    frequency: s.frequency ? s.frequency : null,
    ratePerMinute: s.ratePerMinute ? s.ratePerMinute : null,
    meanDurationSec: s.meanDurationSec ? s.meanDurationSec : null,
  }).length > 0;

const LINE_AR = (s: SavedSession['summary']): string[] => {
  const out: string[] = [];
  if (s.percentIndependent !== null) out.push(`باستقلالية: ${s.percentIndependent}% (${s.scoredTrials} محاولات)`);
  if (s.taskAnalysisPercent != null) out.push(`تحليل المهمة: ${s.taskAnalysisPercent}% من الخطوات باستقلالية`);
  if (s.drillPercent != null) out.push(`تدريب أسئلة الاستفهام: ${s.drillPercent}% باستقلالية`);
  if (s.cueIndependentPercent != null) out.push(`محاولات بلا تلميح: ${s.cueIndependentPercent}%`);
  if (s.meanLatencySec !== null) out.push(`زمن الاستجابة: ${s.meanLatencySec} ثانية في المتوسط`);
  if (s.coldProbePercent != null) out.push(`الاختبار البارد: ${s.coldProbePercent}%`);
  if (s.accuracyPercent != null) out.push(`الدقة: ${s.accuracyPercent}%`);
  if (s.percentageCorrect != null) out.push(`نسبة الصحيح: ${s.percentageCorrect}%`);
  if (s.mlu != null) out.push(`متوسط طول العبارة: ${s.mlu} وحدة صرفية`);
  if (s.aacSelections != null) out.push(`اختيارات التواصل البديل: ${s.aacSelections}${s.aacSpontaneousPercent != null ? ` (${s.aacSpontaneousPercent}% تلقائية)` : ''}`);
  if (s.wcpm != null) out.push(`كلمات صحيحة في الدقيقة: ${s.wcpm}`);
  if (s.digitsPm != null) out.push(`أرقام صحيحة في الدقيقة: ${s.digitsPm}`);
  if (s.rubricPercent != null) out.push(`معيار الكتابة: ${s.rubricPercent}%`);
  if (s.errorCount != null) out.push(`الأخطاء المسجلة: ${s.errorCount}`);
  if (s.meanDurationSec !== null) out.push(`متوسط المدة: ${s.meanDurationSec} ثانية`);
  if (s.frequency !== null) out.push(`التكرار: ${s.frequency}`);
  if (s.ratePerMinute !== null) out.push(`المعدل: ${s.ratePerMinute} في الدقيقة`);
  if (s.partialPercent !== null) out.push(`الفترة الجزئية: ${s.partialPercent}%`);
  if (s.wholePercent !== null) out.push(`الفترة الكاملة: ${s.wholePercent}%`);
  if (s.mtsPercent !== null) out.push(`المطابقة للنموذج: ${s.mtsPercent}%`);
  if (s.ioaPercent !== null) out.push(`اتفاق الملاحظين: ${s.ioaPercent}%`);
  if (s.integrityPercent !== null) out.push(`سلامة التطبيق: ${s.integrityPercent}%`);
  return out;
};

export const summaryLines = (s: SavedSession['summary'], arabic = false): string[] => {
  if (arabic) return LINE_AR(s);
  const out: string[] = [];
  if (s.percentIndependent !== null) out.push(`Independent: ${s.percentIndependent}% (${s.scoredTrials} trials)`);
  if (s.taskAnalysisPercent != null) out.push(`Task analysis: ${s.taskAnalysisPercent}% of steps independent`);
  if (s.drillPercent != null) out.push(`WH-question drill: ${s.drillPercent}% independent`);
  if (s.cueIndependentPercent != null) out.push(`Trials with no cue: ${s.cueIndependentPercent}%`);
  if (s.meanLatencySec !== null) out.push(`Response latency: ${s.meanLatencySec}s average`);
  if (s.coldProbePercent != null) out.push(`Cold probe: ${s.coldProbePercent}%`);
  if (s.accuracyPercent != null) out.push(`Accuracy: ${s.accuracyPercent}%`);
  if (s.percentageCorrect != null) out.push(`Percent correct: ${s.percentageCorrect}%`);
  if (s.mlu != null) out.push(`MLU: ${s.mlu} morphemes`);
  if (s.aacSelections != null) out.push(`AAC core selections: ${s.aacSelections}${s.aacSpontaneousPercent != null ? ` (${s.aacSpontaneousPercent}% spontaneous)` : ''}`);
  if (s.wcpm != null) out.push(`Words correct per minute: ${s.wcpm}`);
  if (s.digitsPm != null) out.push(`Digits correct per minute: ${s.digitsPm}`);
  if (s.rubricPercent != null) out.push(`Writing rubric: ${s.rubricPercent}%`);
  if (s.errorCount != null) out.push(`Errors tallied: ${s.errorCount}`);
  if (s.meanDurationSec !== null) out.push(`Mean duration: ${s.meanDurationSec}s`);
  if (s.frequency !== null) out.push(`Frequency: ${s.frequency}`);
  if (s.ratePerMinute !== null) out.push(`Rate: ${s.ratePerMinute}/min`);
  if (s.partialPercent !== null) out.push(`Partial interval: ${s.partialPercent}%`);
  if (s.wholePercent !== null) out.push(`Whole interval: ${s.wholePercent}%`);
  if (s.mtsPercent !== null) out.push(`MTS: ${s.mtsPercent}%`);
  if (s.ioaPercent !== null) out.push(`IOA: ${s.ioaPercent}%`);
  if (s.integrityPercent !== null) out.push(`Treatment integrity: ${s.integrityPercent}%`);
  return out;
};

const STATUS_AR: Record<string, string> = { baseline: 'خط الأساس', teaching: 'قيد التعليم', generalizing: 'تعميم', maintenance: 'صيانة', mastered: 'متقن' };

export const therapyReportText = (r: TherapyReportInput, arabic = false): string => {
  const parts: string[] = arabic ? [
    `${r.heading} — ${r.childName}${r.age ? ` (${r.age} سنة)` : ''}`,
    `الأخصائي: ${r.therapist}`,
    `الهدف: ${r.targetName}`,
  ] : [
    `${r.heading} — ${r.childName}${r.age ? ` (${r.age} yrs)` : ''}`,
    `Therapist: ${r.therapist}`,
    `Goal: ${r.targetName}`,
  ];
  const lines = summaryLines(r.summary, arabic);
  parts.push('', arabic ? 'هذه الجلسة' : 'THIS SESSION', ...(lines.length ? lines.map((l) => `• ${l}`) : [arabic ? '• لم تُسجَّل قياسات بعد.' : '• No measures recorded yet.']));
  for (const section of r.extra) if (section.trim()) parts.push('', section);
  if (r.goals.length) {
    parts.push('', r.goalsHeading);
    for (const g of r.goals) parts.push(arabic ? `• ${g.name}: ${g.currentPerformance}% (المعيار ${g.masteryCriterion}) — ${STATUS_AR[g.status] ?? g.status}` : `• ${g.name}: ${g.currentPerformance}% (criterion ${g.masteryCriterion}) — ${g.status}`);
  }
  return parts.join('\n');
};
