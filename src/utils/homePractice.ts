import type { HomePracticeLog, PracticeRating } from '../types';

/** The person's own calendar day (not UTC), as yyyy-mm-dd. */
export const localDay = (d: Date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** The last `n` days, oldest first, ending today. */
export const lastDays = (n = 7, today: Date = new Date()): string[] =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (n - 1 - i));
    return localDay(d);
  });

export const RATING: Record<PracticeRating, { en: string; ar: string; dot: string; chip: string }> = {
  independent: { en: 'On their own', ar: 'باستقلالية', dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800' },
  help: { en: 'With help', ar: 'بمساعدة', dot: 'bg-amber-400', chip: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800' },
  not_yet: { en: "Couldn't yet", ar: 'لم يتمكن بعد', dot: 'bg-rose-400', chip: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' },
};
export const RATINGS: PracticeRating[] = ['independent', 'help', 'not_yet'];

/** A task's check-ins, newest first. */
export const logsFor = (logs: HomePracticeLog[], taskId: string): HomePracticeLog[] =>
  logs.filter((l) => l.taskId === taskId).sort((a, b) => b.date.localeCompare(a.date));

/** How many of the last 7 days have a check-in. */
export const weekCount = (logs: HomePracticeLog[], taskId: string): number => {
  const days = new Set(lastDays(7));
  return logs.filter((l) => l.taskId === taskId && days.has(l.date)).length;
};

/** Days per week the task asks for, from its frequency label. */
export const weeklyGoal = (frequency: string): number | null => {
  if (/daily/i.test(frequency)) return 7;
  const m = /(\d+)\s*(?:[×x]|days?\b)/i.exec(frequency); // "3× per week", "5 days a week"
  if (m) return Number(m[1]);
  if (/weekly/i.test(frequency)) return 1;
  return null;
};

const MAX_PHOTO_CHARS = 220_000; // the server takes up to 230 000

/** Shrink a photo to a small JPEG data URL that fits in one check-in. Throws if it cannot be made small enough. */
export async function shrinkPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That photo could not be opened.'));
      i.src = url;
    });
    for (const [side, quality] of [[960, 0.72], [800, 0.62], [640, 0.55], [480, 0.5]] as const) {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length <= MAX_PHOTO_CHARS) return data;
    }
    throw new Error('That photo is too large.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
