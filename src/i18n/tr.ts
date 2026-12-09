import { singular } from '../utils/plural';
import { ADMIN_AR } from './adminAr';
import { SUPERVISOR_AR } from './supervisorAr';

// Where both list a text, the administrator wording is kept.
const DICTIONARY: Record<string, string> = { ...SUPERVISOR_AR, ...ADMIN_AR };

let arabic = false;
/** Set by the app before its screens are drawn. */
export const setUiLanguage = (language: 'en' | 'ar') => { arabic = language === 'ar'; };
export const uiLocale = (english: string) => (arabic ? 'ar-SA-u-ca-gregory-nu-latn' : english);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Entries with {0}, {1} ... become patterns; the most specific are tried first.
const PATTERNS = Object.keys(DICTIONARY)
  .filter((key) => /\{\d\}/.test(key))
  .sort((a, b) => b.replace(/\{\d\}/g, '').length - a.replace(/\{\d\}/g, '').length)
  .map((key) => ({ re: new RegExp(`^${escape(key).replace(/\\\{\d\\\}/g, '([\\s\\S]*?)')}$`), ar: DICTIONARY[key], order: [...key.matchAll(/\{(\d)\}/g)].map((m) => Number(m[1])) }));

const known = (s: string) => (Object.prototype.hasOwnProperty.call(DICTIONARY, s) ? DICTIONARY[s] : null);

/** The Arabic for an English text, or null when there is none. */
export function arabicFor(english: string): string | null {
  const exact = known(english);
  if (exact !== null) return exact;
  for (const p of PATTERNS) {
    const m = p.re.exec(english);
    if (!m) continue;
    const values: string[] = [];
    p.order.forEach((slot, i) => { values[slot] = known(m[i + 1]) ?? m[i + 1]; });
    return p.ar.replace(/\{(\d)\}/g, (_, n) => values[Number(n)] ?? '');
  }
  return null;
}

/** Show a text in the language of the app. Names and other people's words are not in the list, so stay as written. */
export const isArabicUi = () => arabic;

export function tr(text: string): string {
  if (!text) return text;
  if (!arabic) return singular(text);
  const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  return before + (arabicFor(core) ?? core) + after;
}
