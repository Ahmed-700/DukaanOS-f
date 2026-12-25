import { Search, UserPlus } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useCustomers } from '../../hooks/useShopData';
import { formatMoney, toMinor } from '../../lib/currency';
import type { Customer } from '../../types/database';
import { BottomSheet } from '../ui/BottomSheet';
import { Input } from '../ui/primitives';
import { SkeletonList } from '../ui/SkeletonList';
import { CustomerFormSheet } from './CustomerFormSheet';
import { AgingChip, initials } from './CustomerRow';
import { t } from '../../i18n';

export function CustomerPicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (c: Customer) => void;
}) {
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const { data, isLoading } = useCustomers('all', '');
  const [adding, setAdding] = useState(false);
  const needle = dq.trim().toLowerCase();
  const list = (data ?? []).filter((c) => !needle || c.name.toLowerCase().includes(needle) || (c.phone ?? '').includes(needle));

  return (
    <>
      <BottomSheet open={open && !adding} onClose={onClose} title={t('Choose customer')}>
        <div className="sticky top-0 z-10 -mx-1 bg-card px-1 pb-3">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
            <Input data-autofocus placeholder={t('Search name or phone')} className="ps-10" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="pressable mt-2 flex h-12 w-full items-center gap-3 rounded border border-dashed border-primary/50 px-3 font-semibold text-primary hover:bg-primary-tint"
          >
            <UserPlus className="size-5" /> {q.trim() ? `Add "${q.trim()}"` : t('New customer')}
          </button>
        </div>
        {isLoading ? (
          <SkeletonList rows={4} />
        ) : (
          <ul className="divide-y divide-line">
            {list.map((c) => {
              const bal = toMinor(c.current_balance);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onPick(c)}
                    className="pressable flex w-full items-center gap-3 py-3 text-start hover:bg-muted/60"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-tint text-xs font-bold text-on-primary-tint">{initials(c.name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{c.name}</span>
                      <span className="flex items-center gap-1.5">
                        {c.phone && <span className="num text-xs text-ink-muted">{c.phone}</span>}
                        <AgingChip aging={c.aging} days={c.aging_days} />
                      </span>
                    </span>
                    {bal !== 0 && (
                      <span className={`num text-sm font-semibold ${bal > 0 ? 'text-rose dark:text-rose-accent' : 'text-cash dark:text-cash-accent'}`}>
                        {formatMoney(c.current_balance)}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
            {!list.length && <li className="py-8 text-center text-sm text-ink-muted">{t('No customers found')}</li>}
          </ul>
        )}
      </BottomSheet>
      <CustomerFormSheet
        open={adding}
        initialName={q.trim()}
        onClose={() => setAdding(false)}
        onCreated={(c) => {
          setAdding(false);
          onPick(c);
        }}
      />
    </>
  );
}
