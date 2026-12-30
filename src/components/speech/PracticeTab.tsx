import React, { useState } from 'react';
import { Mic, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SentenceBuilder } from './SentenceBuilder';
import { WeeklyQuestions } from './WeeklyQuestions';
import { ArticulationTracker } from './ArticulationTracker';
import { AudioRecorder } from './AudioRecorder';

/** Speech practice: weekly WH-questions, sentence building, articulation and audio clips. */
export const PracticeTab: React.FC = () => {
  const { language, activeChild, weeklySets, sentenceTasks, articulationLogs, audioClips } = useApp();
  const isAr = language === 'ar';
  const [section, setSection] = useState<'questions' | 'sentences' | 'articulation' | 'recordings'>('questions');
  const t = (en: string, ar: string) => (isAr ? ar : en);

  const qCount = weeklySets.filter((x) => x.childId === activeChild.id).reduce((a, s) => a + s.questions.length, 0);
  const sCount = sentenceTasks.filter((x) => x.childId === activeChild.id).length;
  const aCount = articulationLogs.filter((x) => x.childId === activeChild.id).length;
  const rCount = audioClips.filter((x) => x.childId === activeChild.id).length;

  const items = [
    { id: 'questions' as const, en: 'Weekly questions', ar: 'أسئلة الأسبوع', n: qCount },
    { id: 'sentences' as const, en: 'Sentences', ar: 'الجمل', n: sCount },
    { id: 'articulation' as const, en: 'Articulation', ar: 'النطق', n: aCount },
    { id: 'recordings' as const, en: 'Recordings', ar: 'التسجيلات', n: rCount },
  ];

  return (
    <div className="space-y-4 pb-28 animate-in fade-in" data-testid="practice-tab">
      {/* Executive Indigo Speech Practice Hero */}
      <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#4F46E5] via-[#4338CA] to-[#312E81] text-white p-5 sm:p-6 shadow-md">
        <div className="absolute -top-12 -end-12 w-40 h-40 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-semibold tracking-wide backdrop-blur-xs">
              <Sparkles className="w-3 h-3" />
              {t('Speech & Language Studio', 'استوديو النطق واللغة')}
            </span>
            <h2 className="font-heading text-[22px] sm:text-[26px] leading-tight font-extrabold tracking-tight">
              {t('Speech practice', 'تدريب النطق واللغة')}
            </h2>
            <p className="text-xs sm:text-[13px] text-indigo-100/90 leading-relaxed">
              {t(`Interactive drills, sentences, articulation and voice tips for ${activeChild.name}.`, `تدريبات تفاعلية وجمل ونطق ونصائح صوتية لـ ${activeChild.name}.`)}
            </p>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-xs flex items-center justify-center shrink-0">
            <Mic className="w-5 h-5" />
          </span>
        </div>

        <div className="relative grid grid-cols-4 gap-1.5 sm:gap-2 mt-4 pt-3.5 border-t border-white/15 text-center">
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              onClick={() => setSection(it.id)}
              className={`rounded-2xl px-1.5 py-2 transition ${section === it.id ? 'bg-white text-[#4338CA] shadow-xs' : 'bg-white/12 text-white hover:bg-white/20'}`}
            >
              <span className="font-heading font-extrabold text-base sm:text-lg leading-none tabular-nums block">{it.n}</span>
              <span className={`text-[10px] font-semibold mt-1 block truncate ${section === it.id ? 'text-[#4338CA]' : 'text-indigo-100/90'}`}>
                {t(it.en, it.ar)}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Segmented Switcher */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-2xl bg-[#EFECE5] dark:bg-[#231F3D]" role="tablist" aria-label={t('Practice area', 'مجال التدريب')}>
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={section === it.id}
            onClick={() => setSection(it.id)}
            className={`py-2 px-2 rounded-xl text-xs sm:text-[13px] font-bold transition ${section === it.id ? 'bg-white dark:bg-[#1B1833] shadow-xs text-[#4F46E5] dark:text-[#A5B4FC]' : 'text-[#5C5975] dark:text-[#A9A5C7]'}`}
          >
            {t(it.en, it.ar)}
          </button>
        ))}
      </div>

      {section === 'questions' && <WeeklyQuestions />}
      {section === 'sentences' && <SentenceBuilder />}
      {section === 'articulation' && <ArticulationTracker />}
      {section === 'recordings' && <AudioRecorder />}
    </div>
  );
};
