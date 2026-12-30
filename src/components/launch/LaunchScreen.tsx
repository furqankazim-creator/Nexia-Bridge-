import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { RoleType } from '../../types';
import { 
  ChevronRight, 
  Sparkles, 
  Heart, 
  Activity, 
  BookOpen, 
  ShieldCheck, 
  Check, 
  ArrowLeft,
  Lock,
  Crown,
  Building2,
  ClipboardCheck
} from 'lucide-react';

interface LaunchProps {
  /** Real system: a role card leads to that role's sign-in page instead of opening a practice portal. */
  onChoose?: (r: RoleType, adminKind?: 'super' | 'centre') => void;
  onSignIn?: () => void;
  onCreate?: () => void;
  /** Practice version: no account creation. */
  demo?: boolean;
}

export const LaunchScreen: React.FC<LaunchProps> = ({ onChoose, onSignIn, onCreate, demo }) => {
  const { setRole, language, toggleLanguage, darkMode, toggleDarkMode } = useApp();
  const [subPicker, setSubPicker] = useState<'therapist' | 'teacher' | 'supervisor_admin' | null>(null);

  const isAr = language === 'ar';

  const selectRole = (r: RoleType, adminKind?: 'super' | 'centre') => (onChoose ? onChoose(r, adminKind) : setRole(r));

  return (
    <div className="min-h-full bg-[#FBF7F2] dark:bg-[#14122B] flex flex-col justify-between px-4 pt-3 pb-6 sm:p-6 md:p-10 max-w-md md:max-w-5xl w-full mx-auto relative overflow-hidden transition-colors">
      {/* Decorative background warmth */}
      <div className="absolute top-0 right-0 w-72 h-72 bg-indigo-200/20 dark:bg-indigo-900/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20"></div>
      <div className="absolute bottom-10 left-0 w-72 h-72 bg-[#FFE4DF]/30 dark:bg-rose-900/10 rounded-full blur-3xl pointer-events-none -ml-20"></div>

      {/* Main Top Header and Brand */}
      <div className="relative z-10">
        {/* Unified Compact Top Navbar: Brand + Language + Theme */}
        <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-[#E8E2D9]/80 dark:border-[#2E294D]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-[#4F46E5] to-[#6366F1] flex items-center justify-center shadow-sm text-white shrink-0">
              <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5 stroke-current stroke-2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 17C6 11 10 8 12 8C14 8 18 11 21 17M12 8V20M6 14C8 12 10 11 12 11C14 11 16 12 18 14" />
              </svg>
            </div>
            <span className="font-heading text-[18px] sm:text-xl font-extrabold tracking-tight text-[#17152B] dark:text-white truncate">
              {isAr ? 'نيكسيا بريدج' : 'Nexia Bridge'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={toggleLanguage}
              className="h-8 px-3 rounded-full bg-white dark:bg-[#1F1B3A] border border-[#E8E2D9] dark:border-[#38325E] text-xs font-bold text-[#17152B] dark:text-white active:scale-95 transition"
            >
              {language === 'en' ? 'العربية' : 'EN'}
            </button>
            <button
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Light mode' : 'Dark mode'}
              className="w-8 h-8 rounded-full bg-white dark:bg-[#1F1B3A] border border-[#E8E2D9] dark:border-[#38325E] text-xs flex items-center justify-center active:scale-95 transition"
            >
              {darkMode ? '☀️' : '🌙'}
            </button>
          </div>
        </div>

        {/* Quick 1-Tap Portal Preview Bar (practice version only) */}
        {!onChoose && (
        <div className="mb-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6785] dark:text-[#8E8AAB] mb-1.5">
            Instant Preview Portal:
          </p>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {[
              { id: 'parent', label: 'Parent', color: 'bg-rose-50 text-rose-700 border-rose-200' },
              { id: 'behavior', label: 'Behavior (ABA)', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
              { id: 'speech', label: 'Speech (SLP)', color: 'bg-sky-50 text-sky-700 border-sky-200' },
              { id: 'ot', label: 'OT', color: 'bg-amber-50 text-amber-700 border-amber-200' },
              { id: 'teacher', label: 'Teacher', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
              { id: 'supervisor', label: 'Supervisor', color: 'bg-slate-50 text-slate-700 border-slate-200' },
              { id: 'admin', label: 'Admin', color: 'bg-gray-100 text-gray-800 border-gray-300' },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => selectRole(p.id as RoleType)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap shadow-xs hover:scale-105 transition ${p.color}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        )}

        {/* Headline & Subline */}
        <h1 className="font-heading text-[24px] sm:text-[32px] md:text-4xl font-extrabold text-[#17152B] dark:text-white leading-[1.18] tracking-tight mb-1.5">
          {isAr ? (
            <>طفل واحد. فريق واحد.<br /><span className="text-[#4F46E5] dark:text-[#818CF8]">رؤية واحدة مشتركة.</span></>
          ) : (
            <>One child. One team.<br /><span className="text-[#4F46E5] dark:text-[#818CF8]">One shared picture.</span></>
          )}
        </h1>

        <p className="text-[13px] sm:text-base text-[#6B6785] dark:text-[#A5A0C2] leading-relaxed mb-4 sm:mb-7">
          {isAr
            ? 'التقييم، العلاج التأهيلي، المدرسة وتقدم المنزل، معاً في مكان واحد آمن.'
            : 'Assessment, therapy, school and home progress, together in one place.'}
        </p>

        {/* Role Selection section */}
        {subPicker === null ? (
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#6B6785] dark:text-[#8E8AAB] mb-2.5">
              {isAr ? 'أنا...' : 'I am a…'}
            </p>

            <div className="space-y-2.5 md:space-y-0 md:grid md:grid-cols-2 md:gap-3.5">
              {/* Parent or caregiver */}
              <button
                onClick={() => selectRole('parent')}
                className="w-full bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] hover:border-[#FF6B57] dark:hover:border-[#FF6B57] p-3 sm:p-4 rounded-[20px] flex items-center justify-between text-left rtl:text-right shadow-card active:scale-[0.99] transition group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#FFE4DF] dark:bg-rose-950/60 flex items-center justify-center text-[#FF6B57] shrink-0">
                    <Heart className="w-4.5 h-4.5 fill-current" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-heading font-bold text-[14.5px] sm:text-base text-[#17152B] dark:text-white group-hover:text-[#FF6B57] transition truncate">
                      {isAr ? 'ولي أمر أو مقدم رعاية' : 'Parent or caregiver'}
                    </h3>
                    <p className="text-[11.5px] sm:text-xs text-[#6B6785] dark:text-[#9D99B8] truncate">
                      {isAr ? 'متابعة تقدم طفلك والتطبيق المنزلي' : "View today's progress & home practice"}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4.5 h-4.5 text-[#8E8AAB] shrink-0 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition" />
              </button>

              {/* Therapist */}
              <button
                onClick={() => setSubPicker('therapist')}
                className="w-full bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] hover:border-[#4F46E5] dark:hover:border-[#4F46E5] p-3 sm:p-4 rounded-[20px] flex items-center justify-between text-left rtl:text-right shadow-card active:scale-[0.99] transition group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#EEF2FF] dark:bg-indigo-950/60 flex items-center justify-center text-[#4F46E5] dark:text-[#A5B4FC] shrink-0">
                    <Activity className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-heading font-bold text-[14.5px] sm:text-base text-[#17152B] dark:text-white group-hover:text-[#4F46E5] transition truncate">
                      {isAr ? 'أخصائي تأهيل' : 'Therapist'}
                    </h3>
                    <p className="text-[11.5px] sm:text-xs text-[#6B6785] dark:text-[#9D99B8] truncate">
                      {isAr ? 'سلوك، نطق وتخاطب، أو علاج وظيفي' : 'Behavior (ABA), Speech (SLP), or OT'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4.5 h-4.5 text-[#8E8AAB] shrink-0 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition" />
              </button>

              {/* Teacher */}
              <button
                onClick={() => setSubPicker('teacher')}
                className="w-full bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] hover:border-[#10B981] dark:hover:border-[#10B981] p-3 sm:p-4 rounded-[20px] flex items-center justify-between text-left rtl:text-right shadow-card active:scale-[0.99] transition group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#D1FAE5] dark:bg-emerald-950/60 flex items-center justify-center text-[#10B981] shrink-0">
                    <BookOpen className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-heading font-bold text-[14.5px] sm:text-base text-[#17152B] dark:text-white group-hover:text-[#10B981] transition truncate">
                      {isAr ? 'معلم' : 'Teacher'}
                    </h3>
                    <p className="text-[11.5px] sm:text-xs text-[#6B6785] dark:text-[#9D99B8] truncate">
                      {isAr ? 'معلم الفصل أو التربية الخاصة' : 'General classroom or Remedial teacher'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4.5 h-4.5 text-[#8E8AAB] shrink-0 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition" />
              </button>

              {/* Supervisor or admin */}
              <button
                onClick={() => setSubPicker('supervisor_admin')}
                className="w-full bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] hover:border-[#6366F1] dark:hover:border-[#818CF8] p-3 sm:p-4 rounded-[20px] flex items-center justify-between text-left rtl:text-right shadow-card active:scale-[0.99] transition group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#F1F5F9] dark:bg-slate-800/80 flex items-center justify-center text-[#334155] dark:text-slate-200 shrink-0">
                    <ShieldCheck className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-heading font-bold text-[14.5px] sm:text-base text-[#17152B] dark:text-white group-hover:text-[#4F46E5] transition truncate">
                      {isAr ? 'إدارة أو إشراف' : 'Admin or supervisor'}
                    </h3>
                    <p className="text-[11.5px] sm:text-xs text-[#6B6785] dark:text-[#9D99B8] truncate">
                      {isAr ? 'المدير العام، مدير المركز أو المشرف' : 'Super Admin, Centre Admin or Supervisor'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4.5 h-4.5 text-[#8E8AAB] shrink-0 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition" />
              </button>
            </div>
          </div>
        ) : (
          /* Sub-discipline Pickers */
          <div className="animate-in fade-in slide-in-from-right-4">
            <button
              onClick={() => setSubPicker(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] mb-4 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
              <span>{isAr ? 'رجوع للاختيار الرئيسي' : 'Back to role selection'}</span>
            </button>

            {subPicker === 'therapist' && (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-[#6B6785] dark:text-[#8E8AAB] mb-2">
                  {isAr ? 'اختر تخصصك العلاجي:' : 'Select your therapy discipline:'}
                </p>
                <button
                  onClick={() => selectRole('behavior')}
                  className="w-full bg-white dark:bg-[#1F1B3A] border-2 border-indigo-200 dark:border-indigo-900/60 p-4 rounded-2xl flex items-center justify-between text-left rtl:text-right shadow-card hover:border-[#4F46E5] transition"
                >
                  <div>
                    <h3 className="font-heading font-semibold text-[#1F1B3A] dark:text-white">
                      {isAr ? 'أخصائي سلوك (ABA)' : 'Behavior Therapist (ABA / BCBA)'}
                    </h3>
                    <p className="text-xs text-[#6B6785] dark:text-[#8E8AAB]">
                      {isAr ? 'بيانات DTT، التلقين، القياس المستمر وABC' : 'DTT, prompt levels, continuous measures & ABC'}
                    </p>
                  </div>
                  <div className="w-3 h-3 rounded-full bg-[#4F46E5]"></div>
                </button>

                <button
                  onClick={() => selectRole('speech')}
                  className="w-full bg-white dark:bg-[#1F1B3A] border-2 border-sky-200 dark:border-sky-900/60 p-4 rounded-2xl flex items-center justify-between text-left rtl:text-right shadow-card hover:border-sky-500 transition"
                >
                  <div>
                    <h3 className="font-heading font-semibold text-[#1F1B3A] dark:text-white">
                      {isAr ? 'أخصائي نطق وتخاطب (SLP)' : 'Speech-Language Pathologist (SLP)'}
                    </h3>
                    <p className="text-xs text-[#6B6785] dark:text-[#8E8AAB]">
                      {isAr ? 'أسئلة WH، مهارات AAC، وتوسيع اللغة' : 'WH questions, AAC boards, MLU & vocal accuracy'}
                    </p>
                  </div>
                  <div className="w-3 h-3 rounded-full bg-[#0EA5E9]"></div>
                </button>

                <button
                  onClick={() => selectRole('ot')}
                  className="w-full bg-white dark:bg-[#1F1B3A] border-2 border-amber-200 dark:border-amber-900/60 p-4 rounded-2xl flex items-center justify-between text-left rtl:text-right shadow-card hover:border-amber-500 transition"
                >
                  <div>
                    <h3 className="font-heading font-semibold text-[#1F1B3A] dark:text-white">
                      {isAr ? 'أخصائي علاج وظيفي (OT)' : 'Occupational Therapist (OT)'}
                    </h3>
                    <p className="text-xs text-[#6B6785] dark:text-[#8E8AAB]">
                      {isAr ? 'المهارات الدقيقة، ارتداء الملابس والحمية الحسية' : 'Fine motor checklists, dressing & sensory diets'}
                    </p>
                  </div>
                  <div className="w-3 h-3 rounded-full bg-[#F59E0B]"></div>
                </button>
              </div>
            )}

            {subPicker === 'teacher' && (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-[#6B6785] dark:text-[#8E8AAB] mb-2">
                  {isAr ? 'اختر دورك التعليمي:' : 'Select your teaching role:'}
                </p>
                <button
                  onClick={() => selectRole('teacher')}
                  className="w-full bg-white dark:bg-[#1F1B3A] border-2 border-emerald-200 dark:border-emerald-900/60 p-4 rounded-2xl flex items-center justify-between text-left rtl:text-right shadow-card hover:border-emerald-500 transition"
                >
                  <div>
                    <h3 className="font-heading font-semibold text-[#1F1B3A] dark:text-white">
                      {isAr ? 'معلم الفصل العام' : 'General Classroom Teacher'}
                    </h3>
                    <p className="text-xs text-[#6B6785] dark:text-[#8E8AAB]">
                      {isAr ? 'توثيق الأنشطة الصيفية بـ 4 نقرات سهلة' : 'Quick 4-tap activity recording without jargon'}
                    </p>
                  </div>
                  <div className="w-3 h-3 rounded-full bg-[#10B981]"></div>
                </button>

                <button
                  onClick={() => selectRole('remedial')}
                  className="w-full bg-white dark:bg-[#1F1B3A] border-2 border-purple-200 dark:border-purple-900/60 p-4 rounded-2xl flex items-center justify-between text-left rtl:text-right shadow-card hover:border-purple-500 transition"
                >
                  <div>
                    <h3 className="font-heading font-semibold text-[#1F1B3A] dark:text-white">
                      {isAr ? 'معلم تربية خاصة / معالجة صعوبات' : 'Remedial & Special Ed Specialist'}
                    </h3>
                    <p className="text-xs text-[#6B6785] dark:text-[#8E8AAB]">
                      {isAr ? 'الكلمات بالدقيقة، تدريس صريح وبنك خطط IEP' : 'WCPM reading fluency, explicit instruction & IEP'}
                    </p>
                  </div>
                  <div className="w-3 h-3 rounded-full bg-[#7C3AED]"></div>
                </button>
              </div>
            )}

            {subPicker === 'supervisor_admin' && (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-[#6B6785] dark:text-[#8E8AAB] mb-2">
                  {isAr ? 'اختر دورك:' : 'Select your role:'}
                </p>
                {([
                  { key: 'super', role: 'admin', kind: 'super', Icon: Crown, tone: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-200', title: isAr ? 'المدير العام' : 'Super Admin', text: isAr ? 'المالك: جميع المراكز والكادر والفوترة والإعدادات' : 'The owner: all centres, staff, billing and settings' },
                  // The practice version has one organisation-wide administrator only.
                  ...(demo ? [] : [{ key: 'centre', role: 'admin', kind: 'centre', Icon: Building2, tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-200', title: isAr ? 'مدير المركز' : 'Centre Admin', text: isAr ? 'كادر مركزك وأطفاله وفواتيره' : 'Your centre’s staff, children and invoices' }]),
                  { key: 'supervisor', role: 'supervisor', kind: undefined, Icon: ClipboardCheck, tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200', title: isAr ? 'المشرف الإكلينيكي' : 'Supervisor', text: isAr ? 'اعتماد الأهداف ومراجعة الجلسات ومتابعة الأخصائيين' : 'Approve goals, review sessions and observe therapists' },
                ] as const).map(({ key, role: picked, kind, Icon, tone, title, text }) => (
                  <button
                    key={key}
                    data-testid={`role-${key}`}
                    onClick={() => selectRole(picked as RoleType, kind as 'super' | 'centre' | undefined)}
                    className="w-full bg-white dark:bg-[#1F1B3A] border-2 border-[#E8E2D9] dark:border-[#38325E] p-4 rounded-2xl flex items-center gap-3 text-left rtl:text-right shadow-card hover:border-[#4F46E5] hover:shadow-warm transition"
                  >
                    <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="w-5 h-5" aria-hidden="true" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-heading font-semibold text-[#1F1B3A] dark:text-white">{title}</span>
                      <span className="block text-xs text-[#6B6785] dark:text-[#8E8AAB]">{text}</span>
                    </span>
                    <ChevronRight className="w-5 h-5 shrink-0 text-[#6B6785] rtl:rotate-180" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Action Buttons & Consent Privacy Banner */}
      <div className="pt-4 relative z-10 space-y-3">
        {/* Sign In & Create Account */}
        <div className="grid grid-cols-1 gap-2">
          <button
            onClick={() => (onSignIn ? onSignIn() : selectRole('parent'))}
            className="w-full py-3 px-6 rounded-2xl bg-gradient-to-tr from-[#4F46E5] to-[#6366F1] hover:from-[#4338CA] hover:to-[#4F46E5] text-white font-heading font-bold text-sm sm:text-base shadow-sm active:scale-[0.99] transition flex items-center justify-center gap-2"
          >
            <span>{isAr ? 'تسجيل الدخول السريع' : 'Sign in'}</span>
          </button>

          {(!onChoose || onCreate) && <button
            onClick={() => (onCreate ? onCreate() : selectRole('parent'))}
            className="w-full py-3 px-6 rounded-2xl bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] text-[#17152B] dark:text-white font-heading font-bold text-sm sm:text-base hover:bg-[#F4EEE6] dark:hover:bg-[#252044] active:scale-[0.99] transition flex items-center justify-center gap-2"
          >
            <span>{isAr ? 'إنشاء حساب جديد' : 'Create an account'}</span>
          </button>}
        </div>

        {/* Client's exact signature footer line */}
        <div className="flex items-center justify-center gap-2 text-center text-[11px] text-[#6B6785] dark:text-[#9D99B8] px-3 py-2 bg-[#F4EEE6]/70 dark:bg-[#1B1833]/80 rounded-xl border border-[#EAE5DC]/80 dark:border-[#2E294D]">
          <Lock className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
          <span>
            {isAr
              ? 'أولياء الأمور يحددون أي المختصين يمكنهم رؤية معلومات طفلهم.'
              : "Parents decide which professionals can see their child's information."}
          </span>
        </div>
      </div>
    </div>
  );
};
