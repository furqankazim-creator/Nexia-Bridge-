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
  | { type: 'file'; name: string; mime: string; text: string };

export const parsePhoneRequest = (raw: string): PhoneRequest | null => {
  try {
    const m = JSON.parse(raw) as Partial<PhoneRequest>;
    if (m.type === 'print' && typeof m.html === 'string' && m.html) return { type: 'print', html: m.html, name: typeof m.name === 'string' ? m.name : 'document' };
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
