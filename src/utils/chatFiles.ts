import { ApiError, getApiUrl } from '../api/client';
import type { MessageAttachment } from '../types';
import { loadLocalBlob, prettySize, removeLocalBlob, saveLocalBlob, serverError, type FileStore } from './medicalFiles';

/**
 * Photos and documents sent in a chat.
 * - Signed in to a server: uploaded first (PUT /api/chat-files/:id); the message carries only the file's id.
 * - Practice version: kept on this device.
 * Opening a file asks the server again, which checks that this person can see the message.
 */

export const DOC_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const IMAGE_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
export const DOC_ACCEPT = [...Object.keys(DOC_TYPES).map((e) => `.${e}`), ...Object.values(DOC_TYPES)].join(',');
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
export const MAX_CHAT_BYTES = 10 * 1024 * 1024;
export const MAX_PHOTOS_AT_ONCE = 10;

const ext = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';
export const docMime = (f: File): string => (Object.values(DOC_TYPES).includes(f.type) ? f.type : DOC_TYPES[ext(f.name)] ?? '');
export const isPhoto = (f: File): boolean => f.type.startsWith('image/') || !!IMAGE_TYPES[ext(f.name)];

/** A short label for a document's type, as on its card: PDF, DOCX, XLSX… */
export const docLabel = (a: Pick<MessageAttachment, 'name' | 'mime'>): string => {
  const e = ext(a.name ?? '');
  if (e && e.length <= 4) return e.toUpperCase();
  return a.mime === 'application/pdf' ? 'PDF' : 'FILE';
};
export const fileSizeText = (n?: number) => (n ? prettySize(n) : '');

/** Make a photo small enough to send quickly, like WhatsApp does: at most 1600 px on its long side, as JPEG. */
export async function shrinkPhoto(file: File, maxSide = 1600, quality = 0.82): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That photo could not be read.'));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('That photo could not be read.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('That photo could not be read.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const newFileId = () => `cf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Upload (or, in the practice version, keep) a file for a chat. */
export async function putChatFile(store: FileStore, where: { childId: string; contactId: string }, blob: Blob, name: string, mime: string): Promise<{ fileId: string; name: string; mime: string; size: number }> {
  const id = newFileId();
  if (!store.server) {
    await saveLocalBlob(`chat:${id}`, new Blob([blob], { type: mime }));
    return { fileId: id, name, mime, size: blob.size };
  }
  let res: Response;
  try {
    const q = new URLSearchParams({ childId: where.childId, contactId: where.contactId, name });
    res = await fetch(`${getApiUrl()}/api/chat-files/${encodeURIComponent(id)}?${q}`, { method: 'PUT', headers: { 'content-type': mime, authorization: `Bearer ${store.token}` }, body: blob });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }
  if (!res.ok) throw await serverError(res);
  return { fileId: id, name, mime, size: blob.size };
}

// Opened files are kept for the session, so scrolling a chat does not download a photo again.
const cache = new Map<string, Promise<Blob>>();

export function getChatFile(store: FileStore, id: string): Promise<Blob> {
  const key = `${store.server ? 's' : 'l'}:${id}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const p = (async () => {
    if (!store.server) {
      const b = await loadLocalBlob(`chat:${id}`);
      if (!b) throw new ApiError(404, 'This file is not on this device.');
      return b;
    }
    let res: Response;
    try {
      res = await fetch(`${getApiUrl()}/api/chat-files/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${store.token}` } });
    } catch {
      throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
    }
    if (!res.ok) throw await serverError(res);
    return res.blob();
  })();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}

export const forgetChatFile = (store: FileStore, id: string) => {
  cache.delete(`${store.server ? 's' : 'l'}:${id}`);
  if (!store.server) void removeLocalBlob(`chat:${id}`).catch(() => {});
};

/** Read a blob as base64 (for the phone app, which saves and shares the file). */
export const blobBase64 = (b: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
