import type { TFunction } from 'i18next';

/** Working minutes → whole working days, hours and minutes (a day = the working window length). */
export function splitDuration(min: number, dayMin: number): { d: number; h: number; m: number } {
  const total = Math.max(0, Math.round(min));
  const day = Math.max(1, Math.round(dayMin));
  const d = Math.floor(total / day), rest = total - d * day;
  return { d, h: Math.floor(rest / 60), m: rest % 60 };
}

/** "6 วัน 5 ชม. 39 นาที" / "6 d 5 h 39 min"; leading zero parts are dropped. */
export function formatDuration(t: TFunction, min: number, dayMin: number): string {
  if (!Number.isFinite(min)) return '—';
  const { d, h, m } = splitDuration(min, dayMin);
  const parts: string[] = [];
  if (d) parts.push(t('time.d', { n: d }));
  if (d || h) parts.push(t('time.h', { n: h }));
  parts.push(t('time.m', { n: m }));
  return parts.join(' ');
}

/** Clock time of a running job: "25 นาที 43 วินาที", "1 ชั่วโมง 10 นาที 20 วินาที" (decimals only under a minute). */
export function fmtElapsed(t: TFunction, sec: number, decimals = false): string {
  if (!Number.isFinite(sec) || sec < 0) return t('time.sec', { n: 0 });
  if (sec < 60) return t('time.sec', { n: decimals ? sec.toFixed(1) : Math.floor(sec) });
  const s = Math.floor(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const parts: string[] = [];
  if (h) parts.push(t('time.hr', { n: h }));
  if (h || m) parts.push(t('time.min', { n: m }));
  parts.push(t('time.sec', { n: r }));
  return parts.join(' ');
}
