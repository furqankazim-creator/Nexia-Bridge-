import React from 'react';
import { useApp } from '../../context/AppContext';
import { useUnreadForRole } from './FamilyPanel';
import { useSupervisorFeedback } from './SupervisorFeedbackCard';
import { 
  Home, Building2, CreditCard,
  TrendingUp, 
  MessageSquare, 
  Users, 
  Calendar, 
  Target as TargetIcon, 
  BarChart2, 
  FileText, 
  CheckSquare, 
  GraduationCap, 
  ClipboardCheck, 
  Settings, 
  FolderKanban,
  FolderHeart,
  Mic
} from 'lucide-react';

export const BottomTabBar: React.FC = () => {
  const { role, activeTab, setActiveTab, language, targets, savedSessions, childrenList, teamRequests, unreadFor, contacts } = useApp();
  const unread = useUnreadForRole();
  const parentUnread = role === 'parent' ? contacts.reduce((a, c) => a + (c.unreadCount || 0), 0) : 0;
  const feedback = useSupervisorFeedback().total; // what the supervisor sent back, waiting for the therapist

  if (!role) return null;

  interface TabDef {
    id: string;
    labelEn: string;
    labelAr: string;
    icon: React.ComponentType<{ className?: string }>;
  }

  // Counters on the tab icons: what is waiting for this person.
  const kidSet = new Set(childrenList.map((c) => c.id));
  const waitingReview = targets.filter((t) => kidSet.has(t.childId) && t.approvalStatus === 'awaiting_approval').length + savedSessions.filter((s) => kidSet.has(s.childId) && !s.review).length;
  const openRequests = teamRequests.filter((r) => r.status === 'open').length;
  const badgeFor = (id: string): number => {
    if (role === 'parent' && id === 'Messages') return parentUnread;
    if (role === 'supervisor' && id === 'Review') return waitingReview;
    if (role === 'supervisor' && id === 'Children') return unreadFor('contact-circle');
    if (role === 'admin' && id === 'Home') return openRequests;
    if (['behavior', 'speech', 'ot', 'remedial', 'teacher'].includes(role) && id === 'Today') return feedback;
    return 0;
  };

  const isClinicalTherapyRole = ['speech', 'behavior', 'ot', 'remedial'].includes(role);

  const getTabsForRole = (): TabDef[] => {
    switch (role) {
      case 'parent':
        return [
          { id: 'Home', labelEn: 'Home', labelAr: 'الرئيسية', icon: Home },
          { id: 'Progress', labelEn: 'Progress', labelAr: 'التقدم', icon: BarChart2 },
          { id: 'Targets', labelEn: 'Targets', labelAr: 'الأهداف', icon: TargetIcon },
          { id: 'Sessions', labelEn: 'Sessions', labelAr: 'الجلسات', icon: Calendar },
          { id: 'Records', labelEn: 'Records', labelAr: 'السجلات', icon: FolderHeart },
          { id: 'Messages', labelEn: 'Messages', labelAr: 'الرسائل', icon: MessageSquare },
        ];
      case 'behavior':
        return [
          { id: 'Today', labelEn: 'Today', labelAr: 'اليوم', icon: Calendar },
          { id: 'Targets', labelEn: 'Targets', labelAr: 'الأهداف', icon: TargetIcon },
          { id: 'Graphs', labelEn: 'Graphs', labelAr: 'الرسوم', icon: BarChart2 },
          { id: 'BIP', labelEn: 'BIP', labelAr: 'خطة السلوك', icon: ClipboardCheck },
          { id: 'Notes', labelEn: 'Notes', labelAr: 'الملاحظات', icon: FileText },
          { id: 'Family', labelEn: 'Family', labelAr: 'الأسرة', icon: Users },
        ];
      case 'speech':
        return [
          { id: 'Today', labelEn: 'Today', labelAr: 'اليوم', icon: Calendar },
          { id: 'Targets', labelEn: 'Goals', labelAr: 'الأهداف', icon: TargetIcon },
          { id: 'Practice', labelEn: 'Practice', labelAr: 'التدريب', icon: Mic },
          { id: 'Graphs', labelEn: 'Graphs', labelAr: 'الرسوم', icon: BarChart2 },
          { id: 'Notes', labelEn: 'Notes', labelAr: 'الملاحظات', icon: FileText },
          { id: 'Family', labelEn: 'Family', labelAr: 'الأسرة', icon: Users },
        ];
      case 'ot':
        return [
          { id: 'Today', labelEn: 'Today', labelAr: 'اليوم', icon: Calendar },
          { id: 'Checklists', labelEn: 'Checklists', labelAr: 'القوائم', icon: CheckSquare },
          { id: 'Targets', labelEn: 'Goals', labelAr: 'الأهداف', icon: TargetIcon },
          { id: 'Graphs', labelEn: 'Graphs', labelAr: 'الرسوم', icon: BarChart2 },
          { id: 'Notes', labelEn: 'Notes', labelAr: 'الملاحظات', icon: FileText },
          { id: 'Family', labelEn: 'Family', labelAr: 'الأسرة', icon: Users },
        ];
      case 'remedial':
        return [
          { id: 'Today', labelEn: 'Today', labelAr: 'اليوم', icon: Calendar },
          { id: 'Targets', labelEn: 'Goals', labelAr: 'الأهداف', icon: TargetIcon },
          { id: 'Graphs', labelEn: 'Graphs', labelAr: 'الرسوم', icon: BarChart2 },
          { id: 'Notes', labelEn: 'Notes', labelAr: 'الملاحظات', icon: FileText },
          { id: 'Family', labelEn: 'Family', labelAr: 'الأسرة', icon: Users },
        ];
      case 'teacher':
        return [
          { id: 'Today', labelEn: 'Today', labelAr: 'اليوم', icon: Calendar },
          { id: 'Students', labelEn: 'Students', labelAr: 'الطلاب', icon: GraduationCap },
          { id: 'Notes', labelEn: 'Notes', labelAr: 'الملاحظات', icon: FileText },
          { id: 'Family', labelEn: 'Family', labelAr: 'الأسرة', icon: Users },
        ];
      case 'supervisor':
        return [
          { id: 'Review', labelEn: 'Review', labelAr: 'المراجعة', icon: ClipboardCheck },
          { id: 'Children', labelEn: 'Children', labelAr: 'الأطفال', icon: Users },
          { id: 'Staff', labelEn: 'Staff', labelAr: 'الكادر', icon: FolderKanban },
          { id: 'Reports', labelEn: 'Reports', labelAr: 'التقارير', icon: BarChart2 },
          { id: 'Templates', labelEn: 'Templates', labelAr: 'القوالب', icon: FileText },
        ];
      case 'admin':
        return [
          { id: 'Home', labelEn: 'Home', labelAr: 'الرئيسية', icon: Home },
          { id: 'Portals', labelEn: 'Portals', labelAr: 'البوابات', icon: FolderKanban },
          { id: 'Centers', labelEn: 'Centers', labelAr: 'المراكز', icon: Building2 },
          { id: 'Billing', labelEn: 'Billing', labelAr: 'الفوترة', icon: CreditCard },
          { id: 'Settings', labelEn: 'Settings', labelAr: 'الإعدادات', icon: Settings },
        ];
    }
  };

  const tabs = getTabsForRole();

  // Mobile: Sleek curved-top frosted dock anchored flush to bottom-0 (no content peek-through) | Desktop (md+): Left vertical navigation rail
  return (
    <div className="fixed bottom-0 inset-x-0 z-40 bg-white/96 dark:bg-[#191632]/96 backdrop-blur-2xl border-t border-[#EAE5DC] dark:border-[#2E294D] rounded-t-[24px] shadow-[0_-6px_24px_rgba(23,21,43,0.08)] md:rounded-none md:shadow-none md:static md:w-60 lg:w-64 md:shrink-0 md:border-t-0 md:border-e md:flex md:flex-col">
      <div className="w-full max-w-md mx-auto px-1.5 pt-2 pb-2 md:max-w-none md:mx-0 md:w-full md:p-4">
        <p className="hidden md:block px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-[#6B6785] dark:text-[#8E8AAB]">
          {isClinicalTherapyRole ? (language === 'ar' ? 'القائمة الإكلينيكية' : 'Clinical Workspace') : (language === 'ar' ? 'التنقل الرئيسي' : 'Navigation')}
        </p>
        <nav
          aria-label={isClinicalTherapyRole ? 'Clinical Navigation' : 'Main navigation'}
          className="flex items-center justify-around gap-0.5 md:flex-col md:items-stretch md:justify-start md:p-0 md:gap-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab.toLowerCase() === tab.id.toLowerCase();
            const count = badgeFor(tab.id) || (unread > 0 && tab.id === 'Family' ? unread : 0);

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group relative flex-1 min-w-0 flex flex-col items-center justify-center gap-1 py-0.5 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/50 active:scale-92 transition-all duration-200 md:flex-none md:flex-row md:justify-start md:gap-3 md:px-3.5 md:py-2.5 md:rounded-xl md:active:scale-[0.98] ${
                  isActive
                    ? 'text-[#4F46E5] dark:text-[#A5B4FC] font-extrabold md:bg-[#EEF2FF] dark:md:bg-[#272252]'
                    : 'text-[#75718F] dark:text-[#9D99B8] hover:text-[#17152B] dark:hover:text-white md:hover:bg-[#F4F1EA]/70 dark:md:hover:bg-[#252044] font-semibold'
                }`}
              >
                <span
                  className={`relative flex items-center justify-center w-10 h-7 rounded-full transition-all duration-200 md:w-auto md:h-auto md:rounded-none md:bg-transparent md:shadow-none ${
                    isActive
                      ? 'bg-gradient-to-tr from-[#4F46E5] to-[#6366F1] text-white shadow-[0_4px_12px_rgba(79,70,229,0.34)] md:bg-none md:text-[#4F46E5] dark:md:text-[#A5B4FC]'
                      : 'bg-transparent group-hover:bg-[#F4F1EA] dark:group-hover:bg-white/5 md:group-hover:bg-transparent'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px] md:w-5 md:h-5" />
                  {count > 0 && (
                    <span
                      className="absolute -top-1 -end-1 md:-top-1.5 md:-end-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9.5px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-[#191632] shadow-xs tabular-nums"
                      data-testid={badgeFor(tab.id) > 0 ? `badge-${tab.id}` : undefined}
                      aria-label={`${count} unread`}
                    >
                      {count > 99 ? '99+' : count}
                    </span>
                  )}
                </span>
                <span className={`text-[9.5px] md:text-sm leading-none truncate max-w-full px-0.5 transition-colors ${isActive ? 'text-[#4F46E5] dark:text-[#A5B4FC]' : ''}`}>
                  {language === 'ar' ? tab.labelAr : tab.labelEn}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
