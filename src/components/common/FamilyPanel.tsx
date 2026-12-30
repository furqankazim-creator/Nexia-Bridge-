import React, { useEffect, useRef, useState } from 'react';
import { MedicalRecordsPanel } from '../medical/MedicalRecords';
import { CheckCircle2, Circle, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { OWN_THREAD } from '../../utils/threads';
import { tasksText } from '../../utils/behaviorReport';
import { ShareToTeamModal } from './ShareToTeamModal';
import { PracticeLogItem, WeekStrip } from './HomePracticeViews';
import { localDay, logsFor, weeklyGoal } from '../../utils/homePractice';
import { Avatar, ChatRoom } from './chat/WhatsAppChat';
import { ChatLayout, ChatListPanel, ChatPlaceholder, byLatest, type ChatListItem } from './chat/ChatList';
import type { MessageItem, TherapyRole } from '../../types';

const CARD = 'bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card space-y-3';
const INPUT = 'w-full text-sm px-3.5 py-2.5 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] outline-none focus:border-[#4F46E5] focus:bg-white dark:focus:bg-[#231F3D] transition';
const BTN = 'py-2.5 px-4 rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-sm font-bold shadow-xs active:scale-95 transition disabled:opacity-50';
const BTN_GHOST = 'py-2.5 px-4 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] text-[#4F46E5] dark:text-[#A5B4FC] text-sm font-bold bg-white dark:bg-[#1B1833] hover:border-[#4F46E5]/50 active:scale-95 transition disabled:opacity-50';

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block">
    <span className="text-xs font-bold text-[#0F2A27] dark:text-white block mb-1">{label}</span>
    {children}
  </label>
);

/** Unread messages waiting in this therapist's own thread (for tab badges). */
export const useUnreadForRole = (): number => {
  const { role, unreadFor } = useApp();
  const id = role ? OWN_THREAD[role] : undefined;
  return id ? unreadFor(id) : 0; // across all of this person's children
};

const AVATAR_TONES = [['bg-[#FDE2E4]', 'text-[#B4437D]'], ['bg-[#DCEBFA]', 'text-[#1F7AA3]'], ['bg-[#FCEFD4]', 'text-[#8B5E0C]'], ['bg-[#E4E6FA]', 'text-[#5B6BC0]'], ['bg-[#D9F2E6]', 'text-[#1B8A5A]']];
const toneOf = (id: string) => AVATAR_TONES[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONES.length];
const FamilyAvatar: React.FC<{ id: string; name: string; size: number }> = ({ id, name, size }) => {
  const [bg, text] = toneOf(id);
  return <Avatar initial={(name.trim()[0] ?? '?').toUpperCase()} bg={bg} text={text} size={size} />;
};

/** My own family thread for one child: its messages, unread counts and which messages are mine. */
const useFamilyThread = () => {
  const { role, contacts, unreadFor, unreadByOtherFor, isServerMode, currentUserName } = useApp();
  const ownThread = role ? OWN_THREAD[role] : undefined;
  const thread = contacts.find((c) => c.id === ownThread);
  const msgsFor = (childId: string) => (thread?.messages ?? []).filter((m) => !m.childId || m.childId === childId);
  // Mine: sent by me, or (offline demo, one device) by anyone in my own role.
  const mine = (m: MessageItem) => !m.isParent && (m.senderName === currentUserName || m.senderName.startsWith(currentUserName) || (!isServerMode && m.senderRole === role));
  return {
    ownThread,
    msgsFor,
    mine,
    unread: (childId: string) => (ownThread ? unreadFor(ownThread, childId) : 0),
    unreadByOther: (childId: string) => (ownThread ? unreadByOtherFor(ownThread, childId) : 0),
  };
};

