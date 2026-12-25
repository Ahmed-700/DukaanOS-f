import { CalendarClock } from 'lucide-react';
import { DUE_PRESETS, formatDue, maxDueIso, todayIso } from '../../lib/dueDates';
import { t } from '../../i18n';

/**
 * Optional "pay by" date: quick choices plus any date. Nothing chosen = no date.
 * Value is YYYY-MM-DD or null.
 */
export function DueDatePicker({ value, onChange, label = 'Pay by' }: { value: string | null; onChange: (v: string | null) => void; label?: string }) {
  const presetDates = DUE_PRESETS.map((p) => p.date());
  const custom = value && !presetDates.includes(value);
  const chip = (active: boolean) =>
    `pressable h-10 rounded-full border px-3 text-sm font-semibold ${active ? 'border-primary bg-primary-tint text-on-primary-tint' : 'border-line bg-card text-ink'}`;
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold">
        <CalendarClock className="size-4 text-ink-muted" /> {label} <span className="font-normal text-ink-muted">{t('(optional)')}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={chip(!value)} onClick={() => onChange(null)}>
          {t('No date')}
        </button>
        {DUE_PRESETS.map((p, i) => (
          <button key={p.key} type="button" className={chip(value === presetDates[i])} onClick={() => onChange(presetDates[i]!)}>
            {p.label}
          </button>
        ))}
        <label className={`${chip(!!custom)} relative inline-flex cursor-pointer items-center`}>
          {custom ? formatDue(value!) : t('Pick date')}
          <input
            type="date"
            aria-label={t('Pick a pay-by date')}
            className="absolute inset-0 cursor-pointer opacity-0"
            min={todayIso()}
            max={maxDueIso()}
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value || null)}
          />
        </label>
      </div>
      {value && <p className="mt-1.5 text-xs text-ink-muted">{t('Customer promises to pay by')}{' '}{formatDue(value)}{t('. You’ll see a reminder if it passes.')}</p>}
    </div>
  );
}
