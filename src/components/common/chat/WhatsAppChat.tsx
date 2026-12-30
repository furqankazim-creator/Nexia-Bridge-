import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, Ban, Camera, CheckCheck, ChevronDown, ChevronUp, Copy, Download, FileText, Image as ImageIcon, Images, Lock, Mic, Paperclip, Pause, Play, Reply, Search, Send, Smile, Target as TargetIcon, Home, Trash2, X, Zap, Plus } from 'lucide-react';
import type { MessageAttachment, MessageItem, MessageQuote } from '../../../types';
import { tr } from '../../../i18n/tr';
import { useApp } from '../../../context/AppContext';
import { DOC_ACCEPT, MAX_CHAT_BYTES, MAX_PHOTOS_AT_ONCE, PHOTO_ACCEPT, docMime, isPhoto, putChatFile, shrinkPhoto, getChatFile } from '../../../utils/chatFiles';
import { prettySize } from '../../../utils/medicalFiles';
import { saveBlob } from '../../../utils/phoneBridge';
import { RichText } from './richText';
import { ChatImage, DocCard, FileViewer, MediaSheet } from './ChatMedia';

const kindLabel = (a: MessageAttachment | undefined, isAr: boolean, name?: string) =>
  !a ? '' : a.kind === 'audio' ? (isAr ? '🎤 رسالة صوتية' : '🎤 Voice message') : a.kind === 'file' ? `📄 ${name || a.name || (isAr ? 'مستند' : 'Document')}` : isAr ? '📷 صورة' : '📷 Photo';

/** What the chat list shows for a message: its text, or a label for a photo, voice note or document. */
export const messagePreview = (m: Pick<MessageItem, 'contentEn' | 'contentAr' | 'attachment' | 'unsent'>, isAr: boolean): string => {
  if (m.unsent) return isAr ? '🚫 تم حذف هذه الرسالة' : '🚫 This message was deleted';
  const text = ((isAr ? m.contentAr : m.contentEn) || m.contentEn || '').split('\n')[0];
  if (text) return m.attachment ? `${m.attachment.kind === 'audio' ? '🎤' : m.attachment.kind === 'file' ? '📄' : '📷'} ${text}` : text;
  return kindLabel(m.attachment, isAr);
};

/** The quote a reply carries. */
export const quoteOf = (m: MessageItem): MessageQuote => ({
  id: m.id,
  senderName: m.senderName,
  text: (m.contentEn || '').slice(0, 160),
  ...(m.attachment ? { kind: m.attachment.kind, ...(m.attachment.name ? { name: m.attachment.name } : {}) } : {}),
});

const UNSEND_MS = 24 * 3600 * 1000;
/** The direction of a message's words, from its first letter. */
const textDir = (t: string): 'rtl' | 'ltr' => (/^[^\p{L}]*[\u0590-\u08FF]/u.test(t) ? 'rtl' : 'ltr');

const MAX_DATA_URL = 200_000; // the server accepts up to 230 000 characters
const MAX_VOICE_SECONDS = 30;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** A voice note: play/pause, a progress bar and the length, like WhatsApp's. */
const VoiceNote: React.FC<{ src: string; seconds?: number; isAr: boolean }> = ({ src, seconds, isAr }) => {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(seconds ?? 0);
  return (
    <div className="flex items-center gap-2.5 min-w-[11.5rem] py-1" data-testid="voice-note">
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setDur(d); }}
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        onEnded={() => { setPlaying(false); setPos(0); }}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
      />
      <button type="button" aria-label={playing ? (isAr ? 'إيقاف مؤقت' : 'Pause') : (isAr ? 'تشغيل' : 'Play')} onClick={() => { const a = audio.current; if (!a) return; if (a.paused) void a.play(); else a.pause(); }} className="w-9 h-9 rounded-full bg-[#4F46E5] text-white flex items-center justify-center shrink-0 active:scale-95 shadow-xs">
        {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ms-0.5" />}
      </button>
      <div className="flex-1 min-w-0">
        <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/20 overflow-hidden"><div className="h-full bg-[#4F46E5] dark:bg-[#818CF8]" style={{ width: dur ? `${Math.min(100, (pos / dur) * 100)}%` : '0%' }} /></div>
        <p className="text-[11px] mt-1 text-[#6B6785] dark:text-[#9D99B8] tabular-nums">{mmss(playing || pos > 0 ? pos : dur)}</p>
      </div>
    </div>
  );
};

const EMOJIS = ['😀', '😊', '🙂', '😍', '🥰', '😂', '🤗', '👍', '👏', '🙏', '💪', '🎉', '🌟', '❤️', '💛', '💚', '👋', '🙌', '✅', '⭐', '🎯', '📚', '🧩', '🎨', '🍎', '😴', '😢', '😮', '🤔', '👶', '👧', '👦', '🏠', '🏫', '🕐', '📅', '☀️', '🌈', '🎵', '🖍️'];


/** Nexia Bridge messenger palette, in light and dark. */
export const WA = {
  header: 'bg-white/95 dark:bg-[#1B1830]/95 text-[#17152B] dark:text-[#F4F2FA] border-b border-[#EAE5DC] dark:border-[#2C2747] backdrop-blur-md',
  wall: 'bg-[#F7F4EF] dark:bg-[#100E1D]',
  sent: 'bg-[#EEF2FF] dark:bg-[#2B265A] text-[#17152B] dark:text-[#F4F2FA] border border-[#D8E0FF] dark:border-[#3E377A]',
  recv: 'bg-white dark:bg-[#1F1C36] text-[#17152B] dark:text-[#F4F2FA] border border-[#EAE5DC]/90 dark:border-[#2F2A4D]',
  staff: 'bg-[#FEF7DC] dark:bg-[#3A3114] text-[#17152B] dark:text-[#F5E9B8] border border-[#F3DF9A] dark:border-[#5C4E1F]',
  send: 'bg-[#4F46E5] hover:bg-[#4338CA]',
  meta: 'text-[#75718F] dark:text-[#9D99B8]',
  tickRead: 'text-[#4F46E5] dark:text-[#818CF8]',
};
const WALLPAPER = { backgroundImage: 'radial-gradient(rgba(79,70,229,0.045) 1px, transparent 1.2px), radial-gradient(rgba(23,21,43,0.025) 1px, transparent 1.2px)', backgroundSize: '24px 24px, 40px 40px', backgroundPosition: '0 0, 12px 12px' } as const;
const NAME_COLORS = ['#B4437D', '#1F7AA3', '#8B5E0C', '#5B6BC0', '#1B8A5A', '#C0392B', '#7D3C98'];
const nameColor = (n: string) => NAME_COLORS[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % NAME_COLORS.length];

