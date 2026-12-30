import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { FUNCTION_NAME } from '../../utils/behaviorReport';

/** Parent-facing view of the child's active Behavior Intervention Plan and favourite rewards. */
export const BehaviorPlanCard: React.FC = () => {
  const { activeChild, bips, reinforcers, language } = useApp();
  const isAr = language === 'ar';
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const bip = bips.find((b) => b.childId === activeChild.id && b.status !== 'draft');
  const top = reinforcers.filter((r) => r.childId === activeChild.id).sort((a, b) => b.preference - a.preference).slice(0, 5);
  if (!bip) return null;

  const rows: [string, string, string | undefined][] = [
    ['What we are working on', 'ما نعمل عليه', bip.targetBehavior],
    ['Why it happens', 'لماذا يحدث', bip.hypothesizedFunction ? FUNCTION_NAME[bip.hypothesizedFunction] : undefined],
    ['How to help before it starts', 'كيف تساعد قبل أن يبدأ', bip.antecedentStrategies],
    ['What we teach instead', 'ما نعلّمه بدلاً منه', bip.replacementBehavior],
    ['How to respond', 'كيف تستجيب', bip.consequenceStrategies],
    ['Rewards that work', 'المكافآت المناسبة', bip.reinforcement],
    ['If things get hard', 'إذا اشتد الموقف', bip.crisisPlan],
  ];

  return (
    <section className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-3.5" data-testid="behavior-plan-card">
      <div className="flex items-center gap-2.5">
        <span className="w-9 h-9 rounded-2xl bg-teal-50 dark:bg-teal-950/50 text-[#0D9488] dark:text-teal-300 flex items-center justify-center shrink-0">
          <ShieldCheck className="w-4.5 h-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-heading font-bold text-[15px] sm:text-base text-[#17152B] dark:text-white leading-tight">{t('Behavior support plan', 'خطة دعم السلوك')}</h3>
          <p className="text-[11px] text-[#6B6785] dark:text-[#9D99B8]">v{bip.version}{bip.reviewDate ? ` · ${t('Review', 'مراجعة')} ${bip.reviewDate}` : ''}</p>
        </div>
      </div>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {rows.filter(([, , v]) => v && v.trim()).map(([en, ar, v]) => (
          <div key={en} className="rounded-2xl bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EFECE5] dark:border-[#302B50] p-3">
            <dt className="text-[10.5px] font-bold uppercase tracking-wider text-[#0D9488] dark:text-teal-300 mb-0.5">{t(en, ar)}</dt>
            <dd className="text-[13px] leading-relaxed text-[#17152B] dark:text-gray-100" dir="auto">{v}</dd>
          </div>
        ))}
      </dl>
      {top.length > 0 && (
        <div className="pt-1">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#6B6785] dark:text-[#9D99B8] mb-1.5">{t('Favourite rewards', 'المكافآت المفضلة')}</p>
          <div className="flex flex-wrap gap-1.5">
            {top.map((r) => (
              <span key={r.id} className="px-3 py-1 rounded-full text-xs bg-teal-50 dark:bg-teal-950/50 text-[#0F766E] dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/50 font-semibold" dir="auto">{r.name}</span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
