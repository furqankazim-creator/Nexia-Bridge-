import React from 'react';
import { Volume2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';

/** Spoken tips the therapist recorded for this family: the written tip plus a player. */
export const VoiceTipsCard: React.FC = () => {
  const { activeChild, audioClips, language } = useApp();
  const isAr = language === 'ar';
  const t = (en: string, ar: string) => (isAr ? ar : en);
  // Child speech samples never show here: only clips marked as tips for parents.
  const tips = audioClips.filter((c) => c.childId === activeChild.id && c.kind === 'tip').slice(0, 3);
  if (tips.length === 0) return null;
  return (
    <section className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-3" data-testid="voice-tips-card">
      <div className="flex items-center gap-2.5">
        <span className="w-9 h-9 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
          <Volume2 className="w-4.5 h-4.5" />
        </span>
        <div>
          <h3 className="font-heading font-bold text-[15px] sm:text-base text-[#17152B] dark:text-white leading-tight">{t('Spoken tips from your therapist', 'نصائح صوتية من المعالج')}</h3>
          <p className="text-[11px] text-[#6B6785] dark:text-[#9D99B8]">{t('Quick voice guidance for home practice', 'توجيهات صوتية سريعة للتدريب المنزلي')}</p>
        </div>
      </div>
      <div className="space-y-2.5">
        {tips.map((c) => (
          <div key={c.id} className="rounded-2xl bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EFECE5] dark:border-[#302B50] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13.5px] font-bold text-[#17152B] dark:text-white" dir="auto">{c.label}</p>
              <span className="text-[10.5px] font-semibold text-[#6B6785] dark:text-[#9D99B8] tabular-nums shrink-0">{new Date(c.at).toLocaleDateString()} · {c.durationSec}s</span>
            </div>
            {c.note && <p className="text-xs text-[#5C5975] dark:text-gray-300 whitespace-pre-line leading-relaxed" dir="auto">{c.note}</p>}
            <audio controls preload="none" src={c.data} className="w-full h-9" aria-label={c.label} />
          </div>
        ))}
      </div>
    </section>
  );
};
