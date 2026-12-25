import { getLocale, t } from '../i18n';
/** Urdu shows month names in Urdu; English and Roman Urdu use English month names. */
export const dateLocale = () => (getLocale() === 'ur' ? 'ur-PK' : 'en-GB');
const dShort = new Intl.DateTimeFormat(dateLocale(), { day: 'numeric', month: 'short' });
const dTime = new Intl.DateTimeFormat(getLocale() === 'ur' ? 'ur-PK' : 'en-US', { hour: 'numeric', minute: '2-digit' });
const dFull = new Intl.DateTimeFormat(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });

/** 'YYYY-MM-DD' is a calendar day in the shop's timezone, not UTC midnight. */
function toDate(d: string | number | Date) {
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [y, m, day] = d.split('-').map(Number);
    return new Date(y!, m! - 1, day!);
  }
  return new Date(d);
}

export const shortDate = (d: string | Date) => dShort.format(toDate(d));
export const timeOf = (d: string | Date) => dTime.format(toDate(d));
export const fullDate = (d: string | Date) => dFull.format(toDate(d));

export function relativeDay(d: string | number | Date) {
  const date = new Date(d);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return t('Today, {time}', { time: timeOf(date) });
  if (date.toDateString() === y.toDateString()) return t('Yesterday, {time}', { time: timeOf(date) });
  return `${shortDate(date)}, ${timeOf(date)}`;
}

/** YYYY-MM-DD in local time. */
export function isoDay(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}
