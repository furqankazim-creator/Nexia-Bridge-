import React from 'react';
import { CheckCheck, FileText, Image as ImageIcon, Lock, MessageCircle, Mic, Search, Ban } from 'lucide-react';
import type { MessageItem } from '../../../types';
import { WA } from './WhatsAppChat';

/**
 * The chat list and the two-pane layout, the same for parents and staff:
 * on a phone the list, then one chat; on a wider screen the list beside the open chat, like WhatsApp on a computer.
 */

/** When the last message was sent, as a chat list shows it: the time today, "Yesterday", the weekday this week, else the date. */
export const listTime = (at: string | undefined, isAr: boolean, fallback = ''): string => {
  if (!at) return fallback;
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return fallback;
  const now = new Date();
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  const loc = isAr ? 'ar' : 'en-GB';
  if (days <= 0) return d.toLocaleTimeString(isAr ? 'ar' : [], { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return isAr ? 'أمس' : 'Yesterday';
  if (days < 7) return d.toLocaleDateString(loc, { weekday: 'long' });
  return d.toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: '2-digit' });
};

export interface ChatListItem {
  id: string;
  name: string;
  /** Under the name: the role ("Speech therapist") or the family. */
  subtitle: string;
  avatar: React.ReactNode;
  last?: MessageItem;
  lastMine?: boolean;
  /** My last message has been read by the other side. */
  lastRead?: boolean;
  /** What to show when there are no messages yet. */
  emptyPreview?: string;
  unread: number;
}

