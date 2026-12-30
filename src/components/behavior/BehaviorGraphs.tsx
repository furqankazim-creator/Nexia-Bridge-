import React, { useMemo, useState } from 'react';
import type { SavedSession, Target } from '../../types';

export type MetricId = 'percentIndependent' | 'frequency' | 'ratePerMinute' | 'meanLatencySec' | 'mtsPercent' | 'partialPercent' | 'ioaPercent' | 'integrityPercent' | 'coldProbePercent' | 'accuracyPercent' | 'percentageCorrect' | 'cueIndependentPercent' | 'mlu' | 'meanDurationSec' | 'wcpm' | 'digitsPm' | 'rubricPercent' | 'aacSelections' | 'aacSpontaneousPercent' | 'errorCount' | 'taskAnalysisPercent';

export interface MetricDef { id: MetricId; en: string; ar: string; unit: string; percent: boolean }

export const BEHAVIOR_METRICS: MetricDef[] = [
  { id: 'percentIndependent', en: '% independent', ar: '% مستقل', unit: '%', percent: true },
  { id: 'frequency', en: 'Frequency', ar: 'التكرار', unit: '', percent: false },
  { id: 'ratePerMinute', en: 'Rate / min', ar: 'المعدل/دقيقة', unit: '', percent: false },
  { id: 'meanLatencySec', en: 'Latency (s)', ar: 'الكمون (ث)', unit: 's', percent: false },
  { id: 'mtsPercent', en: 'MTS %', ar: 'MTS %', unit: '%', percent: true },
  { id: 'partialPercent', en: 'Partial interval %', ar: 'الفاصل الجزئي %', unit: '%', percent: true },
  { id: 'ioaPercent', en: 'IOA %', ar: 'IOA %', unit: '%', percent: true },
  { id: 'integrityPercent', en: 'Integrity %', ar: 'سلامة التنفيذ %', unit: '%', percent: true },
];

interface Props {
  isAr: boolean;
  targets: Target[];
  sessions: SavedSession[]; // this child's sessions for this discipline
  onReport: () => void;
  metrics?: MetricDef[];
}

const W = 320, H = 170, L = 38, R = 12, T = 14, B = 26;

