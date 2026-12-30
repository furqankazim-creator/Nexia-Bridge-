import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { RoleType } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { orgLogoSrc } from '../../api/client';
import {
  Bell,
  Check,
  ChevronDown,
  LogOut,
  Plus,
  Settings,
} from 'lucide-react';

/** Short role badge next to a therapist's or teacher's name. */
const STAFF_BADGE: Partial<Record<string, { en: string; ar: string }>> = {
  speech: { en: 'SLP', ar: 'أخصائي نطق' },
  ot: { en: 'OT', ar: 'علاج وظيفي' },
  behavior: { en: 'BCBA', ar: 'أخصائي سلوك' },
  teacher: { en: 'Teacher', ar: 'معلم' },
  remedial: { en: 'Remedial', ar: 'معلم دعم' },
};

export const Header: React.FC<{ onOpenAudit?: () => void }> = () => {
  const {
    role,
    setRole,
    activeChild,
    selectedChildId,
    setSelectedChildId,
    childrenList,
    language,
    setIsNotificationsOpen,
    unreadNotificationsCount,
    setIsSettingsOpen,
    isServerMode,
    currentUserName,
    currentUserCredential,
    linkChildWithCode,
    showNotification,
    orgName,
    org,
    logout,
  } = useApp();
  const logo = orgLogoSrc(org.logo);
  const auth = useAuth();
  const isCentreAdmin = isServerMode && !!auth.user?.centerId;

  const [childDropdownOpen, setChildDropdownOpen] = useState(false);
  const [addingChildCode, setAddingChildCode] = useState(false);
  const [familyCodeInput, setFamilyCodeInput] = useState('');
  const [linkingBusy, setLinkingBusy] = useState(false);

  const roleLabels: Record<RoleType, { labelEn: string; labelAr: string }> = {
    parent: { labelEn: 'Parent', labelAr: 'ولي أمر' },
    behavior: { labelEn: 'Behavior therapist', labelAr: 'أخصائي السلوك' },
    speech: { labelEn: 'Speech therapist', labelAr: 'أخصائي النطق' },
    ot: { labelEn: 'Occupational therapist', labelAr: 'العلاج الوظيفي' },
    remedial: { labelEn: 'Remedial teacher', labelAr: 'معلم دعم' },
    teacher: { labelEn: 'Teacher', labelAr: 'معلم الفصل' },
    supervisor: { labelEn: 'Supervisor', labelAr: 'المشرف الإكلينيكي' },
    admin: isCentreAdmin
      ? { labelEn: 'Centre Admin', labelAr: 'مدير المركز' }
      : { labelEn: 'Super Admin', labelAr: 'المدير العام' },
  };

  const parentBadge = (() => {
    const value = currentUserCredential.trim();
    if (!value) return language === 'ar' ? 'ولي أمر' : isServerMode ? 'Parent' : 'Mother';
    if (language !== 'ar') return value;
    const known: Record<string, string> = {
      Mother: 'الأم',
      Father: 'الأب',
      'Legal guardian': 'الوصي القانوني',
      Grandparent: 'الجد أو الجدة',
      Other: 'أخرى',
      Parent: 'ولي أمر',
    };
    return known[value] ?? value;
  })();

  const iconBtn =
    'relative grid size-9 md:size-10 place-items-center rounded-xl md:rounded-2xl bg-[#F8F5F0] dark:bg-[#252044] md:bg-white md:dark:bg-[#201C3D] border border-[#EAE4DB] dark:border-[#38325E] text-[#1F1B3A] dark:text-white hover:border-[#4F46E5] active:scale-95 transition shrink-0';

  return (
    <header className="relative shrink-0 z-50 bg-white/95 dark:bg-[#191630]/95 backdrop-blur-xl border-b border-[#EAE4DB]/90 dark:border-[#2D284D] shadow-[0_1px_8px_rgba(31,27,58,0.04)] transition-colors">
      <div className="w-full md:max-w-none mx-auto px-3 sm:px-4 md:px-6 lg:px-8 py-2 md:py-2.5 flex items-center justify-between gap-2">
        {/* Left: Optional clinic logo on desktop, Avatar, Name, Role badge, and Child/Org indicator */}
        <div className="flex items-center gap-2.5 md:gap-3 min-w-0">
          {logo && (
            <img
              src={logo}
              alt=""
              data-testid="header-logo"
              className="hidden md:block h-7 max-w-[84px] object-contain shrink-0 pe-2.5 border-e border-[#E8E2D9] dark:border-[#38325E]"
            />
          )}

          <div className="w-9 h-9 md:w-10 md:h-10 rounded-full overflow-hidden bg-gradient-to-br from-[#EDE9FE] to-[#DDD6FE] dark:from-purple-950/80 dark:to-indigo-950/80 text-[#5B21B6] dark:text-purple-200 font-bold text-sm md:text-base flex items-center justify-center shrink-0 border border-purple-200/80 dark:border-purple-800/70">
            {auth.user?.avatar ? (
              <img src={auth.user.avatar} alt={currentUserName} className="w-full h-full object-cover" />
            ) : isServerMode
              ? (currentUserName.trim()[0] ?? '?').toUpperCase()
              : role === 'parent'
              ? 'S'
              : role === 'speech'
              ? 'س'
              : role === 'ot'
              ? 'ر'
              : role === 'behavior'
              ? 'ط'
              : role === 'teacher'
              ? 'ل'
              : 'A'}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-heading font-extrabold text-[15px] md:text-[16.5px] text-[#17152B] dark:text-white leading-tight truncate">
                {currentUserName}
              </span>
              <span className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full text-[10px] md:text-[10.5px] font-bold bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] border border-[#D8E0FF] dark:border-[#3A3370]">
                {role === 'parent'
                  ? parentBadge
                  : role && STAFF_BADGE[role]
                  ? STAFF_BADGE[role]![language === 'ar' ? 'ar' : 'en']
                  : role === 'supervisor'
                  ? language === 'ar'
                    ? roleLabels.supervisor.labelAr
                    : roleLabels.supervisor.labelEn
                  : role === 'admin'
                  ? language === 'ar'
                    ? roleLabels.admin.labelAr
                    : roleLabels.admin.labelEn
                  : 'Lead'}
              </span>
            </div>

            {/* Administrators: organisation name */}
            {role === 'admin' && (
              <p className="flex items-center gap-1.5 text-xs font-semibold text-[#10B981] dark:text-emerald-400 mt-0.5" data-testid="header-org">
                <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
                <span className="truncate max-w-[160px] md:max-w-md">{orgName}</span>
              </p>
            )}

            {/* Supervisors: active caseload count */}
            {role === 'supervisor' && (
              <p className="flex items-center gap-1.5 text-xs font-semibold text-[#10B981] dark:text-emerald-400 mt-0.5" data-testid="header-caseload">
                <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
                <span>
                  {language === 'ar' ? 'جميع الأطفال' : 'All children'} ({childrenList.length})
                </span>
              </p>
            )}

            {/* Parents, Therapists, Teachers: Child switcher */}
            {role !== 'admin' && role !== 'supervisor' && (
              <div className="relative mt-0.5">
                <button
                  type="button"
                  onClick={() => setChildDropdownOpen(!childDropdownOpen)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#10B981] dark:text-emerald-400 hover:text-emerald-600 transition max-w-full"
                >
                  <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
                  <span className="truncate">
                    {language === 'ar' ? `الطفل: ${activeChild.name}` : `Child: ${activeChild.name}`}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                </button>

                {childDropdownOpen && (
                  <div className="absolute left-0 rtl:left-auto rtl:right-0 mt-2 w-60 bg-white dark:bg-[#1F1B3A] border border-[#E8E2D9] dark:border-[#38325E] rounded-2xl shadow-warm py-2 z-50 animate-in fade-in">
                    <div className="px-3 py-1 text-[11px] font-semibold text-[#6B6785] dark:text-[#A5A0C2]">
                      {language === 'ar' ? 'اختر ملف الطفل' : 'Select Child Record'}
                    </div>
                    {childrenList.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedChildId(c.id);
                          setChildDropdownOpen(false);
                        }}
                        className={`w-full text-left rtl:text-right px-3 py-2 text-xs flex items-center gap-2 hover:bg-[#F4EEE6] dark:hover:bg-[#2B264E] transition ${
                          selectedChildId === c.id
                            ? 'font-semibold text-[#4F46E5] dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/40'
                            : 'text-[#1F1B3A] dark:text-gray-200'
                        }`}
                      >
                        {c.avatar && <img src={c.avatar} alt={c.name} className="w-6 h-6 rounded-full object-cover" />}
                        <div className="truncate flex-1">
                          <p className="leading-tight truncate">{c.name}</p>
                          {c.diagnosis && (
                            <p className="text-[10px] text-[#6B6785] dark:text-gray-400 truncate">{c.diagnosis}</p>
                          )}
                        </div>
                        {selectedChildId === c.id && <Check className="w-3.5 h-3.5 text-[#4F46E5] shrink-0" />}
                      </button>
                    ))}
                    {role === 'parent' && (
                      <div className="mt-1.5 pt-1.5 px-2.5 border-t border-[#E8E2D9] dark:border-[#38325E]">
                        {!addingChildCode ? (
                          <button
                            type="button"
                            data-testid="open-link-child-code"
                            onClick={() => setAddingChildCode(true)}
                            className="w-full py-1.5 px-2 rounded-xl text-[11px] font-bold text-[#4F46E5] dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{language === 'ar' ? 'ربط طفل آخر برمز الأسرة' : 'Link another child (Family Code)'}</span>
                          </button>
                        ) : (
                          <form
                            className="space-y-1.5 py-1"
                            onSubmit={async (e) => {
                              e.preventDefault();
                              setLinkingBusy(true);
                              try {
                                await linkChildWithCode(familyCodeInput);
                                setFamilyCodeInput('');
                                setAddingChildCode(false);
                                setChildDropdownOpen(false);
                              } catch (err) {
                                showNotification(err instanceof Error ? err.message : 'Invalid code.');
                              } finally {
                                setLinkingBusy(false);
                              }
                            }}
                          >
                            <input
                              aria-label={language === 'ar' ? 'رمز الأسرة' : 'Family code'}
                              value={familyCodeInput}
                              onChange={(e) => setFamilyCodeInput(e.target.value.toUpperCase())}
                              placeholder={language === 'ar' ? 'أدخل رمز الأسرة (8 أحرف)' : 'Enter 8-char Family Code'}
                              maxLength={16}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[#E8E2D9] dark:border-[#38325E] bg-[#FAF6F0] dark:bg-[#252044] text-xs font-mono tracking-wider outline-none"
                            />
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setAddingChildCode(false);
                                  setFamilyCodeInput('');
                                }}
                                className="flex-1 py-1 rounded-lg border border-[#E8E2D9] dark:border-[#38325E] text-[11px] font-semibold"
                              >
                                {language === 'ar' ? 'إلغاء' : 'Cancel'}
                              </button>
                              <button
                                type="submit"
                                disabled={linkingBusy || !familyCodeInput.trim()}
                                className="flex-1 py-1 rounded-lg bg-[#4F46E5] text-white text-[11px] font-bold disabled:opacity-50"
                              >
                                {language === 'ar' ? 'ربط' : 'Link'}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Clean Navbar actions (Bell, Settings / Sign out) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsNotificationsOpen(true)}
            className={iconBtn}
            aria-label={language === 'ar' ? 'الإشعارات' : 'Notifications'}
            title={language === 'ar' ? 'الإشعارات' : 'Notifications'}
          >
            <Bell className="w-[18px] h-[18px]" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 bg-[#FF6B57] text-white text-[10px] font-bold rounded-full flex items-center justify-center animate-pulse">
                {unreadNotificationsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            className={iconBtn}
            aria-label={language === 'ar' ? 'الإعدادات' : 'Settings & Privacy'}
            title={language === 'ar' ? 'الإعدادات' : 'Settings & Privacy'}
          >
            <Settings className="w-[18px] h-[18px]" />
          </button>

          {role === 'admin' && (
            <button
              type="button"
              onClick={() => (isServerMode ? logout() : setRole(null))}
              className={`${iconBtn} text-rose-600 dark:text-rose-400 hover:border-rose-400`}
              aria-label={language === 'ar' ? 'تسجيل الخروج' : 'Sign out'}
              title={language === 'ar' ? 'تسجيل الخروج' : 'Sign out'}
            >
              <LogOut className="w-[18px] h-[18px]" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
