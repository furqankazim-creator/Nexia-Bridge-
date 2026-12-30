import React from 'react';
import { Heart } from 'lucide-react';

const MAX = 600;

/**
 * An optional plain-words note for the family, saved with the session. The parent sees it next to the score;
 * the SOAP note and datasheet stay with the clinical team.
 */
export const FamilyNoteField: React.FC<{ value: string; onChange: (v: string) => void; isAr: boolean }> = ({ value, onChange, isAr }) => {
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const starters = isAr
    ? ['عملنا اليوم على ', 'في المنزل جرّبوا ', 'تقدّم رائع في ']
    : ['Today we worked on ', 'At home, try ', 'Great progress on '];
  return (
    <section className="bg-white dark:bg-[#1F1B3A] border border-[#E8E2D9] dark:border-[#38325E] rounded-[20px] p-4 shadow-card space-y-2" data-testid="family-note">
      <label htmlFor="family-note" className="flex items-center gap-1.5 text-sm font-bold text-[#0F2A27] dark:text-white">
        <Heart className="w-4 h-4 text-rose-500" />
        {t('Note for the family (optional)', 'ملاحظة للأسرة (اختياري)')}
      </label>
      <p className="text-[11px] text-[#5C706C]">
        {t('The parent sees this with the session score. Use plain words: what you worked on and what to practise at home. Your SOAP note stays private.',
          'يرى ولي الأمر هذه الملاحظة مع نتيجة الجلسة. اكتب بكلمات بسيطة: ما عملتم عليه وما يُتدرَّب عليه في المنزل. تبقى ملاحظة SOAP خاصة بالفريق.')}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {starters.map((s) => (
          <button key={s} type="button" onClick={() => onChange((value ? `${value.trimEnd()} ` : '') + s)} className="px-2.5 py-1 rounded-full border border-[#DCE3E1] dark:border-[#38325E] text-[11px] font-semibold text-[#0F766E] dark:text-teal-300">
            {s.trim()}…
          </button>
        ))}
      </div>
      <textarea
        id="family-note"
        value={value}
        maxLength={MAX}
        rows={3}
        dir="auto"
        onChange={(e) => onChange(e.target.value)}
        className="w-full text-sm px-3.5 py-2.5 rounded-2xl border border-[#DCE3E1] dark:border-[#38325E] bg-white dark:bg-transparent outline-none focus:border-[#0F766E]"
      />
      <p className="text-end text-[10px] text-[#9AA7A4]">{value.length}/{MAX}</p>
    </section>
  );
};
