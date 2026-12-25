import { Delete } from 'lucide-react';
import { forwardRef, useId } from 'react';
import { currencySymbol, formatMinor, toMinor } from '../../lib/currency';
import { t } from '../../i18n';

/** Keep only digits and one dot with <= 2 decimals. */
export function sanitizeAmount(raw: string) {
  let s = raw.replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  s = s.replace(/^0+(?=\d)/, '');
  return s.slice(0, 13);
}

interface Props {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  quickAmounts?: number[];
  invalid?: boolean;
  tone?: 'default' | 'cash' | 'rose';
  autoFocus?: boolean;
  id?: string;
  placeholder?: string;
}

/**
 * Oversized mono amount entry. Uses the native decimal keypad on phones (fastest for
 * shopkeepers) with optional quick-amount chips.
 */
export const NumericKeypadInput = forwardRef<HTMLInputElement, Props>(function NumericKeypadInput(
  { value, onChange, label, quickAmounts, invalid, tone = 'default', autoFocus, id, placeholder = '0' },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const color = tone === 'cash' ? 'text-cash dark:text-cash-accent' : tone === 'rose' ? 'text-rose dark:text-rose-accent' : 'text-ink';
  return (
    <div>
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-semibold">
          {label}
        </label>
      )}
      <div
        className={`flex h-16 items-center rounded border-2 bg-card px-4 transition-[border-color] duration-100 focus-within:border-primary ${
          invalid ? 'border-rose' : 'border-line'
        }`}
      >
        <span className={`num me-2 text-2xl font-bold ${color}`}>{currencySymbol()}</span>
        <input
          ref={ref}
          id={inputId}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          autoFocus={autoFocus}
          data-autofocus={autoFocus || undefined}
          aria-invalid={invalid || undefined}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(sanitizeAmount(e.target.value))}
          className={`num min-w-0 flex-1 bg-transparent text-[1.75rem] font-bold leading-[34px] tracking-[-0.5px] outline-none placeholder:text-ink-muted/40 ${color}`}
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label={t('Clear amount')}
            className="pressable grid size-10 place-items-center rounded-full text-ink-muted hover:bg-muted"
          >
            <Delete className="size-5" />
          </button>
        )}
      </div>
      {quickAmounts && quickAmounts.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {quickAmounts.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => onChange(String(a))}
              className={`pressable num h-9 rounded-full border px-3 text-sm font-semibold ${
                toMinor(value) === a * 100 ? 'border-primary bg-primary-tint text-on-primary-tint' : 'border-line bg-card'
              }`}
            >
              {formatMinor(a * 100, { symbol: false })}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
