import { dateLocale } from '../../lib/dates';
import { CalendarClock } from 'lucide-react';
import { ps, t } from '../../i18n';

export const LINK_DAY_OPTIONS = [1, 2, 3, 4, 5, 6, 7] as const;

/**
 * Required "how long should this link work" choice (1–7 days). Nothing is pre-selected,
 * so the shopkeeper makes a deliberate choice every time.
 */
export function LinkValidityPicker({
  value,
  onChange,
  error,
  who = 'The customer',
}: {
  value: number | null;
  onChange: (days: number) => void;
  error?: string | null;
  /** Who opens the link, for the "can open it until" line. */
  who?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 flex w-full items-baseline justify-between text-sm font-semibold">
        <span className="flex items-center gap-1.5">
          <CalendarClock className="size-4 text-primary" />{' '}{t('Link active for')}
        </span>
        <span className="text-xs font-medium text-ink-muted">{t('Required · 1–7 days')}</span>
      </legend>
      <div role="radiogroup" aria-label={t('Link active for')} aria-invalid={!!error || undefined} className="grid grid-cols-7 gap-1.5">
        {LINK_DAY_OPTIONS.map((d) => (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={value === d}
            aria-label={`${d} day${d === 1 ? '' : ps()}`}
            onClick={() => onChange(d)}
            className={`pressable num flex h-12 flex-col items-center justify-center rounded border text-base font-semibold leading-none ${
              value === d ? 'border-primary bg-primary text-white' : error ? 'border-rose bg-card' : 'border-line bg-card hover:bg-muted'
            }`}
          >
            {d}
            <span className={`mt-0.5 font-sans text-[0.625rem] font-medium ${value === d ? 'text-white/80' : 'text-ink-muted'}`}>{d === 1 ? 'day' : 'days'}</span>
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-semibold text-rose">
          {error}
        </p>
      ) : (
        value && (
          <p className="mt-1 text-xs text-ink-muted">
            {who}{' '}{t('can open it until')}{' '}
            {new Date(Date.now() + value * 86_400_000).toLocaleString(dateLocale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.
          </p>
        )
      )}
    </fieldset>
  );
}