const timeOf = (m: MessageItem) => {
  if (m.at) { const d = new Date(m.at); if (!Number.isNaN(d.getTime())) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  return m.timestamp?.replace(/^Today( at)?,?\s*/i, '') ?? '';
};
const dayKey = (m: MessageItem) => (m.at ? new Date(m.at).toDateString() : '');
const dayLabel = (m: MessageItem, isAr: boolean) => {
  const d = new Date(m.at!);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return isAr ? 'اليوم' : 'Today';
  if (d.toDateString() === y.toDateString()) return isAr ? 'أمس' : 'Yesterday';
  return d.toLocaleDateString(isAr ? 'ar' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};

export const Avatar: React.FC<{ initial: string; bg?: string; text?: string; size?: number; online?: boolean }> = ({ initial, bg = 'bg-[#DFE5E7]', text = 'text-[#54656F]', size = 40, online }) => (
  <span className="relative shrink-0 inline-flex" style={{ width: size, height: size }}>
    <span className={`w-full h-full rounded-full ${bg} ${text} font-bold flex items-center justify-center`} style={{ fontSize: size * 0.42 }}>{initial}</span>
    {online && <span className="absolute bottom-0 end-0 w-3 h-3 rounded-full bg-[#25D366] border-2 border-white dark:border-[#111B21]" />}
  </span>
);

/** The ticks under a message you sent: one grey = sent, two grey = delivered, two blue = read. */
const Ticks: React.FC<{ read: boolean }> = ({ read }) =>
  read ? <CheckCheck className={`w-4 h-4 ${WA.tickRead}`} aria-label="Read" /> : <CheckCheck className={`w-4 h-4 ${WA.meta}`} aria-label="Delivered" />;

interface ThreadProps {
  messages: MessageItem[];
  isMine: (m: MessageItem) => boolean;
  /** How many of my latest messages the other side has not read yet. */
  unreadByOther: number;
  isAr: boolean;
  /** Show the sender's name on messages from others (a thread with several people). */
  showNames?: boolean;
  emptyText: string;
  notice?: string;
  className?: string;
  /** Words being searched for: marked in the messages. */
  query?: string;
  /** Scroll to this message and flash it (search results, the media sheet). Change `focusTick` to do it again. */
  focusId?: string | null;
  focusTick?: number;
  onReply?: (m: MessageItem) => void;
  /** Delete one of my messages for everyone. */
  onUnsend?: (m: MessageItem) => void;
  notify?: (msg: string) => void;
  /** How many messages were waiting unread when the chat was opened: a "N unread messages" line goes above them. */
  unreadOnOpen?: number;
  /** Ready phrases offered in an empty chat. */
  starters?: string[];
  onStarter?: (text: string) => void;
}

/** The quote shown above a reply, and above the input while writing one. */
const QuoteBox: React.FC<{ q: MessageQuote; isAr: boolean; mine?: boolean; onClick?: () => void; testId?: string }> = ({ q, isAr, onClick, testId }) => {
  const body = q.text || kindLabel(q.kind ? { kind: q.kind } : undefined, isAr, q.name) || '…';
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className="w-full text-start block mb-1.5 ps-2.5 pe-2 py-1.5 rounded-lg border-s-[3px] border-[#4F46E5] bg-black/[0.04] dark:bg-white/[0.06]" data-testid={testId}>
      <span className="block text-[11.5px] font-semibold leading-tight" style={{ color: nameColor(q.senderName) }} dir="auto">{q.senderName}</span>
      <span className="block text-[12px] leading-snug text-[#5C5975] dark:text-[#B9B5D6] line-clamp-2 mt-0.5" dir="auto">
        {q.text && q.kind ? `${q.kind === 'file' ? '📄' : q.kind === 'audio' ? '🎤' : '📷'} ` : ''}{body}
      </span>
    </Tag>
  );
};

/** The message stream: wallpaper, date pills, grouped bubbles with tails, time and read ticks, photos, documents and replies. */
export const ChatThread: React.FC<ThreadProps> = ({ messages, isMine, unreadByOther, isAr, showNames, emptyText, notice, className = '', query = '', focusId, focusTick = 0, onReply, onUnsend, notify, unreadOnOpen = 0, starters, onStarter }) => {
  const box = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const lastId = messages[messages.length - 1]?.id;
  const [viewing, setViewing] = useState<MessageItem | null>(null);
  const [selected, setSelected] = useState<MessageItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [swipe, setSwipe] = useState<{ id: string; dx: number } | null>(null);
  const touch = useRef<{ id: string; x: number; y: number; t: ReturnType<typeof setTimeout> | null; moved: boolean } | null>(null);
  const { fileStore } = useApp();

  // Open at the newest message, and follow new ones unless the reader has scrolled up.
  useLayoutEffect(() => {
    const el = box.current;
    if (el && atBottom) el.scrollTop = el.scrollHeight;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, messages.length]);
  // The first unread message from the others when the chat was opened (kept while the chat stays open).
  const [dividerId] = useState<string | null>(() => {
    if (unreadOnOpen <= 0) return null;
    const theirs = messages.filter((m) => !isMine(m) && !m.unsent);
    return theirs.length ? theirs[Math.max(0, theirs.length - unreadOnOpen)].id : null;
  });
  useEffect(() => {
    const el = box.current; if (!el) return;
    const d = dividerId ? el.querySelector<HTMLElement>('[data-testid="unread-divider"]') : null;
    if (d) el.scrollTop = Math.max(0, d.offsetTop - 12); else el.scrollTop = el.scrollHeight;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const jump = (id: string) => {
    const el = box.current?.querySelector<HTMLElement>(`[data-mid="${CSS.escape(id)}"]`);
    if (!el) { notify?.(isAr ? 'الرسالة الأصلية غير متاحة.' : 'The original message is not available.'); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
  };
  useEffect(() => { if (focusId) jump(focusId); }, [focusId, focusTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const mineIdx = useMemo(() => messages.map((m, i) => (isMine(m) ? i : -1)).filter((i) => i >= 0), [messages, isMine]);
  const unreadFrom = mineIdx.length - Math.min(unreadByOther, mineIdx.length); // my messages at or after this position are unread

  const select = (m: MessageItem) => { if (m.unsent) return; setSelected(m); setConfirmDelete(false); navigator.vibrate?.(15); };
  const canUnsend = (m: MessageItem) => !!onUnsend && isMine(m) && !m.unsent && (!m.at || Date.now() - Date.parse(m.at) < UNSEND_MS);
  const textOf = (m: MessageItem) => (isAr ? m.contentAr : m.contentEn) || m.contentEn;

  // Touch: hold to select, swipe sideways to reply (as in WhatsApp).
  const onTouchStart = (m: MessageItem) => (e: React.TouchEvent) => {
    const p = e.touches[0];
    const t = setTimeout(() => { if (touch.current && !touch.current.moved) select(m); }, 450);
    touch.current = { id: m.id, x: p.clientX, y: p.clientY, t, moved: false };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const c = touch.current; if (!c) return;
    const p = e.touches[0];
    const dx = (p.clientX - c.x) * (isAr ? -1 : 1);
    if (Math.abs(p.clientY - c.y) > 12 || Math.abs(dx) > 8) { c.moved = true; if (c.t) clearTimeout(c.t); }
    if (onReply && dx > 0 && Math.abs(p.clientY - c.y) < 30) setSwipe({ id: c.id, dx: Math.min(dx, 80) });
  };
  const onTouchEnd = (m: MessageItem) => () => {
    const c = touch.current; if (c?.t) clearTimeout(c.t);
    if (swipe && swipe.id === m.id && swipe.dx >= 60 && onReply && !m.unsent) onReply(m);
    setSwipe(null); touch.current = null;
  };

  const copy = async (m: MessageItem) => {
    try { await navigator.clipboard.writeText(textOf(m)); notify?.(isAr ? 'تم النسخ.' : 'Copied.'); } catch { notify?.(isAr ? 'تعذّر النسخ.' : 'Could not copy.'); }
    setSelected(null);
  };
  const save = async (m: MessageItem) => {
    const a = m.attachment; setSelected(null);
    if (!a) return;
    try {
      const b = a.fileId ? await getChatFile(fileStore, a.fileId) : a.src ? await (await fetch(a.src)).blob() : null;
      if (b) await saveBlob(a.name || (a.kind === 'image' ? 'photo.jpg' : a.kind === 'audio' ? 'voice-note.webm' : 'document'), b);
    } catch (e) { notify?.(e instanceof Error ? e.message : 'Could not save the file.'); }
  };

  const barBtn = 'w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center transition';
  return (
    <div className={`relative flex-1 min-h-0 ${className}`}>
      {selected && (
        <div className="absolute top-0 inset-x-0 z-10 flex items-center gap-1 px-2.5 py-2 bg-[#4F46E5] dark:bg-[#312B6B] text-white shadow-md" data-testid="msg-menu">
          <button type="button" onClick={() => setSelected(null)} className={barBtn} aria-label={isAr ? 'إلغاء التحديد' : 'Cancel'}><X className="w-5 h-5" /></button>
          {confirmDelete ? (
            <>
              <p className="flex-1 text-sm font-medium">{isAr ? 'حذف هذه الرسالة لدى الجميع؟' : 'Delete this message for everyone?'}</p>
              <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded-full text-sm hover:bg-white/15">{isAr ? 'إلغاء' : 'Cancel'}</button>
              <button type="button" onClick={() => { onUnsend?.(selected); setSelected(null); }} className="px-3 py-1.5 rounded-full text-sm font-semibold bg-white text-[#B3261E]" data-testid="msg-unsend-confirm">{isAr ? 'حذف' : 'Delete'}</button>
            </>
          ) : (
            <>
              <span className="flex-1" />
              {onReply && <button type="button" onClick={() => { onReply(selected); setSelected(null); }} className={barBtn} aria-label={isAr ? 'رد' : 'Reply'} title={isAr ? 'رد' : 'Reply'} data-testid="msg-reply"><Reply className="w-5 h-5 rtl:-scale-x-100" /></button>}
              {!!textOf(selected) && <button type="button" onClick={() => void copy(selected)} className={barBtn} aria-label={isAr ? 'نسخ' : 'Copy'} title={isAr ? 'نسخ' : 'Copy'} data-testid="msg-copy"><Copy className="w-5 h-5" /></button>}
              {selected.attachment && <button type="button" onClick={() => void save(selected)} className={barBtn} aria-label={isAr ? 'حفظ' : 'Save'} title={isAr ? 'حفظ' : 'Save'} data-testid="msg-save"><Download className="w-5 h-5" /></button>}
              {canUnsend(selected) && <button type="button" onClick={() => setConfirmDelete(true)} className={barBtn} aria-label={isAr ? 'حذف لدى الجميع' : 'Delete for everyone'} title={isAr ? 'حذف لدى الجميع' : 'Delete for everyone'} data-testid="msg-unsend"><Trash2 className="w-5 h-5" /></button>}
            </>
          )}
        </div>
      )}
      <div
        ref={box}
        onScroll={(e) => { const el = e.currentTarget; setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 60); }}
        className={`h-full overflow-y-auto overflow-x-hidden overscroll-contain px-3 sm:px-4 py-3 ${WA.wall}`}
        style={WALLPAPER}
        data-testid="chat-thread"
      >
        {notice && (
          <div className="flex justify-center mb-3">
            <p className="max-w-[90%] text-center text-[11px] leading-snug rounded-full px-3.5 py-1.5 bg-white/85 dark:bg-[#1E1B33]/90 border border-[#EAE5DC] dark:border-[#2E294D] text-[#6B6785] dark:text-[#A9A5C7] flex items-center gap-1.5 shadow-xs"><Lock className="w-3 h-3 shrink-0 text-[#4F46E5] dark:text-[#A5B4FC]" />{notice}</p>
          </div>
        )}
        {messages.length === 0 && (
          <div className="flex flex-col items-center text-center py-8 px-4" data-testid="chat-empty">
            <span className="w-14 h-14 rounded-2xl bg-white dark:bg-[#1F1C36] border border-[#EAE5DC] dark:border-[#2F2A4D] shadow-sm flex items-center justify-center text-2xl mb-3" aria-hidden="true">👋</span>
            <p className="text-[13.5px] text-[#6B6785] dark:text-[#A9A5C7] max-w-xs leading-relaxed">{emptyText}</p>
            {starters && onStarter && (
              <div className="flex flex-wrap justify-center gap-2 mt-4 max-w-sm">
                {starters.map((t) => (
                  <button key={t} type="button" onClick={() => onStarter(t)} className="px-3.5 py-2 rounded-2xl bg-white dark:bg-[#1F1C36] border border-[#E5E0D8] dark:border-[#302B50] shadow-xs text-[13px] font-medium text-[#17152B] dark:text-[#F4F2FA] hover:border-[#4F46E5]/50 hover:bg-[#EEF2FF]/50 dark:hover:bg-[#272252] active:scale-95 transition" dir="auto" data-testid="chat-starter">{t}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {messages.map((m, i) => {
          const mine = isMine(m);
          const prev = messages[i - 1];
          const newDay = !!m.at && (!prev || dayKey(prev) !== dayKey(m));
          const first = !prev || newDay || isMine(prev) !== mine || prev.senderName !== m.senderName;
          const staffOnly = m.audience === 'staff';
          const myPos = mineIdx.indexOf(i);
          const read = mine && myPos >= 0 && myPos < unreadFrom;
          const text = textOf(m);
          const isSel = selected?.id === m.id;
          const dx = swipe?.id === m.id ? swipe.dx : 0;
          const a = m.unsent ? undefined : m.attachment;
          return (
            <React.Fragment key={m.id}>
              {newDay && <div className="flex justify-center my-3"><span className="px-3 py-1 rounded-full bg-white/90 dark:bg-[#1F1C36]/90 border border-[#EAE5DC]/80 dark:border-[#2F2A4D] text-[11px] font-semibold text-[#6B6785] dark:text-[#A9A5C7] shadow-xs" data-testid="day-pill">{dayLabel(m, isAr)}</span></div>}
              {m.id === dividerId && (
                <div className="flex justify-center my-3 -mx-3 py-1 bg-[#EEF2FF]/70 dark:bg-[#25204B]/60" data-testid="unread-divider">
                  <span className="px-3 py-0.5 rounded-full bg-white dark:bg-[#1F1C36] text-[11.5px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC] shadow-xs">
                    {isAr ? (unreadOnOpen === 1 ? 'رسالة واحدة غير مقروءة' : `${unreadOnOpen} رسائل غير مقروءة`) : unreadOnOpen === 1 ? '1 unread message' : `${unreadOnOpen} unread messages`}
                  </span>
                </div>
              )}
              <div
                className={`group relative flex ${mine ? 'justify-end' : 'justify-start'} ${first ? 'mt-2.5' : 'mt-1'} -mx-3 px-3 transition-colors ${isSel || flash === m.id ? 'bg-[#4F46E5]/12' : ''}`}
                data-testid="chat-message"
                data-mid={m.id}
                data-mine={mine ? 'true' : 'false'}
                data-staff={staffOnly ? 'true' : 'false'}
                onContextMenu={(e) => { e.preventDefault(); select(m); }}
                onTouchStart={onTouchStart(m)}
                onTouchMove={onTouchMove}
                onTouchEnd={onTouchEnd(m)}
                onClick={() => { if (selected && !isSel) select(m); }}
              >
                {dx > 0 && <span className="absolute start-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/95 dark:bg-[#1F1C36] flex items-center justify-center shadow" style={{ opacity: dx / 60 }}><Reply className="w-4 h-4 text-[#4F46E5] rtl:-scale-x-100" /></span>}
                <div
                  className={`relative max-w-[85%] sm:max-w-[76%] px-3 pt-2 pb-1.5 shadow-[0_1px_2px_rgba(23,21,43,0.06)] ${staffOnly ? WA.staff : mine ? WA.sent : WA.recv} ${first ? (mine ? 'rounded-2xl rounded-te-sm' : 'rounded-2xl rounded-ts-sm') : 'rounded-2xl'}`}
                  style={dx ? { transform: `translateX(${isAr ? -dx : dx}px)` } : undefined}
                >
                  {!m.unsent && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); select(m); }} aria-label={isAr ? 'خيارات الرسالة' : 'Message options'} data-testid="msg-options" className={`absolute top-1 end-1 z-[1] w-6 h-6 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition ${staffOnly ? 'bg-[#FEF7DC] dark:bg-[#3A3114]' : mine ? 'bg-[#EEF2FF] dark:bg-[#2B265A]' : 'bg-white dark:bg-[#1F1C36]'}`}>
                      <ChevronDown className="w-3.5 h-3.5 text-[#6B6785]" />
                    </button>
                  )}
                  {!mine && first && showNames && <p className="text-[12px] font-bold leading-tight mb-1 pe-5" style={{ color: nameColor(m.senderName) }} dir="auto">{m.senderName}</p>}
                  {staffOnly && <p className="text-[11px] font-semibold text-[#8B6B00] dark:text-[#FFD279] flex items-center gap-1 mb-0.5"><Lock className="w-3 h-3" /> {isAr ? 'للفريق فقط' : 'Team only'}</p>}
                  {m.unsent ? (
                    <p className="text-[13px] italic text-[#75718F] dark:text-[#9D99B8] flex items-center gap-1.5 pe-14" data-testid="unsent"><Ban className="w-3.5 h-3.5" />{mine ? (isAr ? 'لقد حذفت هذه الرسالة' : 'You deleted this message') : (isAr ? 'تم حذف هذه الرسالة' : 'This message was deleted')}</p>
                  ) : (
                    <>
                      {m.replyTo && <QuoteBox q={m.replyTo} isAr={isAr} onClick={() => jump(m.replyTo!.id)} testId="reply-quote" />}
                      {m.goalTag && m.goalTag !== 'General Progress' && (
                        <p className="mb-1.5 ps-2 border-s-[3px] border-[#4F46E5] bg-black/[0.04] dark:bg-white/[0.06] rounded-sm text-[11.5px] py-0.5 pe-2 font-semibold text-[#4338CA] dark:text-[#A5B4FC]" dir="auto">{isAr ? tr(m.goalTag) : m.goalTag}</p>
                      )}
                      {a?.kind === 'image' && <ChatImage a={a} onOpen={() => setViewing(m)} isAr={isAr} />}
                      {a?.kind === 'file' && <DocCard a={a} onOpen={() => setViewing(m)} isAr={isAr} />}
                      {a?.kind === 'audio' && a.src && <VoiceNote src={a.src} seconds={a.seconds} isAr={isAr} />}
                    </>
                  )}
                  {/* The words and the time share the words' direction, so the time sits after the last line in English and in Arabic. */}
                  <div dir={!m.unsent && text ? textDir(text) : undefined}>
                    {!m.unsent && text && (
                      <p className="text-[14.2px] leading-[1.42] whitespace-pre-wrap break-words">
                        <RichText text={text} query={query} />
                        {/* a hidden spacer keeps the last line clear of the time */}
                        <span className="inline-block w-[4.4rem]" aria-hidden="true" />
                      </p>
                    )}
                    <span className={`float-end ${text || m.unsent ? '-mt-[14px]' : 'mt-0.5'} ms-2 flex items-center gap-0.5 text-[10.5px] leading-none tabular-nums ${WA.meta}`} dir="ltr">
                      {timeOf(m)}
                      {mine && !m.unsent && <Ticks read={read} />}
                    </span>
                    <span className="clear-both block" />
                  </div>
                </div>
              </div>
            </React.Fragment>
          );
        })}
      </div>
      {viewing?.attachment && <FileViewer a={viewing.attachment} caption={textOf(viewing)} from={isMine(viewing) ? (isAr ? 'أنت' : 'You') : viewing.senderName} isAr={isAr} notify={notify} onClose={() => setViewing(null)} />}
      {!atBottom && (
        <button type="button" aria-label={isAr ? 'إلى آخر رسالة' : 'Scroll to latest'} onClick={() => { const el = box.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); }} className="absolute bottom-3 end-3 w-9 h-9 rounded-full bg-white dark:bg-[#1F1C36] border border-[#EAE5DC] dark:border-[#2F2A4D] text-[#4F46E5] dark:text-[#A5B4FC] shadow-md flex items-center justify-center active:scale-95 transition">
          <ArrowDown className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

/* ---------------------------------------------------------------- quick replies */

const QUICK_KEY = 'nexia.quickReplies';
const QUICK_DEFAULTS: Record<'staff' | 'parent', { en: string[]; ar: string[] }> = {
  staff: {
    en: ['Thank you for the update! 🙏', 'Great progress today! 🌟', 'Please practise this at home once a day.', 'I have added a new home task for you.', 'Can we talk about this at the next session?', 'Please send a short video of how it goes at home.'],
    ar: ['شكراً على التحديث! 🙏', 'تقدّم رائع اليوم! 🌟', 'يرجى التدرّب على هذا في المنزل مرة يومياً.', 'أضفت لكم مهمة منزلية جديدة.', 'هل يمكننا الحديث عن هذا في الجلسة القادمة؟', 'يرجى إرسال فيديو قصير عن التدريب في المنزل.'],
  },
  parent: {
    en: ['Thank you! 🙏', 'We practised today at home. ✅', 'We will be a few minutes late today.', 'My child is unwell and cannot come today.', 'Can you call me when you are free?'],
    ar: ['شكراً لك! 🙏', 'تدرّبنا اليوم في المنزل. ✅', 'سنتأخر بضع دقائق اليوم.', 'طفلي مريض ولن يحضر اليوم.', 'هل يمكنك الاتصال بي عندما تكون متاحاً؟'],
  },
};
const loadQuick = (who: 'staff' | 'parent', isAr: boolean): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(`${QUICK_KEY}.${who}`) || 'null');
    if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v;
  } catch { /* fall back to the defaults */ }
  return QUICK_DEFAULTS[who][isAr ? 'ar' : 'en'];
};

/* ---------------------------------------------------------------- composer */

type Pending = { files: { file: File; url: string; photo: boolean }[] };
type ShareKind = 'goal' | 'task';

/** The WhatsApp-style input: emoji, quick replies, attach (photos, camera, documents, progress), a field that grows, and send or record. */
export const ChatComposer: React.FC<{
  onSend: (text: string, attachment?: MessageAttachment) => void;
  placeholder: string;
  isAr: boolean;
  disabled?: boolean;
  label: string;
  notify?: (msg: string) => void;
  /** Where files go. Without these the composer sends text and voice notes only. */
  childId?: string;
  contactId?: string;
  replyTo?: MessageItem | null;
  replyName?: string;
  onCancelReply?: () => void;
  /** Files dropped on the chat. */
  incoming?: { files: File[]; tick: number } | null;
}> = ({ onSend, placeholder, isAr, disabled, label, notify, childId, contactId, replyTo, replyName, onCancelReply, incoming }) => {
  const { fileStore, role, targets, homeTasks } = useApp();
  const who: 'staff' | 'parent' = role === 'parent' ? 'parent' : 'staff';
  const [text, setText] = useState('');
  const [panel, setPanel] = useState<null | 'emoji' | 'quick' | 'attach'>(null);
  const [rec, setRec] = useState<null | { seconds: number }>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [caption, setCaption] = useState('');
  const [sending, setSending] = useState(false);
  const [share, setShare] = useState<ShareKind | null>(null);
  const [quick, setQuick] = useState<string[]>(() => loadQuick(who, isAr));
  const ta = useRef<HTMLTextAreaElement>(null);
  const photoIn = useRef<HTMLInputElement>(null);
  const cameraIn = useRef<HTMLInputElement>(null);
  const docIn = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);
  const sendAfterStop = useRef(true);
  const say = (m: string) => notify?.(m);
  const canAttach = !!childId && !!contactId && !disabled;
  const grow = () => { const el = ta.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 120)}px`; };
  useEffect(grow, [text]);
  useEffect(() => () => { sendAfterStop.current = false; if (timer.current) clearInterval(timer.current); stream.current?.getTracks().forEach((t) => t.stop()); }, []);
  useEffect(() => { if (replyTo) ta.current?.focus(); }, [replyTo?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (incoming?.files.length && canAttach) pick(incoming.files); }, [incoming?.tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveQuick = (list: string[]) => { setQuick(list); try { localStorage.setItem(`${QUICK_KEY}.${who}`, JSON.stringify(list)); } catch { /* full */ } };

  const send = () => {
    const v = text.trim();
    if (!v || disabled) return;
    onSend(v);
    setText(''); setPanel(null);
  };

  /* ---- photos and documents ---- */
  const closePending = () => { pending?.files.forEach((f) => URL.revokeObjectURL(f.url)); setPending(null); setCaption(''); };
  const pick = (list: FileList | File[] | null) => {
    setPanel(null);
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const ok: Pending['files'] = [];
    for (const f of files) {
      const photo = isPhoto(f);
      if (!photo && !docMime(f)) { say(isAr ? `لا يمكن إرسال «${f.name}». أرسل صورة أو ملف PDF أو Word أو Excel أو PowerPoint.` : `“${f.name}” cannot be sent. Send a photo, or a PDF, Word, Excel or PowerPoint file.`); continue; }
      if (!photo && f.size > MAX_CHAT_BYTES) { say(isAr ? `«${f.name}» كبير جداً (الحد ${prettySize(MAX_CHAT_BYTES)}).` : `“${f.name}” is too big (limit ${prettySize(MAX_CHAT_BYTES)}).`); continue; }
      if (ok.length >= MAX_PHOTOS_AT_ONCE) { say(isAr ? `يمكن إرسال ${MAX_PHOTOS_AT_ONCE} ملفات في المرة الواحدة.` : `You can send up to ${MAX_PHOTOS_AT_ONCE} files at a time.`); break; }
      ok.push({ file: f, url: photo ? URL.createObjectURL(f) : '', photo });
    }
    if (ok.length) { setPending({ files: ok }); setCaption(text); setText(''); }
  };
  const sendPending = async () => {
    if (!pending || !childId || !contactId || sending) return;
    setSending(true);
    let sent = 0;
    try {
      for (const [i, f] of pending.files.entries()) {
        const blob = f.photo ? await shrinkPhoto(f.file) : f.file;
        const name = f.photo ? `${f.file.name.replace(/\.[^.]+$/, '') || 'photo'}.jpg` : f.file.name;
        const mime = f.photo ? 'image/jpeg' : docMime(f.file);
        if (blob.size > MAX_CHAT_BYTES) throw new Error(isAr ? `«${f.file.name}» كبير جداً.` : `“${f.file.name}” is too big.`);
        const up = await putChatFile(fileStore, { childId, contactId }, blob, name, mime);
        onSend(i === 0 ? caption.trim() : '', { kind: f.photo ? 'image' : 'file', ...up });
        sent++;
      }
      closePending();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not send the file.';
      say(sent ? (isAr ? `أُرسل ${sent}، وتعذّر الباقي: ${msg}` : `${sent} sent; the rest could not be: ${msg}`) : msg);
      if (sent) setPending((p) => (p ? { files: p.files.slice(sent) } : p));
    } finally {
      setSending(false);
    }
  };

  /* ---- share progress (staff) ---- */
  const myGoals = targets.filter((t) => t.childId === childId && t.approvalStatus === 'approved');
  const myTasks = homeTasks.filter((h) => h.childId === childId);
  const shareGoal = (id: string) => {
    const g = myGoals.find((x) => x.id === id); if (!g) return;
    const last = g.lastThreeSessions?.length ? g.lastThreeSessions.map((n) => `${n}%`).join(', ') : '';
    const status = isAr ? tr(g.status[0].toUpperCase() + g.status.slice(1)) : g.status[0].toUpperCase() + g.status.slice(1);
    const lines = isAr
      ? [`🎯 *تحديث الهدف: ${g.name}*`, `الأداء الحالي: ${g.currentPerformance}% (المطلوب ${g.criterionThreshold}%)`, `المرحلة: ${status}`, last && `آخر الجلسات: ${last}`, g.suggestedNextStep && `الخطوة التالية: ${g.suggestedNextStep}`]
      : [`🎯 *Goal update: ${g.name}*`, `Now at ${g.currentPerformance}% (aim ${g.criterionThreshold}%)`, `Stage: ${status}`, last && `Last sessions: ${last}`, g.suggestedNextStep && `Next step: ${g.suggestedNextStep}`];
    onSend(lines.filter(Boolean).join('\n'));
    setShare(null);
  };
  const shareTask = (id: string) => {
    const h = myTasks.find((x) => x.id === id); if (!h) return;
    const lines = isAr
      ? [`🏠 *مهمة منزلية: ${h.title}*`, h.instructions, `التكرار: ${tr(h.frequency)}`, h.dueDate && `حتى: ${h.dueDate}`, h.done ? '✅ تم إنجازها' : '']
      : [`🏠 *Home task: ${h.title}*`, h.instructions, `How often: ${h.frequency}`, h.dueDate && `By: ${h.dueDate}`, h.done ? '✅ Done' : ''];
    onSend(lines.filter(Boolean).join('\n'));
    setShare(null);
  };

  /* ---- voice notes ---- */
  const stopTimer = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  const startVoice = async () => {
    if (disabled || rec) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { say(isAr ? 'التسجيل الصوتي غير متاح هنا.' : 'Voice notes are not available on this device.'); return; }
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = st;
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported?.(m));
      const mr = new MediaRecorder(st, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24000 });
      chunks.current = [];
      sendAfterStop.current = true;
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunks.current.push(e.data); };
      mr.onstop = () => {
        const seconds = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
        st.getTracks().forEach((t) => t.stop());
        stream.current = null;
        if (!sendAfterStop.current) return;
        const blob = new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const src = String(reader.result);
          if (src.length > MAX_DATA_URL) { say(isAr ? 'الرسالة الصوتية طويلة جداً.' : 'That voice note is too long.'); return; }
          onSend('', { kind: 'audio', src, seconds });
        };
        reader.readAsDataURL(blob);
      };
      recorder.current = mr;
      startedAt.current = Date.now();
      mr.start(500);
      setRec({ seconds: 0 });
      timer.current = setInterval(() => {
        const sec = Math.floor((Date.now() - startedAt.current) / 1000);
        setRec({ seconds: sec });
        if (sec >= MAX_VOICE_SECONDS) endVoice(true);
      }, 250);
    } catch (e) {
      const n = (e as { name?: string })?.name;
      say(n === 'NotAllowedError' ? (isAr ? 'تم رفض إذن الميكروفون.' : 'Microphone permission was denied.') : (isAr ? 'لم يُعثر على ميكروفون.' : 'No microphone was found.'));
    }
  };
  const endVoice = (sendIt: boolean) => {
    stopTimer();
    sendAfterStop.current = sendIt;
    const mr = recorder.current;
    recorder.current = null;
    setRec(null);
    try { if (mr && mr.state !== 'inactive') mr.stop(); else stream.current?.getTracks().forEach((t) => t.stop()); } catch { /* already stopped */ }
  };

  const touchDevice = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const hasContent = !!text.trim();
  const toggle = (p: 'emoji' | 'quick' | 'attach') => setPanel((v) => (v === p ? null : p));
  const iconIn = 'w-8 sm:w-9 h-10 shrink-0 text-[#6B6785] dark:text-[#9D99B8] hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] flex items-center justify-center disabled:opacity-40 transition-colors';
  const attachItem = (Icon: typeof Camera, bg: string, text_: string, onClick: () => void, testId: string) => (
    <button type="button" onClick={onClick} className="flex flex-col items-center gap-1.5 text-[11.5px] font-medium text-[#5C5975] dark:text-[#B9B5D6] active:scale-95 transition" data-testid={testId}>
      <span className={`w-11 h-11 rounded-2xl ${bg} text-white flex items-center justify-center shadow-sm`}><Icon className="w-5 h-5" /></span>
      {text_}
    </button>
  );
  return (
    <div className="bg-white/95 dark:bg-[#1B1830]/95 border-t border-[#EAE5DC] dark:border-[#2C2747] backdrop-blur-md relative shrink-0" data-testid="chat-composer">
      <input ref={photoIn} type="file" accept={PHOTO_ACCEPT} multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} data-testid="photo-input" />
      <input ref={cameraIn} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      <input ref={docIn} type="file" accept={DOC_ACCEPT} multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} data-testid="doc-input" />

      {replyTo && !rec && (
        <div className="flex items-start gap-2 px-3 pt-2" data-testid="reply-bar">
          <div className="flex-1 min-w-0 rounded-xl bg-[#F5F2EC] dark:bg-[#252142] p-1">
            <QuoteBox q={{ ...quoteOf(replyTo), senderName: replyName || replyTo.senderName }} isAr={isAr} />
          </div>
          <button type="button" onClick={onCancelReply} aria-label={isAr ? 'إلغاء الرد' : 'Cancel reply'} className="w-8 h-8 mt-1 rounded-full text-[#6B6785] dark:text-[#9D99B8] hover:bg-black/5 flex items-center justify-center"><X className="w-4 h-4" /></button>
        </div>
      )}

      {panel === 'emoji' && !rec && (
        <div className="px-3 pt-2.5 pb-1 grid grid-cols-8 sm:grid-cols-10 gap-1 text-[22px] leading-none max-h-32 overflow-y-auto" data-testid="emoji-panel">
          {EMOJIS.map((e) => <button key={e} type="button" onClick={() => { setText((t) => `${t}${e}`); ta.current?.focus(); }} className="py-1.5 rounded-lg hover:bg-[#F4F1EA] dark:hover:bg-white/10 active:scale-90 transition" aria-label={e}>{e}</button>)}
        </div>
      )}

      {panel === 'quick' && !rec && (
        <div className="px-3 pt-2.5 pb-1 max-h-48 overflow-y-auto" data-testid="quick-panel">
          <p className="text-[11px] font-semibold text-[#6B6785] dark:text-[#9D99B8] mb-1.5">{isAr ? 'ردود سريعة — اضغط للإضافة' : 'Quick replies — tap to use'}</p>
          <div className="flex flex-wrap gap-1.5">
            {quick.map((q, i) => (
              <span key={`${q}-${i}`} className="inline-flex items-center max-w-full rounded-full bg-[#F5F2EC] dark:bg-[#252142] border border-[#E8E2D9] dark:border-[#342F58] text-[12.5px] text-[#17152B] dark:text-[#F4F2FA]">
                <button type="button" onClick={() => { setText(q); setPanel(null); ta.current?.focus(); }} className="ps-3 pe-1.5 py-1.5 truncate max-w-[16rem]" dir="auto" data-testid="quick-item">{q}</button>
                <button type="button" onClick={() => saveQuick(quick.filter((_, j) => j !== i))} aria-label={isAr ? 'إزالة' : 'Remove'} className="pe-2 ps-0.5 text-[#8B87A6] hover:text-rose-500"><X className="w-3.5 h-3.5" /></button>
              </span>
            ))}
            {hasContent && !quick.includes(text.trim()) && (
              <button type="button" onClick={() => { saveQuick([...quick, text.trim()].slice(-20)); say(isAr ? 'تم حفظ الرد السريع.' : 'Saved as a quick reply.'); }} className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#4F46E5] text-[#4F46E5] dark:text-[#A5B4FC] text-[12.5px] font-medium px-3 py-1.5" data-testid="quick-save">
                <Plus className="w-3.5 h-3.5" />{isAr ? 'احفظ ما كتبته' : 'Save what I typed'}
              </button>
            )}
          </div>
        </div>
      )}

      {panel === 'attach' && !rec && (
        <div className="px-4 pt-3 pb-2 grid grid-cols-4 gap-2" data-testid="attach-menu">
          {attachItem(Images, 'bg-[#6366F1]', isAr ? 'الصور' : 'Photos', () => photoIn.current?.click(), 'attach-photo')}
          {attachItem(Camera, 'bg-[#EC4899]', isAr ? 'الكاميرا' : 'Camera', () => cameraIn.current?.click(), 'attach-camera')}
          {attachItem(FileText, 'bg-[#0EA5E9]', isAr ? 'مستند' : 'Document', () => docIn.current?.click(), 'attach-doc')}
          {who === 'staff'
            ? attachItem(TargetIcon, 'bg-[#10B981]', isAr ? 'التقدّم' : 'Progress', () => { setPanel(null); setShare('goal'); }, 'attach-share')
            : attachItem(Home, 'bg-[#10B981]', isAr ? 'مهمة منزلية' : 'Home task', () => { setPanel(null); setShare('task'); }, 'attach-share')}
        </div>
      )}

      {rec ? (
        <div className="flex items-center gap-2.5 px-3 py-2" data-testid="voice-recording">
          <button type="button" onClick={() => endVoice(false)} aria-label={isAr ? 'إلغاء' : 'Cancel'} className="w-10 h-10 rounded-full text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center active:scale-95"><Trash2 className="w-5 h-5" /></button>
          <div className="flex-1 flex items-center gap-2 rounded-full bg-[#F5F2EC] dark:bg-[#252142] border border-[#E8E2D9] dark:border-[#342F58] px-4 py-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
            <span className="tabular-nums text-[14px] font-semibold text-[#17152B] dark:text-[#F4F2FA]" data-testid="voice-timer">{mmss(rec.seconds)}</span>
            <span className="text-xs text-[#6B6785] dark:text-[#9D99B8] ms-auto">{isAr ? `الحد ${MAX_VOICE_SECONDS} ثانية` : `max ${MAX_VOICE_SECONDS}s`}</span>
          </div>
          <button type="button" onClick={() => endVoice(true)} aria-label={isAr ? 'إرسال الرسالة الصوتية' : 'Send voice note'} data-testid="voice-send" className={`w-10 h-10 rounded-full ${WA.send} text-white flex items-center justify-center shrink-0 shadow-sm active:scale-95`}><Send className="w-4.5 h-4.5 rtl:-scale-x-100" /></button>
        </div>
      ) : (
        <form className="flex items-end gap-2 px-2.5 sm:px-3 py-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <div className="flex-1 min-w-0 flex items-end rounded-[22px] bg-[#F5F2EC] dark:bg-[#252142] border border-[#E8E2D9] dark:border-[#342F58] focus-within:border-[#4F46E5]/50 focus-within:bg-white dark:focus-within:bg-[#252142] transition-colors px-1">
            <button type="button" onClick={() => toggle('emoji')} aria-label={isAr ? 'الرموز التعبيرية' : 'Emoji'} aria-pressed={panel === 'emoji'} data-testid="emoji-toggle" className={iconIn}><Smile className="w-5 h-5" /></button>
            <textarea
              ref={ta}
              rows={1}
              value={text}
              disabled={disabled}
              onChange={(e) => { setText(e.target.value); if (e.target.value === '/') setPanel('quick'); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !touchDevice) { e.preventDefault(); send(); } if (e.key === 'Escape') { setPanel(null); onCancelReply?.(); } }}
              onPaste={(e) => { const files = Array.from(e.clipboardData?.files ?? []); if (files.length && canAttach) { e.preventDefault(); pick(files); } }}
              dir="auto"
              aria-label={label}
              placeholder={placeholder}
              className="flex-1 min-w-0 resize-none bg-transparent text-[14.5px] leading-[20px] py-[10px] px-1 outline-none border-0 text-[#17152B] dark:text-[#F4F2FA] placeholder:text-[#7C7896] dark:placeholder:text-[#9D99B8] disabled:opacity-60"
            />
            <button type="button" onClick={() => toggle('quick')} disabled={disabled} aria-label={isAr ? 'ردود سريعة' : 'Quick replies'} aria-pressed={panel === 'quick'} data-testid="quick-toggle" className={iconIn}><Zap className="w-4.5 h-4.5" /></button>
            {canAttach && <button type="button" onClick={() => toggle('attach')} aria-label={isAr ? 'إرفاق' : 'Attach'} aria-pressed={panel === 'attach'} data-testid="attach-toggle" className={iconIn}><Paperclip className="w-4.5 h-4.5 -rotate-45" /></button>}
          </div>
          {hasContent ? (
            <button type="submit" disabled={disabled} aria-label={isAr ? 'إرسال' : 'Send'} data-testid="chat-send" className={`w-10 h-10 rounded-full ${WA.send} text-white flex items-center justify-center shrink-0 shadow-sm active:scale-95 transition disabled:opacity-50`}>
              <Send className="w-4.5 h-4.5 rtl:-scale-x-100" />
            </button>
          ) : (
            <button type="button" onClick={() => void startVoice()} disabled={disabled} aria-label={isAr ? 'تسجيل رسالة صوتية' : 'Record a voice note'} data-testid="voice-start" className={`w-10 h-10 rounded-full ${WA.send} text-white flex items-center justify-center shrink-0 shadow-sm active:scale-95 transition disabled:opacity-50`}>
              <Mic className="w-4.5 h-4.5" />
            </button>
          )}
        </form>
      )}

      {pending && (
        <div className="fixed inset-0 z-[70] bg-[#0B141A] flex flex-col" role="dialog" aria-modal="true" aria-label={isAr ? 'إرسال ملفات' : 'Send files'} data-testid="media-preview">
          <div className="flex items-center gap-2 px-3 py-2.5 text-white">
            <button type="button" onClick={closePending} disabled={sending} aria-label={isAr ? 'إلغاء' : 'Cancel'} className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center"><X className="w-5 h-5" /></button>
            <p className="font-semibold text-sm flex-1">{pending.files.length === 1 ? (pending.files[0].photo ? (isAr ? 'صورة واحدة' : '1 photo') : (isAr ? 'مستند واحد' : '1 document')) : (isAr ? `${pending.files.length} ملفات` : `${pending.files.length} files`)}</p>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-3">
            <div className={`grid gap-2 ${pending.files.length > 1 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1 h-full'}`}>
              {pending.files.map((f, i) => (
                <div key={i} className={`relative rounded-lg overflow-hidden bg-white/5 flex items-center justify-center ${pending.files.length > 1 ? 'aspect-square' : 'h-full min-h-[12rem]'}`}>
                  {f.photo ? <img src={f.url} alt="" className="max-h-full max-w-full object-contain" />
                    : <div className="text-white w-full max-w-xs p-4"><DocCard a={{ kind: 'file', name: f.file.name, mime: docMime(f.file), size: f.file.size }} onOpen={() => {}} isAr={isAr} /></div>}
                  {pending.files.length > 1 && !sending && (
                    <button type="button" onClick={() => setPending((p) => { if (!p) return p; if (p.files[i].url) URL.revokeObjectURL(p.files[i].url); const files = p.files.filter((_, j) => j !== i); return files.length ? { files } : null; })} aria-label={isAr ? 'إزالة' : 'Remove'} className="absolute top-1.5 end-1.5 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center"><X className="w-4 h-4" /></button>
                  )}
                </div>
              ))}
            </div>
          </div>
          <form className="flex items-end gap-2 px-3 py-3" onSubmit={(e) => { e.preventDefault(); void sendPending(); }}>
            <textarea rows={1} value={caption} onChange={(e) => setCaption(e.target.value)} dir="auto" placeholder={isAr ? 'أضف تعليقاً…' : 'Add a caption…'} aria-label={isAr ? 'تعليق' : 'Caption'} data-testid="media-caption" className="flex-1 min-w-0 resize-none rounded-[22px] bg-[#2A3942] text-[#E9EDEF] placeholder:text-[#8696A0] text-[15px] px-4 py-[11px] outline-none" />
            <button type="submit" disabled={sending} aria-label={isAr ? 'إرسال' : 'Send'} data-testid="media-send" className={`w-12 h-12 rounded-full ${WA.send} text-white flex items-center justify-center shrink-0 active:scale-95 disabled:opacity-60`}>
              {sending ? <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" /> : <Send className="w-5 h-5 rtl:-scale-x-100" />}
            </button>
          </form>
        </div>
      )}

      {share && (
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" onClick={() => setShare(null)} data-testid="share-picker">
          <div className="w-full sm:max-w-md max-h-[75vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#111B21]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 px-4 pt-3 pb-2">
              <p className="flex-1 font-semibold text-[15px] text-[#111B21] dark:text-[#E9EDEF]">{isAr ? 'مشاركة في المحادثة' : 'Share in the chat'}</p>
              <button type="button" onClick={() => setShare(null)} aria-label={isAr ? 'إغلاق' : 'Close'} className="w-8 h-8 rounded-full hover:bg-black/5 flex items-center justify-center text-[#54656F]"><X className="w-4 h-4" /></button>
            </div>
            {who === 'staff' && (
              <div className="flex px-4 gap-2 pb-2">
                {(['goal', 'task'] as const).map((k) => (
                  <button key={k} type="button" onClick={() => setShare(k)} className={`px-3 py-1.5 rounded-full text-[13px] font-semibold transition ${share === k ? 'bg-[#4F46E5] text-white' : 'bg-[#F4F1EA] dark:bg-[#231F3D] text-[#5C5975] dark:text-[#A9A5C7]'}`}>
                    {k === 'goal' ? (isAr ? 'تقدّم هدف' : 'Goal progress') : (isAr ? 'مهمة منزلية' : 'Home task')}
                  </button>
                ))}
              </div>
            )}
            <div className="flex-1 overflow-y-auto px-2 pb-3">
              {share === 'goal' && (myGoals.length ? myGoals.map((g) => (
                <button key={g.id} type="button" onClick={() => shareGoal(g.id)} className="w-full flex items-center gap-3 px-2 py-2.5 rounded-xl hover:bg-[#F5F2EC] dark:hover:bg-[#231F3D] text-start" data-testid="share-goal">
                  <span className="w-10 h-10 rounded-full bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center shrink-0"><TargetIcon className="w-5 h-5" /></span>
                  <span className="flex-1 min-w-0"><span className="block text-[14px] font-medium truncate text-[#17152B] dark:text-[#F4F2FA]" dir="auto">{g.name}</span><span className="block text-[12px] text-[#6B6785]">{g.currentPerformance}% · {isAr ? 'المطلوب' : 'aim'} {g.criterionThreshold}%</span></span>
                </button>
              )) : <p className="text-center text-sm text-[#6B6785] py-8">{isAr ? 'لا توجد أهداف معتمدة لهذا الطفل بعد.' : 'No approved goals for this child yet.'}</p>)}
              {share === 'task' && (myTasks.length ? myTasks.map((h) => (
                <button key={h.id} type="button" onClick={() => shareTask(h.id)} className="w-full flex items-center gap-3 px-2 py-2.5 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] text-start" data-testid="share-task">
                  <span className="w-10 h-10 rounded-full bg-[#FFF3E0] dark:bg-[#3A2A10] text-[#E07B00] flex items-center justify-center shrink-0"><Home className="w-5 h-5" /></span>
                  <span className="flex-1 min-w-0"><span className="block text-[14px] font-medium truncate text-[#111B21] dark:text-[#E9EDEF]" dir="auto">{h.title}</span><span className="block text-[12px] text-[#667781]">{isAr ? tr(h.frequency) : h.frequency}{h.done ? ' · ✅' : ''}</span></span>
                </button>
              )) : <p className="text-center text-sm text-[#667781] py-8">{isAr ? 'لا توجد مهام منزلية لهذا الطفل بعد.' : 'No home tasks for this child yet.'}</p>)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ---------------------------------------------------------------- the whole conversation */

/**
 * One conversation, as in WhatsApp: header with search and "media, links and docs", the thread, and the input.
 * Holds the reply being written, the search and the dropped files, so the parts work together.
 */
export const ChatRoom: React.FC<{
  title: string;
  subtitle: string;
  avatar: React.ReactNode;
  onBack?: () => void;
  backLabel?: string;
  actions?: React.ReactNode;
  messages: MessageItem[];
  isMine: (m: MessageItem) => boolean;
  unreadByOther: number;
  isAr: boolean;
  showNames?: boolean;
  emptyText: string;
  notice?: string;
  composerLabel: string;
  placeholder: string;
  disabled?: boolean;
  childId: string;
  contactId?: string;
  notify?: (msg: string) => void;
  onSend: (text: string, attachment?: MessageAttachment, replyTo?: MessageQuote) => void;
  /** Unread messages waiting when the chat was opened. */
  unreadOnOpen?: number;
  /** Ready first messages offered in an empty chat. */
  starters?: string[];
}> = (p) => {
  const { unsendMessage } = useApp();
  const { isAr } = p;
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [hit, setHit] = useState(0);
  const [focus, setFocus] = useState<{ id: string; tick: number } | null>(null);
  const [media, setMedia] = useState(false);
  const [viewing, setViewing] = useState<MessageItem | null>(null);
  const [dropped, setDropped] = useState<{ files: File[]; tick: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => { setReplyTo(null); setSearching(false); setQuery(''); setMedia(false); }, [p.childId, p.contactId]);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => (q.length < 2 ? [] : p.messages.filter((m) => !m.unsent && (`${m.contentEn} ${m.contentAr} ${m.attachment?.name ?? ''}`.toLowerCase().includes(q)))), [p.messages, q]);
  // Newest first, like WhatsApp: the first result is the latest message.
  const current = matches.length ? matches[matches.length - 1 - Math.min(hit, matches.length - 1)] : null;
  useEffect(() => { setHit(0); }, [q]);
  useEffect(() => { if (current) setFocus((f) => ({ id: current.id, tick: (f?.tick ?? 0) + 1 })); }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const unsend = async (m: MessageItem) => {
    if (!p.contactId) return;
    const err = await unsendMessage(p.contactId, m.id);
    if (err) p.notify?.(err);
  };
  const iconBtn = 'w-8 h-8 sm:w-9 sm:h-9 rounded-full text-[#5C5975] dark:text-[#B9B5D6] hover:bg-[#F4F1EA] dark:hover:bg-white/10 active:scale-95 flex items-center justify-center transition';
  const canAttach = !!p.contactId && !p.disabled;
  return (
    <div
      className="relative flex-1 min-h-0 flex flex-col"
      onDragOver={(e) => { if (canAttach && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={(e) => { if (!canAttach) return; e.preventDefault(); setDragging(false); const files = Array.from(e.dataTransfer.files); if (files.length) setDropped((d) => ({ files, tick: (d?.tick ?? 0) + 1 })); }}
    >
      <ChatHeader
        title={p.title}
        subtitle={p.subtitle}
        avatar={p.avatar}
        onBack={p.onBack}
        backLabel={p.backLabel}
        actions={
          <>
            {p.actions}
            <button type="button" onClick={() => { setSearching((v) => !v); setQuery(''); }} className={iconBtn} aria-label={isAr ? 'بحث في المحادثة' : 'Search this chat'} title={isAr ? 'بحث في المحادثة' : 'Search this chat'} data-testid="chat-search-toggle"><Search className="w-4.5 h-4.5" /></button>
            <button type="button" onClick={() => setMedia(true)} className={iconBtn} aria-label={isAr ? 'الوسائط والمستندات' : 'Media, links and docs'} title={isAr ? 'الوسائط والمستندات' : 'Media, links and docs'} data-testid="media-toggle"><ImageIcon className="w-4.5 h-4.5" /></button>
          </>
        }
      />
      {searching && (
        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-[#FAF8F5] dark:bg-[#171429] border-b border-[#EAE5DC] dark:border-[#2C2747]">
          <Search className="w-4 h-4 text-[#7C7896] shrink-0 ms-0.5" />
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') setHit((h) => (matches.length ? (h + 1) % matches.length : 0)); if (e.key === 'Escape') { setSearching(false); setQuery(''); } }} placeholder={isAr ? 'ابحث في الرسائل…' : 'Search messages…'} aria-label={isAr ? 'ابحث في الرسائل' : 'Search messages'} className="flex-1 min-w-0 bg-transparent text-[14px] py-1 outline-none text-[#17152B] dark:text-[#F4F2FA]" data-testid="chat-search" dir="auto" />
          {q.length >= 2 && <span className="text-[12px] text-[#6B6785] tabular-nums shrink-0" data-testid="search-count">{matches.length ? `${Math.min(hit, matches.length - 1) + 1}/${matches.length}` : (isAr ? 'لا نتائج' : 'No results')}</span>}
          <button type="button" disabled={!matches.length} onClick={() => setHit((h) => (h + 1) % matches.length)} aria-label={isAr ? 'أقدم' : 'Older'} className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#5C5975] disabled:opacity-30"><ChevronUp className="w-4 h-4" /></button>
          <button type="button" disabled={!matches.length} onClick={() => setHit((h) => (h - 1 + matches.length) % matches.length)} aria-label={isAr ? 'أحدث' : 'Newer'} className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#5C5975] disabled:opacity-30"><ChevronDown className="w-4 h-4" /></button>
          <button type="button" onClick={() => { setSearching(false); setQuery(''); }} aria-label={isAr ? 'إغلاق البحث' : 'Close search'} className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#5C5975]"><X className="w-4 h-4" /></button>
        </div>
      )}
      <ChatThread
        key={`${p.childId}:${p.contactId ?? ''}`}
        unreadOnOpen={p.unreadOnOpen}
        starters={p.disabled ? undefined : p.starters}
        onStarter={(t) => p.onSend(t)}
        messages={p.messages}
        isMine={p.isMine}
        unreadByOther={p.unreadByOther}
        isAr={isAr}
        showNames={p.showNames}
        emptyText={p.emptyText}
        notice={p.notice}
        query={q.length >= 2 ? query.trim() : ''}
        focusId={focus?.id}
        focusTick={focus?.tick}
        onReply={p.disabled ? undefined : setReplyTo}
        onUnsend={p.contactId ? (m) => void unsend(m) : undefined}
        notify={p.notify}
      />
      <ChatComposer
        isAr={isAr}
        label={p.composerLabel}
        placeholder={p.placeholder}
        disabled={p.disabled}
        notify={p.notify}
        childId={p.childId}
        contactId={p.contactId}
        replyTo={replyTo}
        replyName={replyTo && p.isMine(replyTo) ? (isAr ? 'أنت' : 'You') : undefined}
        onCancelReply={() => setReplyTo(null)}
        incoming={dropped}
        onSend={(text, attachment) => { p.onSend(text, attachment, replyTo ? quoteOf(replyTo) : undefined); setReplyTo(null); }}
      />
      {media && <MediaSheet messages={p.messages} isAr={isAr} onClose={() => setMedia(false)} onOpen={(m) => setViewing(m)} onJump={(m) => { setMedia(false); setFocus((f) => ({ id: m.id, tick: (f?.tick ?? 0) + 1 })); }} />}
      {viewing?.attachment && <FileViewer a={viewing.attachment} caption={(isAr ? viewing.contentAr : viewing.contentEn) || viewing.contentEn} from={p.isMine(viewing) ? (isAr ? 'أنت' : 'You') : viewing.senderName} isAr={isAr} notify={p.notify} onClose={() => setViewing(null)} />}
      {dragging && (
        <div className="absolute inset-0 z-30 bg-[#4F46E5]/15 border-4 border-dashed border-[#4F46E5] rounded-2xl flex items-center justify-center pointer-events-none">
          <p className="px-4 py-2 rounded-full bg-white dark:bg-[#1F1C36] text-[#4F46E5] dark:text-[#A5B4FC] font-semibold shadow">{isAr ? 'أفلت الملفات للإرسال' : 'Drop files to send'}</p>
        </div>
      )}
    </div>
  );
};

/** The top bar of a conversation. */
export const ChatHeader: React.FC<{ title: string; subtitle: string; avatar: React.ReactNode; onBack?: () => void; backLabel?: string; actions?: React.ReactNode }> = ({ title, subtitle, avatar, onBack, backLabel, actions }) => (
  <div className={`flex items-center gap-2.5 px-2.5 sm:px-3.5 py-2 shrink-0 ${WA.header}`} data-testid="chat-header">
    {onBack && <button type="button" onClick={onBack} aria-label={backLabel ?? 'Back'} className="w-9 h-9 -ms-1 rounded-full text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-[#F4F1EA] dark:hover:bg-white/10 active:scale-95 flex items-center justify-center shrink-0 md:hidden transition"><ArrowLeft className="w-5 h-5 rtl:rotate-180" /></button>}
    {avatar}
    <div className="min-w-0 flex-1 leading-tight">
      <p className="font-heading font-bold text-[15px] text-[#17152B] dark:text-[#F4F2FA] truncate" dir="auto">{title}</p>
      <p className="text-[11.5px] text-[#6B6785] dark:text-[#9D99B8] truncate mt-0.5" dir="auto">{subtitle}</p>
    </div>
    {actions && <div className="flex items-center gap-0.5 shrink-0">{actions}</div>}
  </div>
);