export const BehaviorGraphs: React.FC<Props> = ({ isAr, targets, sessions, onReport, metrics = BEHAVIOR_METRICS }) => {
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const [targetId, setTargetId] = useState(targets[0]?.id ?? '');
  const [metric, setMetric] = useState<MetricId>(metrics[0].id);
  const target = targets.find((x) => x.id === targetId) ?? targets[0];
  const m = metrics.find((x) => x.id === metric) ?? metrics[0];

  // Datasheet saves only: a SOAP-note save repeats the same numbers and would double every point.
  const own = useMemo(
    () => sessions.filter((s) => s.targetId === target?.id && !s.notes.startsWith('[SOAP NOTE]')).sort((a, b) => a.savedAt.localeCompare(b.savedAt)),
    [sessions, target?.id]
  );

  const points = useMemo(
    () => own.map((s) => ({ v: s.summary[metric] as number | null, at: s.savedAt })).filter((p): p is { v: number; at: string } => p.v !== null && p.v !== undefined).slice(-20),
    [own, metric]
  );

  const baselineVal = metric === metrics.find((x) => x.percent)?.id && target?.baseline != null ? target.baseline : null;
  const series = baselineVal !== null ? [{ v: baselineVal, at: '', baseline: true }, ...points.map((p) => ({ ...p, baseline: false }))] : points.map((p) => ({ ...p, baseline: false }));
  const maxY = m.percent ? 100 : Math.max(1, ...series.map((p) => p.v)) * 1.15;
  const x = (i: number) => L + (series.length <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (series.length - 1));
  const y = (v: number) => T + (1 - v / maxY) * (H - T - B);
  const ticks = m.percent ? [0, 25, 50, 75, 100] : [0, 0.5, 1].map((f) => Math.round(maxY * f * 10) / 10);
  const criterion = metric === 'percentIndependent' && target ? target.criterionThreshold : null;

  const promptCounts = useMemo(() => {
    const c: Record<string, number> = {};
    own.forEach((s) => { const p = s.data.promptLevel; if (p) c[p] = (c[p] || 0) + 1; });
    return c;
  }, [own]);
  const promptMax = Math.max(1, ...Object.values(promptCounts));

  const first = series[0]?.v, last = series[series.length - 1]?.v;
  const delta = series.length >= 2 ? Math.round((last - first) * 10) / 10 : null;
  const betterIsLower = metric === 'meanLatencySec';

  return (
    <div className="space-y-4 pb-28 animate-in fade-in">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-[24px] sm:text-[26px] leading-tight font-extrabold text-[#17152B] dark:text-white tracking-tight">{t('Clinical graphs', 'الرسوم البيانية')}</h2>
          <p className="text-xs sm:text-sm text-[#6B6785] dark:text-[#9D99B8] mt-1">{t('Trend analytics built from saved datasheets.', 'تحليلات التقدم المبنية من أوراق البيانات المحفوظة.')}</p>
        </div>
        <button onClick={onReport} className="px-3.5 py-2 rounded-2xl bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] text-xs font-bold text-[#4F46E5] dark:text-[#A5B4FC] hover:border-[#4F46E5]/50 shrink-0 shadow-xs">{t('Report', 'تقرير')}</button>
      </div>

      {targets.length === 0 ? (
        <section className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-6 text-center text-sm text-[#6B6785] shadow-card">{t('Add a target first (Targets tab).', 'أضف هدفاً أولاً (تبويب الأهداف).')}</section>
      ) : (
        <>
          <label className="block">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B6785] dark:text-[#9D99B8] block mb-1.5">{t('Target', 'الهدف')}</span>
            <select value={target?.id} onChange={(e) => setTargetId(e.target.value)} className="w-full text-sm font-medium px-3.5 py-2.5 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] bg-white dark:bg-[#1B1833] text-[#17152B] dark:text-white shadow-xs outline-none focus:border-[#4F46E5]/50">
              {targets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5" role="tablist" aria-label={t('Metric', 'المقياس')}>
            {metrics.map((x) => (
              <button key={x.id} role="tab" aria-selected={metric === x.id} onClick={() => setMetric(x.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap border transition ${metric === x.id ? 'bg-[#4F46E5] border-[#4F46E5] text-white font-semibold shadow-xs' : 'bg-white dark:bg-[#1B1833] border-[#EAE5DC] dark:border-[#2E294D] text-[#5C5975] dark:text-[#A9A5C7]'}`}>
                {t(x.en, x.ar)}
              </button>
            ))}
          </div>

          {/* 3-Metric Clinical Trend Strip */}
          {series.length > 0 && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] p-3 shadow-card">
                <span className="font-heading font-extrabold text-xl text-[#4F46E5] dark:text-[#A5B4FC] tabular-nums block">
                  {Math.round(last * 10) / 10}{m.unit}
                </span>
                <span className="text-[10.5px] font-semibold text-[#6B6785] dark:text-[#9D99B8] mt-0.5 block">{t('Latest', 'الأحدث')}</span>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] p-3 shadow-card">
                <span className={`font-heading font-extrabold text-xl tabular-nums block ${delta === null ? 'text-[#6B6785]' : (betterIsLower ? delta <= 0 : delta >= 0) ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400'}`}>
                  {delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta}${m.unit}`}
                </span>
                <span className="text-[10.5px] font-semibold text-[#6B6785] dark:text-[#9D99B8] mt-0.5 block">{t('Trend', 'التغير')}</span>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] p-3 shadow-card">
                <span className="font-heading font-extrabold text-xl text-[#17152B] dark:text-white tabular-nums block">
                  {points.length}
                </span>
                <span className="text-[10.5px] font-semibold text-[#6B6785] dark:text-[#9D99B8] mt-0.5 block">{t('Sessions', 'الجلسات')}</span>
              </div>
            </div>
          )}

          <section className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-heading font-bold text-sm text-[#17152B] dark:text-white truncate">{target?.name} · {t(m.en, m.ar)}</h3>
              {criterion !== null && <span className="px-2.5 py-0.5 rounded-full bg-[#EEF2FF] dark:bg-[#272252] text-[11px] font-bold text-[#4F46E5] dark:text-[#A5B4FC] shrink-0 tabular-nums">{t('Criterion', 'المعيار')}: {criterion}%</span>}
            </div>

            {series.length === 0 ? (
              <p className="text-sm text-[#6B6785] dark:text-[#9D99B8] py-8 text-center">{t('No saved data for this measure yet. Save a datasheet that records it.', 'لا توجد بيانات محفوظة لهذا المقياس بعد. احفظ ورقة بيانات تسجله.')}</p>
            ) : (
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible" role="img" aria-label={`${target?.name} ${m.en}`}>
                <defs>
                  <linearGradient id="nexiaGraphArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.01" />
                  </linearGradient>
                </defs>
                {ticks.map((tv) => (
                  <g key={tv}>
                    <line x1={L} x2={W - R} y1={y(tv)} y2={y(tv)} stroke="#EAE5DC" strokeDasharray="3 3" />
                    <text x={L - 6} y={y(tv) + 3} fontSize="9" fill="#75718F" textAnchor="end">{tv}{m.percent ? '%' : ''}</text>
                  </g>
                ))}
                <line x1={L} x2={L} y1={T} y2={H - B} stroke="#CBD5E1" />
                <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#CBD5E1" />
                {criterion !== null && (
                  <>
                    <line x1={L} x2={W - R} y1={y(criterion)} y2={y(criterion)} stroke="#F43F5E" strokeWidth="1.75" strokeDasharray="4 4" />
                    <text x={W - R} y={y(criterion) - 4} fontSize="9" fill="#F43F5E" fontWeight="bold" textAnchor="end">{criterion}%</text>
                  </>
                )}
                {baselineVal !== null && series.length > 1 && (
                  <>
                    <line x1={(x(0) + x(1)) / 2} x2={(x(0) + x(1)) / 2} y1={T} y2={H - B} stroke="#94A3B8" strokeWidth="1.25" strokeDasharray="2 2" />
                    <text x={(x(0) + x(1)) / 2 - 4} y={T + 8} fontSize="9" fill="#6B6785" textAnchor="end">{t('Baseline', 'الخط القاعدي')}</text>
                    <text x={(x(0) + x(1)) / 2 + 4} y={T + 8} fontSize="9" fill="#4F46E5" fontWeight="bold">{t('Treatment', 'العلاج')}</text>
                  </>
                )}
                {(() => {
                  const treat = series.filter((p) => !p.baseline);
                  if (treat.length >= 2) {
                    const pts = treat.map((p) => { const i = series.indexOf(p); return `${x(i)},${y(p.v)}`; });
                    const firstI = series.indexOf(treat[0]);
                    const lastI = series.indexOf(treat[treat.length - 1]);
                    return <polygon fill="url(#nexiaGraphArea)" points={`${x(firstI)},${H - B} ${pts.join(' ')} ${x(lastI)},${H - B}`} />;
                  }
                  return null;
                })()}
                <polyline fill="none" stroke="#4F46E5" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={series.filter((p) => !p.baseline).map((p) => { const i = series.indexOf(p); return `${x(i)},${y(p.v)}`; }).join(' ')} />
                {series.map((p, i) => (
                  <g key={i}>
                    <circle cx={x(i)} cy={y(p.v)} r="4.5" fill={p.baseline ? '#94A3B8' : '#4F46E5'} stroke="#fff" strokeWidth="2" />
                    {series.length <= 10 && <text x={x(i)} y={y(p.v) - 8} fontSize="9" fontWeight="bold" fill="#17152B" textAnchor="middle">{Math.round(p.v * 10) / 10}</text>}
                  </g>
                ))}
                {series.map((p, i) => (series.length <= 10 || i % Math.ceil(series.length / 8) === 0) && (
                  <text key={`l${i}`} x={x(i)} y={H - 10} fontSize="8" fill="#75718F" textAnchor="middle">
                    {p.baseline ? 'BL' : p.at ? new Date(p.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''}
                  </text>
                ))}
              </svg>
            )}

            <div className="flex items-center justify-between text-xs text-[#6B6785] dark:text-[#9D99B8] pt-2 border-t border-[#EFECE5] dark:border-[#2B2648]">
              <span>{points.length} {t('saved sessions', 'جلسات محفوظة')}</span>
              {delta !== null && (
                <span className={`font-bold tabular-nums ${(betterIsLower ? delta <= 0 : delta >= 0) ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400'}`}>
                  {delta > 0 ? '+' : ''}{delta}{m.unit} {t('since first point', 'منذ أول نقطة')}
                </span>
              )}
            </div>
          </section>

          <section className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-2.5">
            <h3 className="font-heading font-bold text-sm text-[#17152B] dark:text-white">{t('Prompt level used per session', 'مستوى التلقين المستخدم في كل جلسة')}</h3>
            {Object.keys(promptCounts).length === 0 && <p className="text-xs text-[#6B6785] dark:text-[#9D99B8]">{t('No sessions saved yet.', 'لا توجد جلسات محفوظة بعد.')}</p>}
            {Object.entries(promptCounts).map(([k, v]) => (
              <div key={k} className="flex items-center gap-2.5 text-xs">
                <span className="w-28 shrink-0 font-medium text-[#17152B] dark:text-gray-200 truncate">{k}</span>
                <div className="flex-1 h-2.5 rounded-full bg-[#F0ECE4] dark:bg-[#2B2648] overflow-hidden"><div className="h-full bg-gradient-to-r from-[#4F46E5] to-teal-500 rounded-full" style={{ width: `${(v / promptMax) * 100}%` }} /></div>
                <b className="w-6 text-end tabular-nums text-[#4F46E5] dark:text-[#A5B4FC]">{v}</b>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
};
