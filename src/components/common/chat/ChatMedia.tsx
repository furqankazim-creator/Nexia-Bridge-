import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, FileSpreadsheet, FileText, Image as ImageIcon, Link2, Presentation, X } from 'lucide-react';
import type { MessageAttachment, MessageItem } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { docLabel, fileSizeText, getChatFile } from '../../../utils/chatFiles';
import { inPhoneApp, saveBlob } from '../../../utils/phoneBridge';
import { findLinks } from './richText';

/** A stored photo or document, as a link this page can show. Null while it loads; an error message if it cannot. */
export function useChatFileUrl(a?: MessageAttachment): { url: string | null; blob: Blob | null; error: string } {
  const { fileStore } = useApp();
  const [state, setState] = useState<{ url: string | null; blob: Blob | null; error: string }>({ url: a?.src ?? null, blob: null, error: '' });
  useEffect(() => {
    if (!a) return;
    if (a.src) { setState({ url: a.src, blob: null, error: '' }); return; }
    if (!a.fileId) return;
    let live = true;
    let made: string | null = null;
    setState({ url: null, blob: null, error: '' });
    getChatFile(fileStore, a.fileId)
      .then((b) => { if (!live) return; made = URL.createObjectURL(b); setState({ url: made, blob: b, error: '' }); })
      .catch((e) => live && setState({ url: null, blob: null, error: e instanceof Error ? e.message : 'Could not open the file.' }));
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [a?.src, a?.fileId, fileStore]);
  return state;
}

const docTone = (a: MessageAttachment) => {
  const l = docLabel(a);
  if (l === 'PDF') return { bg: 'bg-[#E5484D]', Icon: FileText };
  if (l.startsWith('XLS')) return { bg: 'bg-[#1D8A4E]', Icon: FileSpreadsheet };
  if (l.startsWith('PPT')) return { bg: 'bg-[#D8572A]', Icon: Presentation };
  return { bg: 'bg-[#2B66C9]', Icon: FileText };
};

/** A photo inside a bubble. */
export const ChatImage: React.FC<{ a: MessageAttachment; onOpen: () => void; isAr: boolean }> = ({ a, onOpen, isAr }) => {
  const { url, error } = useChatFileUrl(a);
  return (
    <button type="button" onClick={onOpen} className="block mb-1 -mx-1 -mt-0.5 overflow-hidden rounded-lg bg-black/5 dark:bg-white/5 min-w-[12rem]" aria-label={isAr ? 'فتح الصورة' : 'Open photo'} data-testid="chat-image">
      {url ? <img src={url} alt="" className="max-h-72 w-full object-cover" loading="lazy" />
        : <span className="flex flex-col items-center justify-center h-40 gap-1.5 text-[12px] text-[#667781]">
            <ImageIcon className={`w-7 h-7 ${error ? '' : 'animate-pulse'}`} />
            {error ? (isAr ? 'تعذّر تحميل الصورة' : 'Photo not available') : (isAr ? 'جارٍ التحميل…' : 'Loading…')}
          </span>}
    </button>
  );
};

/** A document inside a bubble: coloured type badge, name, size; tap to open. */
export const DocCard: React.FC<{ a: MessageAttachment; onOpen: () => void; isAr: boolean }> = ({ a, onOpen, isAr }) => {
  const { bg, Icon } = docTone(a);
  return (
    <button type="button" onClick={onOpen} className="w-full min-w-[13rem] mb-1 -mx-0.5 flex items-center gap-2.5 p-2 rounded-lg bg-black/[0.05] dark:bg-white/[0.07] text-start hover:bg-black/[0.08] dark:hover:bg-white/[0.1] transition" data-testid="chat-doc" aria-label={`${isAr ? 'فتح' : 'Open'} ${a.name ?? ''}`}>
      <span className={`w-10 h-11 rounded-md ${bg} text-white flex flex-col items-center justify-center shrink-0`}>
        <Icon className="w-4 h-4" />
        <span className="text-[8.5px] font-bold mt-0.5 tracking-wide">{docLabel(a)}</span>
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[13.5px] font-medium truncate" dir="auto">{a.name || (isAr ? 'مستند' : 'Document')}</span>
        <span className="block text-[11px] text-[#667781] dark:text-[#8696A0]">{[docLabel(a), fileSizeText(a.size)].filter(Boolean).join(' · ')}</span>
      </span>
      <Download className="w-4 h-4 text-[#667781] shrink-0" aria-hidden="true" />
    </button>
  );
};

/** Full screen: a photo, or a PDF in a frame. Other documents (Word, Excel) are saved or shared. */
export const FileViewer: React.FC<{ a: MessageAttachment; caption?: string; from?: string; onClose: () => void; isAr: boolean; notify?: (m: string) => void }> = ({ a, caption, from, onClose, isAr, notify }) => {
  const { url, blob, error } = useChatFileUrl(a);
  const isImg = a.kind === 'image';
  const isPdf = a.mime === 'application/pdf';
  const name = a.name || (isImg ? 'photo.jpg' : 'document');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const save = async () => {
    try {
      const b = blob ?? (url ? await (await fetch(url)).blob() : null);
      if (!b) return;
      const how = await saveBlob(name, b);
      if (how === 'download') notify?.(isAr ? 'تم التنزيل.' : 'Downloaded.');
    } catch {
      notify?.(isAr ? 'تعذّر حفظ الملف.' : 'Could not save the file.');
    }
  };
  return (
    <div className="fixed inset-0 z-[70] bg-black/95 flex flex-col" role="dialog" aria-modal="true" aria-label={name} data-testid={isImg ? 'lightbox' : 'doc-viewer'}>
      <div className="flex items-center gap-2 px-3 py-2.5 text-white">
        <button type="button" onClick={onClose} aria-label={isAr ? 'إغلاق' : 'Close'} className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center"><X className="w-5 h-5" /></button>
        <div className="flex-1 min-w-0 leading-tight">
          <p className="text-sm font-semibold truncate" dir="auto">{from || name}</p>
          {from && <p className="text-[11px] text-white/70 truncate" dir="auto">{isImg ? (isAr ? 'صورة' : 'Photo') : name}</p>}
        </div>
        {url && !inPhoneApp() && !isImg && <a href={url} target="_blank" rel="noreferrer" className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center" aria-label={isAr ? 'فتح في نافذة جديدة' : 'Open in a new tab'}><ExternalLink className="w-5 h-5" /></a>}
        {url && <button type="button" onClick={() => void save()} className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center" aria-label={inPhoneApp() ? (isAr ? 'مشاركة أو حفظ' : 'Share or save') : (isAr ? 'تنزيل' : 'Download')} data-testid="viewer-save"><Download className="w-5 h-5" /></button>}
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center p-3" onClick={onClose}>
        {error ? <p className="text-white text-sm bg-rose-600/80 rounded-xl px-4 py-3">{error}</p>
          : !url ? <p className="text-white/80 text-sm">{isAr ? 'جارٍ الفتح…' : 'Opening…'}</p>
          : isImg ? <img src={url} alt="" className="max-h-full max-w-full object-contain rounded" onClick={(e) => e.stopPropagation()} />
          : isPdf && !inPhoneApp() ? <iframe title={name} src={url} className="w-full h-full max-w-4xl rounded-lg bg-white" onClick={(e) => e.stopPropagation()} />
          : (
            <div className="text-center text-white space-y-4" onClick={(e) => e.stopPropagation()}>
              <DocCard a={a} onOpen={() => void save()} isAr={isAr} />
              <button type="button" onClick={() => void save()} className="px-5 py-2.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] font-semibold text-sm transition">{inPhoneApp() ? (isAr ? 'مشاركة أو فتح' : 'Share or open') : (isAr ? 'تنزيل الملف' : 'Download file')}</button>
            </div>
          )}
      </div>
      {caption && <p className="px-4 pb-5 pt-1 text-center text-white text-[14px] whitespace-pre-wrap" dir="auto">{caption}</p>}
    </div>
  );
};

/** Everything shared in a chat, like WhatsApp's "Media, links and docs". */
export const MediaSheet: React.FC<{ messages: MessageItem[]; isAr: boolean; onOpen: (m: MessageItem) => void; onJump: (m: MessageItem) => void; onClose: () => void }> = ({ messages, isAr, onOpen, onJump, onClose }) => {
  const [tab, setTab] = useState<'media' | 'docs' | 'links'>('media');
  const live = messages.filter((m) => !m.unsent);
  const media = live.filter((m) => m.attachment?.kind === 'image').reverse();
  const docs = live.filter((m) => m.attachment?.kind === 'file').reverse();
  const links = live.flatMap((m) => findLinks(m.contentEn || '').map((l) => ({ m, l }))).reverse();
  const tabBtn = (id: typeof tab, label: string, n: number) => (
    <button type="button" onClick={() => setTab(id)} className={`flex-1 py-2.5 text-[13px] font-bold border-b-2 transition ${tab === id ? 'border-[#4F46E5] text-[#4F46E5] dark:text-[#A5B4FC]' : 'border-transparent text-[#6B6785] dark:text-[#9D99B8]'}`} data-testid={`media-tab-${id}`}>
      {label} {n > 0 && <span className="opacity-70">({n})</span>}
    </button>
  );
  return (
    <div className="absolute inset-0 z-20 bg-white dark:bg-[#111B21] flex flex-col" data-testid="media-sheet">
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-[#E9EDEF] dark:border-[#222D34]">
        <button type="button" onClick={onClose} aria-label={isAr ? 'إغلاق' : 'Close'} className="w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1]"><X className="w-5 h-5" /></button>
        <p className="font-semibold text-[15px] text-[#111B21] dark:text-[#E9EDEF]">{isAr ? 'الوسائط والروابط والمستندات' : 'Media, links and docs'}</p>
      </div>
      <div className="flex">{tabBtn('media', isAr ? 'الصور' : 'Media', media.length)}{tabBtn('docs', isAr ? 'المستندات' : 'Docs', docs.length)}{tabBtn('links', isAr ? 'الروابط' : 'Links', links.length)}</div>
      <div className="flex-1 overflow-y-auto p-2">
        {tab === 'media' && (media.length ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-1">
            {media.map((m) => <Thumb key={m.id} m={m} onOpen={() => onOpen(m)} isAr={isAr} />)}
          </div>
        ) : <Empty text={isAr ? 'لا توجد صور في هذه المحادثة بعد.' : 'No photos in this chat yet.'} />)}
        {tab === 'docs' && (docs.length ? (
          <div className="space-y-1.5">
            {docs.map((m) => (
              <div key={m.id}>
                <DocCard a={m.attachment!} onOpen={() => onOpen(m)} isAr={isAr} />
                <p className="text-[11px] text-[#667781] px-1 -mt-0.5 mb-1" dir="auto">{m.senderName} · {m.at ? new Date(m.at).toLocaleDateString(isAr ? 'ar' : 'en-GB', { day: 'numeric', month: 'short' }) : m.timestamp}</p>
              </div>
            ))}
          </div>
        ) : <Empty text={isAr ? 'لا توجد مستندات في هذه المحادثة بعد.' : 'No documents in this chat yet.'} />)}
        {tab === 'links' && (links.length ? (
          <div className="divide-y divide-[#E9EDEF] dark:divide-[#222D34]">
            {links.map(({ m, l }, i) => (
              <div key={`${m.id}-${i}`} className="flex items-center gap-3 py-2.5 px-1">
                <span className="w-10 h-10 rounded-lg bg-[#E7F6F2] dark:bg-[#103529] text-[#00A884] flex items-center justify-center shrink-0"><Link2 className="w-5 h-5" /></span>
                <span className="flex-1 min-w-0">
                  <a href={/^https?:/i.test(l) ? l : l.includes('@') ? `mailto:${l}` : `https://${l}`} target="_blank" rel="noopener noreferrer" className="block text-[13.5px] text-[#027EB5] dark:text-[#53BDEB] truncate">{l}</a>
                  <button type="button" onClick={() => onJump(m)} className="text-[11px] text-[#667781] hover:underline" dir="auto">{m.senderName} · {isAr ? 'عرض في المحادثة' : 'show in chat'}</button>
                </span>
              </div>
            ))}
          </div>
        ) : <Empty text={isAr ? 'لا توجد روابط في هذه المحادثة بعد.' : 'No links in this chat yet.'} />)}
      </div>
    </div>
  );
};

const Thumb: React.FC<{ m: MessageItem; onOpen: () => void; isAr: boolean }> = ({ m, onOpen, isAr }) => {
  const { url } = useChatFileUrl(m.attachment);
  return (
    <button type="button" onClick={onOpen} className="aspect-square rounded-md overflow-hidden bg-black/5 dark:bg-white/5" aria-label={isAr ? 'فتح الصورة' : 'Open photo'} data-testid="media-thumb">
      {url ? <img src={url} alt="" className="w-full h-full object-cover" loading="lazy" /> : <ImageIcon className="w-6 h-6 m-auto text-[#8696A0] animate-pulse" />}
    </button>
  );
};

const Empty: React.FC<{ text: string }> = ({ text }) => <p className="text-center text-sm text-[#667781] py-12">{text}</p>;