/** One row: avatar, name and time, role, then the last message with its ticks and the unread badge. */
export const ChatRow: React.FC<{ item: ChatListItem; active?: boolean; isAr: boolean; onClick: () => void }> = ({ item, active, isAr, onClick }) => {
  const { last, unread } = item;
  const a = last && !last.unsent ? last.attachment : undefined;
  const text = last ? ((isAr ? last.contentAr : last.contentEn) || last.contentEn || '').split('\n')[0].replace(/[*_~]/g, '') : '';
  const kindIcon = a?.kind === 'image' ? ImageIcon : a?.kind === 'audio' ? Mic : a?.kind === 'file' ? FileText : null;
  const kindText = a?.kind === 'image' ? (isAr ? 'صورة' : 'Photo') : a?.kind === 'audio' ? (isAr ? 'رسالة صوتية' : 'Voice message') : a?.kind === 'file' ? a.name || (isAr ? 'مستند' : 'Document') : '';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3.5 text-start transition-colors ${active ? 'bg-[#EEF2FF]/80 dark:bg-[#272252]/80' : 'hover:bg-[#F7F4EF] dark:hover:bg-[#1E1A36] active:bg-[#F0ECE4] dark:active:bg-[#252042]'}`}
      data-testid="chat-row"
      aria-current={active ? 'true' : undefined}
    >
      <span className="py-2.5 shrink-0 flex">{item.avatar}</span>
      <span className="flex-1 min-w-0 py-3 border-b border-[#EFECE5] dark:border-[#272342]">
        <span className="flex items-baseline justify-between gap-2">
          <span className={`text-[15px] text-[#17152B] dark:text-[#F4F2FA] truncate ${unread > 0 ? 'font-bold' : 'font-semibold'}`} dir="auto">{item.name}</span>
          <span className={`text-[11.5px] shrink-0 tabular-nums ${unread > 0 ? 'text-[#4F46E5] dark:text-[#A5B4FC] font-semibold' : WA.meta}`} data-testid="chat-row-time">{listTime(last?.at, isAr, last?.timestamp ?? '')}</span>
        </span>
        <span className="block text-[11.5px] font-medium text-[#4F46E5]/85 dark:text-[#A5B4FC] truncate leading-snug mt-0.5" dir="auto">{item.subtitle}</span>
        <span className="flex items-center justify-between gap-2 mt-0.5">
          <span className={`flex items-center gap-1 min-w-0 text-[13.5px] ${unread > 0 ? 'text-[#17152B] dark:text-[#F4F2FA] font-medium' : WA.meta}`} dir="auto">
            {last?.unsent ? (
              <><Ban className="w-3.5 h-3.5 shrink-0" /><span className="truncate italic" dir="auto">{isAr ? 'تم حذف هذه الرسالة' : 'This message was deleted'}</span></>
            ) : last ? (
              <>
                {item.lastMine && <CheckCheck className={`w-3.5 h-3.5 shrink-0 ${item.lastRead ? WA.tickRead : ''}`} aria-label={item.lastRead ? (isAr ? 'مقروءة' : 'Read') : (isAr ? 'تم التسليم' : 'Delivered')} />}
                {!item.lastMine && last.audience === 'staff' && <Lock className="w-3.5 h-3.5 shrink-0 text-[#9A6B00]" />}
                {kindIcon && React.createElement(kindIcon, { className: 'w-3.5 h-3.5 shrink-0' })}
                <span className="truncate" dir="auto" data-testid="chat-row-preview">{text || kindText}</span>
              </>
            ) : (
              <span className="truncate" dir="auto">{item.emptyPreview}</span>
            )}
          </span>
          {unread > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#4F46E5] text-white text-[11px] font-bold flex items-center justify-center shrink-0 shadow-xs" data-testid="chat-unread">{unread}</span>}
        </span>
      </span>
    </button>
  );
};

/** Newest conversation first, as in WhatsApp. Chats with no messages keep their order at the end. */
export const byLatest = (items: ChatListItem[]): ChatListItem[] =>
  items
    .map((it, i) => ({ it, i, t: it.last?.at ? Date.parse(it.last.at) || 0 : 0 }))
    .sort((x, y) => (y.t - x.t) || (x.i - y.i))
    .map((x) => x.it);

/** The list side: title, search, filter pills and the rows. */
export const ChatListPanel: React.FC<{
  title: string;
  caption?: string;
  items: ChatListItem[];
  activeId?: string | null;
  onOpen: (id: string) => void;
  isAr: boolean;
  query: string;
  onQuery: (q: string) => void;
  searchLabel: string;
  filters?: { id: string; label: string; count?: number }[];
  filter?: string;
  onFilter?: (id: string) => void;
  emptyText: string;
  footer?: React.ReactNode;
}> = ({ title, caption, items, activeId, onOpen, isAr, query, onQuery, searchLabel, filters, filter, onFilter, emptyText, footer }) => (
  <div className="flex flex-col min-h-0 md:h-full bg-transparent md:bg-white md:dark:bg-[#1B1833]" data-testid="chat-list">
    <div className="pb-3 md:px-4 md:pt-4 md:pb-3 space-y-3 shrink-0 md:border-b md:border-[#EFECE5] md:dark:border-[#2B2648]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-heading text-[24px] sm:text-[26px] md:text-[22px] font-extrabold text-[#17152B] dark:text-white leading-tight tracking-tight">{title}</h1>
          {caption && <p className="text-xs sm:text-sm md:text-xs text-[#6B6785] dark:text-[#9D99B8] mt-1 truncate">{caption}</p>}
        </div>
        <span className="w-10 h-10 rounded-2xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center shrink-0" aria-hidden="true"><MessageCircle className="w-5 h-5" /></span>
      </div>
      <div className="relative">
        <Search className="w-4 h-4 text-[#7C7896] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          aria-label={searchLabel}
          placeholder={searchLabel}
          className="w-full py-2.5 ps-10 pe-4 rounded-2xl bg-white dark:bg-[#1B1833] md:bg-[#F5F2EC] md:dark:bg-[#231F3D] border border-[#EAE5DC] dark:border-[#2E294D] md:border-transparent text-[13.5px] text-[#17152B] dark:text-white placeholder-[#7C7896] outline-none focus:border-[#4F46E5]/50 shadow-xs md:shadow-none transition"
          data-testid="chat-list-search"
          dir="auto"
        />
      </div>
      {filters && filters.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5" role="tablist">
          {filters.map((f) => {
            const selected = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onFilter?.(f.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 shrink-0 transition border ${selected ? 'bg-[#4F46E5] text-white border-[#4F46E5] shadow-xs' : 'bg-white dark:bg-[#1B1833] md:bg-[#F5F2EC] md:dark:bg-[#231F3D] border-[#EAE5DC] dark:border-[#2E294D] md:border-transparent text-[#5C5975] dark:text-[#A9A5C7] hover:border-[#4F46E5]/40'}`}
              >
                {f.label}
                {!!f.count && (
                  <span className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10.5px] font-bold flex items-center justify-center tabular-nums ${selected ? 'bg-white/25 text-white' : 'bg-[#4F46E5] text-white'}`}>
                    {f.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
    <div className="md:flex-1 md:min-h-0 md:overflow-y-auto overscroll-contain rounded-[22px] bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] shadow-card overflow-hidden md:rounded-none md:border-0 md:shadow-none">
      {items.length === 0 ? <p className="text-sm text-[#6B6785] dark:text-[#9D99B8] text-center py-12 px-6" data-testid="chat-list-empty">{emptyText}</p>
        : items.map((it) => <ChatRow key={it.id} item={it} active={activeId === it.id} isAr={isAr} onClick={() => onOpen(it.id)} />)}
      {footer}
    </div>
  </div>
);

/** What the chat side shows on a wide screen before a chat is chosen. */
export const ChatPlaceholder: React.FC<{ isAr: boolean; text: string }> = ({ isAr, text }) => (
  <div className={`h-full flex flex-col items-center justify-center text-center px-8 ${WA.wall}`} data-testid="chat-placeholder">
    <span className="w-16 h-16 rounded-3xl bg-white dark:bg-[#1F1C36] border border-[#EAE5DC] dark:border-[#2F2A4D] shadow-sm text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center mb-4"><MessageCircle className="w-8 h-8" /></span>
    <p className="font-heading text-lg font-bold text-[#17152B] dark:text-[#F4F2FA]">{isAr ? 'اختر محادثة' : 'Choose a chat'}</p>
    <p className="text-sm text-[#6B6785] dark:text-[#9D99B8] mt-1.5 max-w-sm leading-relaxed">{text}</p>
    <p className="text-[12px] text-[#8B87A6] mt-5 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" />{isAr ? 'لا يرى الرسائل إلا الأسرة وفريق الرعاية.' : 'Only the family and the care team can see these messages.'}</p>
  </div>
);

/**
 * The frame. Phone: the list flows naturally like every other page, or the open chat sits in a rounded card at `phoneHeight`.
 * Wider screen: both side by side in one card at `wideHeight`.
 */
export const ChatLayout: React.FC<{ list: React.ReactNode; chat: React.ReactNode | null; placeholder: React.ReactNode; phoneHeight: string; wideHeight: string; testId?: string }> = ({ list, chat, placeholder, phoneHeight, wideHeight, testId }) => (
  <div className={`md:grid md:grid-rows-1 md:grid-cols-[minmax(280px,340px)_1fr] lg:grid-cols-[minmax(320px,390px)_1fr] md:rounded-[22px] md:overflow-hidden md:border md:border-[#EAE5DC] md:dark:border-[#2E294D] md:shadow-card md:bg-white md:dark:bg-[#1B1833] ${wideHeight}`} data-testid={testId}>
    <div className={`${chat ? 'hidden md:flex' : 'flex'} flex-col md:min-h-0 md:h-full md:overflow-hidden md:border-e md:border-[#EAE5DC] md:dark:border-[#2E294D]`}>
      {list}
    </div>
    <div className={`${chat ? 'flex' : 'hidden md:flex'} flex-col min-h-0 ${phoneHeight} md:h-full rounded-[22px] md:rounded-none overflow-hidden border md:border-0 border-[#EAE5DC] dark:border-[#2E294D] shadow-card md:shadow-none bg-white dark:bg-[#1B1833]`} data-testid={chat ? 'chat-view' : undefined}>
      {chat ?? placeholder}
    </div>
  </div>
);