/** The chat with one child's parents. */
const FamilyChatRoom: React.FC<{ childId: string; onBack?: () => void }> = ({ childId, onBack }) => {
  const { childrenList, activeChild: current, language, role, sendContactMessage, markContactRead, showNotification } = useApp();
  const child = childrenList.find((c) => c.id === childId) || current;
  const isAr = language === 'ar';
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const { ownThread, msgsFor, mine, unread, unreadByOther } = useFamilyThread();
  const msgs = msgsFor(child.id);
  const waiting = unread(child.id);
  const [unreadOnOpen] = useState(waiting);

  // Opening the chat, or a new message arriving while it is open, counts as read.
  useEffect(() => {
    if (ownThread && waiting > 0) markContactRead(ownThread, child.id);
  }, [ownThread, waiting, msgs.length, child.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <ChatRoom
      onBack={onBack}
      backLabel={t('Back to families', 'العودة إلى الأسر')}
      title={`${t('Parents of', 'أسرة')} ${child.name}`}
      subtitle={t('Family chat · you and the parents', 'محادثة الأسرة · أنت وولي الأمر')}
      avatar={<FamilyAvatar id={child.id} name={child.name} size={36} />}
      messages={msgs}
      isMine={mine}
      unreadByOther={unreadByOther(child.id)}
      unreadOnOpen={unreadOnOpen}
      isAr={isAr}
      showNames
      emptyText={t(`No messages yet. Say hello to ${child.name}’s family, or share a goal’s progress with 📎.`, `لا توجد رسائل بعد. ابدأ بالتحية لأسرة ${child.name}، أو شارك تقدّم هدف عبر 📎.`)}
      starters={
        role === 'teacher'
          ? (isAr ? ['مرحباً 👋 أنا معلم الصف لطفلكم.', 'كيف كان الأسبوع في المنزل؟', 'لدي تحديث عن تقدّم طفلكم في الفصل.'] : ['Hello 👋 I am your child’s classroom teacher.', 'How was the week at home?', 'I have a classroom update on your child.'])
          : role === 'remedial'
          ? (isAr ? ['مرحباً 👋 أنا معلم الدعم الأكاديمي لطفلكم.', 'كيف كان الأسبوع في المنزل؟', 'لدي تحديث عن التقدّم الأكاديمي لطفلكم.'] : ['Hello 👋 I am your child’s remedial specialist.', 'How was the week at home?', 'I have an academic progress update for your child.'])
          : (isAr ? ['مرحباً 👋 أنا معالج طفلكم.', 'كيف كان الأسبوع في المنزل؟', 'لدي تحديث عن تقدّم طفلكم.'] : ['Hello 👋 I am your child’s therapist.', 'How was the week at home?', 'I have an update on your child’s progress.'])
      }
      notice={t('Messages here are shared only with this child’s parents and care team.', 'الرسائل هنا مشتركة فقط مع والدي الطفل وفريق الرعاية.')}
      composerLabel={t('Message to parents', 'رسالة إلى الأهل')}
      placeholder={t('Write to the parents…', 'اكتب إلى الأهل…')}
      disabled={!ownThread}
      notify={showNotification}
      childId={child.id}
      contactId={ownThread}
      onSend={(text, attachment, replyTo) => { if (ownThread) sendContactMessage(ownThread, text, undefined, attachment, child.id, replyTo); }}
    />
  );
};

/** Family invite codes, for staff in the real system. */
const InviteCodes: React.FC = () => {
  const { language, isServerMode, inviteCodes } = useApp();
  const t = (en: string, ar: string) => (language === 'ar' ? ar : en);
  if (!isServerMode || !inviteCodes.some((c) => c.inviteCode)) return null;
  return (
    <details className="bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[20px] px-4 py-3 shadow-card group">
      <summary className="list-none cursor-pointer flex items-center justify-between gap-2 text-xs font-bold text-[#17152B] dark:text-white select-none">
        <span>{t('Family invite codes', 'رموز دعوة الأسر')}</span>
        <span className="text-[11px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC] tabular-nums">
          {(() => { const n = inviteCodes.filter((c) => c.inviteCode).length; return n === 1 ? t('1 code', 'رمز واحد') : t(`${n} codes`, `${n} رموز`); })()}
        </span>
      </summary>
      <div className="pt-2.5 mt-2.5 border-t border-[#EFECE5] dark:border-[#2B2648] space-y-2">
        <p className="text-[11px] text-[#6B6785] dark:text-[#9D99B8]">{t('Give a parent the code for their child to enter when creating their account.', 'أعطِ ولي الأمر رمز طفله ليدخله عند إنشاء حسابه.')}</p>
        {inviteCodes.map((c) => (
          <div key={c.id} className="flex items-center justify-between py-1.5 text-xs">
            <span className="font-semibold text-[#17152B] dark:text-white">{c.name}</span>
            <code className="px-2.5 py-1 rounded-lg bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EAE5DC] dark:border-[#302B50] font-bold tracking-widest select-all text-[#4F46E5] dark:text-[#A5B4FC]">{c.inviteCode}</code>
          </div>
        ))}
      </div>
    </details>
  );
};

/** One child's family chat on its own (the teacher's page, the supervisor's sheet). */
export const ParentChat: React.FC<{ childId?: string; embedded?: boolean }> = ({ childId, embedded }) => {
  const { activeChild } = useApp();
  return (
    <div className="space-y-3" data-testid="parent-chat">
      <section className="rounded-[22px] overflow-hidden border border-[#EAE5DC] dark:border-[#2E294D] shadow-card flex flex-col h-[calc(var(--app-h)-244px)] min-h-[320px] md:h-[clamp(460px,calc(var(--app-h)-220px),820px)] bg-white dark:bg-[#1B1833]">
        <FamilyChatRoom childId={childId ?? activeChild.id} />
      </section>
      {!embedded && <InviteCodes />}
    </div>
  );
};

/** All my families' chats, WhatsApp style: the list of families, then one chat (side by side on a wide screen). */
export const FamilyChats: React.FC = () => {
  const { childrenList, activeChild, language } = useApp();
  const isAr = language === 'ar';
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const { msgsFor, mine, unread, unreadByOther } = useFamilyThread();
  const wide = typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 768px)').matches;
  const [openId, setOpenId] = useState<string | null>(() => (wide || childrenList.length <= 1 ? activeChild.id : null));
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const q = query.trim().toLowerCase();
  const items: ChatListItem[] = byLatest(
    childrenList
      .filter((c) => (filter === 'unread' ? unread(c.id) > 0 : true))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || msgsFor(c.id).some((m) => !m.unsent && `${m.contentEn} ${m.attachment?.name ?? ''}`.toLowerCase().includes(q)))
      .map((c) => {
        const msgs = msgsFor(c.id);
        const last = msgs[msgs.length - 1];
        const lastMine = !!last && mine(last);
        return {
          id: c.id,
          name: `${t('Parents of', 'أسرة')} ${c.name}`,
          subtitle: t('Family chat', 'محادثة الأسرة'),
          avatar: <FamilyAvatar id={c.id} name={c.name} size={44} />,
          last,
          lastMine,
          lastRead: lastMine && unreadByOther(c.id) === 0,
          emptyPreview: t('No messages yet', 'لا توجد رسائل بعد'),
          unread: unread(c.id),
        };
      })
  );
  const total = childrenList.reduce((a, c) => a + unread(c.id), 0);
  const open = openId && childrenList.some((c) => c.id === openId) ? openId : null;
  return (
    <div className="space-y-4" data-testid="parent-chat">
      <ChatLayout
        testId="family-chats"
        list={
          <ChatListPanel
            title={t('Families', 'الأسر')}
            caption={childrenList.length === 1 ? t('1 family', 'أسرة واحدة') : t(`${childrenList.length} families`, `${childrenList.length} أسر`)}
            items={items}
            activeId={open}
            onOpen={setOpenId}
            isAr={isAr}
            query={query}
            onQuery={setQuery}
            searchLabel={t('Search families or messages', 'ابحث في الأسر أو الرسائل')}
            filters={[{ id: 'all', label: t('All', 'الكل') }, { id: 'unread', label: t('Unread', 'غير مقروءة'), count: total }]}
            filter={filter}
            onFilter={(id) => setFilter(id as 'all' | 'unread')}
            emptyText={q ? t('No families or messages match.', 'لا توجد نتائج.') : filter === 'unread' ? t('You are all caught up. 🎉', 'لا توجد رسائل غير مقروءة. 🎉') : t('No families are linked to you yet.', 'لا توجد أسر مرتبطة بك بعد.')}
          />
        }
        chat={open ? <FamilyChatRoom key={open} childId={open} onBack={childrenList.length > 1 ? () => setOpenId(null) : undefined} /> : null}
        placeholder={<ChatPlaceholder isAr={isAr} text={t('Choose a family to send a message, a photo, a document, a voice note or a goal’s progress.', 'اختر أسرة لإرسال رسالة أو صورة أو مستند أو رسالة صوتية أو تقدّم هدف.')} />}
        phoneHeight="h-[calc(var(--app-h)-244px)]"
        wideHeight="md:h-[clamp(480px,calc(var(--app-h)-210px),860px)]"
      />
      <InviteCodes />
    </div>
  );
};

