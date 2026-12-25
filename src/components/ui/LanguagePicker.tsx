import { Languages } from 'lucide-react';
import { getLocale, LOCALES, setLocale, t, type Locale } from '../../i18n';

/** English / Roman Urdu / اردو. Saved on this device; the app reloads in the new language. */
export function LanguagePicker({ compact = false }: { compact?: boolean }) {
  const current = getLocale();
  if (compact) {
    return (
      <label className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
        <Languages className="size-4" aria-hidden />
        <span className="sr-only">{t('Language')}</span>
        <select
          className="rounded border border-line bg-card px-2 py-1 text-sm text-ink"
          value={current}
          onChange={(e) => setLocale(e.target.value as Locale)}
          aria-label={t('Language')}
        >
          {LOCALES.map((l) => (
            <option key={l.value} value={l.value} lang={l.value === 'ur' ? 'ur' : undefined}>
              {l.native}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div role="radiogroup" aria-label={t('Language')} className="grid grid-cols-3 gap-2">
      {LOCALES.map((l) => (
        <button
          key={l.value}
          type="button"
          role="radio"
          aria-checked={current === l.value}
          lang={l.value === 'ur' ? 'ur' : undefined}
          onClick={() => current !== l.value && setLocale(l.value)}
          className={`pressable flex h-12 items-center justify-center rounded border text-sm font-semibold ${
            current === l.value ? 'border-primary bg-primary-tint text-on-primary-tint' : 'border-line bg-card text-ink'
          }`}
        >
          {l.native}
        </button>
      ))}
    </div>
  );
}
