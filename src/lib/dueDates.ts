import { t } from '../i18n';
import { dateLocale } from './dates';
/**
 * "Pay by" dates on udhaar. Dates are plain YYYY-MM-DD in the phone's local calendar
 * (the shop's timezone in practice).
 */
const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => isoDay(new Date());

const addDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return isoDay(d);
};
const firstOfNextMonth = () => {
  const d = new Date();
  return isoDay(new Date(d.getFullYear(), d.getMonth() + 1, 1));
};

export const DUE_PRESETS = [
  { key: '7d', label: t('1 week'), date: () => addDays(7) },
  { key: '15d', label: t('15 days'), date: () => addDays(15) },
  { key: '1st', label: t('1st of next month'), date: firstOfNextMonth },
] as const;

/** Whole days past the due date (0 or less = not late yet). */
export function daysLate(due: string, today = todayIso()) {
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000);
}

/** "1 Jan" (this year) or "1 Jan 2028". */
export function formatDue(due: string) {
  const d = new Date(`${due}T00:00:00`);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** Short status for chips: "Late 3 days", "Due today", "Due 1 Jan". */
export function dueLabel(due: string) {
  const late = daysLate(due);
  if (late > 0) return late === 1 ? t('Late 1 day') : t('Late {n} days', { n: late });
  if (late === 0) return t('Due today');
  return t('Due {date}', { date: formatDue(due) });
}

export const maxDueIso = () => addDays(365);