/** Assign home tasks to the family and see what they have done. */
export const HomeTasksManager: React.FC = () => {
  const { activeChild, language, role, homeTasks, addHomeTask, removeHomeTask, currentUserName, homePractice, replyHomePractice } = useApp();
  const isAr = language === 'ar';
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const [ht, setHt] = useState({ title: '', instructions: '', frequency: 'Daily', dueDate: '' });
  const [share, setShare] = useState(false);
  const tasks = homeTasks.filter((h) => h.childId === activeChild.id);

  return (
    <div className="space-y-4" data-testid="home-tasks-manager">
      <form
        className={CARD}
        onSubmit={(e) => {
          e.preventDefault();
          if (!ht.title.trim()) return;
          addHomeTask({ childId: activeChild.id, title: ht.title.trim(), instructions: ht.instructions.trim(), frequency: ht.frequency, dueDate: ht.dueDate, assignedBy: currentUserName });
          setHt({ title: '', instructions: '', frequency: 'Daily', dueDate: '' });
        }}
      >
        <h3 className="font-heading font-bold text-base text-[#0F2A27] dark:text-white">{t('Assign a home task', 'تكليف مهمة منزلية')}</h3>
        <Field label={t('Task', 'المهمة')}>
          <input value={ht.title} onChange={(e) => setHt({ ...ht, title: e.target.value })} dir="auto" className={INPUT} placeholder={t('e.g. Practice asking for a break', 'مثل: تدرّب على طلب الاستراحة')} />
        </Field>
        <Field label={t('How to do it', 'طريقة التنفيذ')}>
          <textarea rows={2} value={ht.instructions} onChange={(e) => setHt({ ...ht, instructions: e.target.value })} dir="auto" className={INPUT} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('How often', 'التكرار')}>
            <select value={ht.frequency} onChange={(e) => setHt({ ...ht, frequency: e.target.value })} className={INPUT}>
              {['Daily', '3× per week', 'Weekly', 'Once'].map((f) => <option key={f}>{f}</option>)}
            </select>
          </Field>
          <Field label={t('Due', 'الموعد')}>
            <input type="date" value={ht.dueDate} onChange={(e) => setHt({ ...ht, dueDate: e.target.value })} className={INPUT} />
          </Field>
        </div>
        <button type="submit" disabled={!ht.title.trim()} className={`${BTN} w-full`}>{t('Assign to family', 'تكليف الأسرة')}</button>
      </form>

      <section className={CARD}>
        <h3 className="font-heading font-bold text-base text-[#0F2A27] dark:text-white">{t('Family progress', 'تقدم الأسرة')}</h3>
        {tasks.length === 0 && <p className="text-sm text-[#5C706C]">{t('No home tasks assigned yet.', 'لم تُكلَّف مهام منزلية بعد.')}</p>}
        {tasks.map((h) => {
          // A one-off task is finished once; a repeating one shows whether the family practised today.
          const finished = h.frequency === 'Once' ? h.done : homePractice.some((l) => l.taskId === h.id && l.date === localDay());
          return (
          <div key={h.id} className="flex items-start gap-3 py-2 border-b border-[#EDE8DF] dark:border-[#38325E] last:border-b-0">
            {finished ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" /> : <Circle className="w-5 h-5 text-[#9AA7A4] shrink-0 mt-0.5" />}
            <div className="flex-1 min-w-0 text-xs space-y-0.5">
              <p className={`text-sm font-semibold ${h.frequency === 'Once' && h.done ? 'line-through text-[#5C706C]' : ''}`} dir="auto">{h.title}</p>
              {h.instructions && <p className="text-[#5C706C] whitespace-pre-line" dir="auto">{h.instructions}</p>}
              <p className="text-[#5C706C]">{h.frequency}{h.dueDate ? ` · ${t('due', 'الموعد')} ${h.dueDate}` : ''}</p>
              {h.frequency === 'Once' && h.done && h.doneAt && <p className="text-emerald-700">{t('Done', 'تم')} {new Date(h.doneAt).toLocaleDateString()}{h.parentNote ? ` — “${h.parentNote}”` : ''}</p>}
              {h.frequency !== 'Once' && <div className="pt-1"><WeekStrip logs={logsFor(homePractice, h.id)} isAr={isAr} goal={weeklyGoal(h.frequency)} /></div>}
              {logsFor(homePractice, h.id).length === 0
                ? <p className="text-[#9AA7A4] pt-1">{t('No practice logged by the family yet.', 'لم تسجّل الأسرة أي تدريب بعد.')}</p>
                : <div className="pt-1">{logsFor(homePractice, h.id).slice(0, 5).map((l) => <PracticeLogItem key={l.id} log={l} isAr={isAr} onReply={(text) => replyHomePractice(l.id, text)} />)}</div>}
            </div>
            <button type="button" aria-label={t('Remove task', 'إزالة المهمة')} onClick={() => removeHomeTask(h.id)} className="p-1 text-[#9AA7A4] hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
          );
        })}
        <button type="button" disabled={tasks.length === 0} onClick={() => setShare(true)} className={`${BTN_GHOST} w-full`}>{t('Send to parents', 'إرسال إلى ولي الأمر')}</button>
      </section>

      {share && role && role !== 'parent' && ['behavior', 'speech', 'ot', 'remedial'].includes(role) && (
        <ShareToTeamModal
          role={role as TherapyRole}
          isAr={isAr}
          title={t('Send home-practice status', 'إرسال حالة التدريب المنزلي')}
          subtitle={activeChild.name}
          text={tasksText({ childName: activeChild.name, bip: undefined, abc: [], reinforcers: [], tasks })}
          tag="Home Practice"
          childName={activeChild.name}
          authorName={currentUserName}
          onClose={() => setShare(false)}
        />
      )}
    </div>
  );
};

/** The "Family" tab for therapists: chat with the parents and home tasks. */
export const FamilyPanel: React.FC = () => {
  const { language, activeChild } = useApp();
  const isAr = language === 'ar';
  const t = (en: string, ar: string) => (isAr ? ar : en);
  const unread = useUnreadForRole();
  const [section, setSection] = useState<'chat' | 'home' | 'records'>('chat');
  const items = [
    { id: 'chat' as const, en: 'Parent chat', ar: 'محادثة الأسرة' },
    { id: 'home' as const, en: 'Home tasks', ar: 'مهام المنزل' },
    { id: 'records' as const, en: 'Medical', ar: 'السجلات الطبية' },
  ];
  return (
    <div className={`animate-in fade-in ${section === 'chat' ? 'space-y-2.5 pb-[68px] md:pb-8' : 'space-y-4 pb-28'}`} data-testid="family-panel">
      <div className={section === 'chat' ? 'hidden md:block' : 'block'}>
        <h2 className="font-heading text-[22px] sm:text-[26px] leading-tight font-extrabold text-[#17152B] dark:text-white tracking-tight">{t('Family & Bridge', 'الأسرة والتواصل')}</h2>
        <p className="text-xs sm:text-sm text-[#6B6785] dark:text-[#9D99B8] mt-1">{t(`Coordinate care, home practice, and shared records for ${activeChild.name}.`, `تنسيق الرعاية والتدريب المنزلي والسجلات المشتركة لـ ${activeChild.name}.`)}</p>
      </div>
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#EFECE5] dark:bg-[#231F3D]" role="tablist">
        {items.map((it) => (
          <button key={it.id} type="button" role="tab" aria-selected={section === it.id} onClick={() => setSection(it.id)}
            className={`py-2 rounded-xl text-xs sm:text-sm font-bold transition ${section === it.id ? 'bg-white dark:bg-[#1B1833] shadow-xs text-[#4F46E5] dark:text-[#A5B4FC]' : 'text-[#5C5975] dark:text-[#A9A5C7]'}`}>
            {t(it.en, it.ar)}
            {it.id === 'chat' && unread > 0 && <span className="ms-1.5 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold tabular-nums">{unread}</span>}
          </button>
        ))}
      </div>
      {section === 'chat' ? <FamilyChats /> : section === 'home' ? <HomeTasksManager /> : <MedicalRecordsPanel mode="staff" embedded />}
    </div>
  );
};
