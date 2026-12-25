import { ChevronRight, CloudUpload } from 'lucide-react';
import { Link } from 'react-router';
import { useShop } from '../../hooks/useShopData';
import { formatMinor, toMinor } from '../../lib/currency';
import { daysLate, dueLabel } from '../../lib/dueDates';
import type { AgingBucket, Customer } from '../../types/database';
import { Pill } from '../ui/primitives';
import { t } from '../../i18n';

export function AgingChip({ aging, days }: { aging: AgingBucket | null; days?: number | null }) {
  if (!aging || aging === 'current') return null;
  const tone = aging === '30d+' ? 'rose' : aging === '15d' ? 'amber' : 'muted';
  return (
    <Pill tone={tone} className="num">
      <span title={days != null ? t('Oldest unpaid credit: {a} days', { a: days }) : undefined}>{aging}</span>
    </Pill>
  );
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export function CreditMeter({ balance, limit }: { balance: string; limit: string }) {
  const l = toMinor(limit);
  if (l <= 0) return null;
  const pct = Math.min(100, Math.max(0, (toMinor(balance) / l) * 100));
  const tone = pct >= 100 ? 'bg-rose' : pct >= 80 ? 'bg-amber-accent' : 'bg-cash-accent';
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="meter" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={t('Credit limit used')}>
      <div className={`h-full origin-left rounded-full ${tone}`} style={{ transform: `scaleX(${pct / 100})`, transition: 'transform 220ms var(--ease-out-soft)' }} />
    </div>
  );
}

export function CustomerRow({ c }: { c: Customer }) {
  const bal = toMinor(c.current_balance);
  const { features } = useShop();
  const overLimit = features.creditLimits && toMinor(c.credit_limit) > 0 && bal > toMinor(c.credit_limit);
  return (
    <Link to={`/khata/${c.id}`} className="pressable flex items-center gap-3 px-4 py-3 hover:bg-muted/60">
      <div className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-tint text-sm font-bold text-on-primary-tint">{initials(c.name)}</div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate font-semibold">{c.name}</p>
          {c.pending && <CloudUpload className="size-3.5 shrink-0 text-amber-accent" aria-label={t('Not synced yet')} />}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
          {c.phone && <span className="num min-w-0 max-w-full truncate text-xs text-ink-muted">{c.phone}</span>}
          <AgingChip aging={c.aging} days={c.aging_days} />
          {overLimit && <Pill tone="rose">{t('Over limit')}</Pill>}
          {c.due_date && bal > 0 && <Pill tone={daysLate(c.due_date) > 0 ? 'rose' : 'muted'}>{dueLabel(c.due_date)}</Pill>}
        </div>
      </div>
      <div className="shrink-0 text-end">
        <p className={`num text-base font-semibold ${bal > 0 ? 'text-rose dark:text-rose-accent' : bal < 0 ? 'text-cash dark:text-cash-accent' : 'text-ink-muted'}`}>
          {formatMinor(Math.abs(bal))}
        </p>
        <p className="text-[0.6875rem] font-semibold uppercase tracking-wide text-ink-muted">{bal > 0 ? t('Due') : bal < 0 ? t('Advance') : t('Settled')}</p>
      </div>
      <ChevronRight className="size-4 shrink-0 text-ink-muted" />
    </Link>
  );
}
