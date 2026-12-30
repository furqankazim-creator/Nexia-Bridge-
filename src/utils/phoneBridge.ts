/**
 * Printing and saving files from inside the phone app.
 *
 * The phone app shows this web app in a web view. A web view cannot open a print window or download a file,
 * so the page hands the work to the app (see App.tsx), which makes the PDF or file and opens the share sheet.
 * In a normal browser nothing changes: the print window and the download work as before.
 */
type Bridge = { postMessage(message: string): void };
const bridge = (): Bridge | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { ReactNativeWebView?: Bridge }).ReactNativeWebView);

export const inPhoneApp = (): boolean => !!bridge();

/** What the app is asked to do. App.tsx reads these. */
export type PhoneRequest =
  | { type: 'print'; html: string; name: string }
  | { type: 'file'; name: string; mime: string; text: string }
  | { type: 'blob'; name: string; mime: string; base64: string };

export const parsePhoneRequest = (raw: string): PhoneRequest | null => {
  try {
    const m = JSON.parse(raw) as Partial<PhoneRequest>;
    if (m.type === 'print' && typeof m.html === 'string' && m.html) return { type: 'print', html: m.html, name: typeof m.name === 'string' ? m.name : 'document' };
    if (m.type === 'blob' && typeof m.base64 === 'string' && m.base64 && typeof m.name === 'string' && m.name) return { type: 'blob', name: m.name, mime: typeof m.mime === 'string' ? m.mime : 'application/octet-stream', base64: m.base64 };
    if (m.type === 'file' && typeof m.text === 'string' && typeof m.name === 'string' && m.name) return { type: 'file', name: m.name, mime: typeof m.mime === 'string' ? m.mime : 'text/plain', text: m.text };
  } catch { /* not ours */ }
  return null;
};

/** Print or save as PDF a full HTML document. Returns 'blocked' only when a browser refused the print window. */
export function printHtml(html: string, name = 'document'): 'app' | 'window' | 'blocked' {
  const b = bridge();
  if (b) { b.postMessage(JSON.stringify({ type: 'print', html, name } satisfies PhoneRequest)); return 'app'; }
  const w = window.open('', '_blank');
  if (!w) return 'blocked';
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
  return 'window';
}

/** Print the screen as it is now. */
export function printThisPage(name = 'page'): 'app' | 'window' {
  const b = bridge();
  if (b) { b.postMessage(JSON.stringify({ type: 'print', html: `<!doctype html>${document.documentElement.outerHTML}`, name } satisfies PhoneRequest)); return 'app'; }
  window.print();
  return 'window';
}

/** Save a text file (for example a CSV). In the phone app the share sheet opens; in a browser it downloads. */
export function saveTextFile(name: string, text: string, mime = 'text/plain;charset=utf-8'): 'app' | 'download' {
  const b = bridge();
  if (b) { b.postMessage(JSON.stringify({ type: 'file', name, mime: mime.split(';')[0], text } satisfies PhoneRequest)); return 'app'; }
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  return 'download';
}

/** Save or share a file the person opened (a chat photo or document). In the phone app the share sheet opens. */
export async function saveBlob(name: string, blob: Blob): Promise<'app' | 'download'> {
  const b = bridge();
  if (b) {
    const base64 = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
    b.postMessage(JSON.stringify({ type: 'blob', name, mime: blob.type || 'application/octet-stream', base64 } satisfies PhoneRequest));
    return 'app';
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'download';
}

/** What the phone app tells the page: this phone's push token, and which alert was tapped (see App.tsx). */
export type PhoneNews = { pushToken?: string; openAlert?: { id?: string; type?: string; childId?: string | null; contactId?: string | null } };

/** Hear from the phone app. Calls back at once with anything it already said. In a browser nothing happens. */
export function listenToPhone(handler: (news: PhoneNews) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const w = window as unknown as { __nexiaPhone?: PhoneNews };
  // A tapped alert is acted on once; the push token stays for later listeners.
  const take = (news: PhoneNews) => {
    handler(news);
    if (news.openAlert && w.__nexiaPhone) delete w.__nexiaPhone.openAlert;
  };
  if (w.__nexiaPhone) take({ ...w.__nexiaPhone });
  const on = (e: Event) => take((e as CustomEvent<PhoneNews>).detail ?? {});
  window.addEventListener('nexia-phone', on);
  return () => window.removeEventListener('nexia-phone', on);
}

/** This phone's push token, once the app has handed it over. */
export const phonePushToken = (): string | null =>
  (typeof window === 'undefined' ? null : (window as unknown as { __nexiaPhone?: PhoneNews }).__nexiaPhone?.pushToken) ?? null;
