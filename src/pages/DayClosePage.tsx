import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Lock } from 'lucide-react';
import { useState } from 'react';
import { useElevation } from '../components/auth/PinLockModal';
import { ShiftsTodayCard } from '../components/shift/ShiftCard';
import { NumericKeypadInput } from '../components/ui/NumericKeypadInput';
import { Button, Card, Field, PageHeader, Pill, Textarea } from '../components/ui/primitives';
import { SkeletonBlock } from '../components/ui/SkeletonList';
import { useToast } from '../components/ui/Toast';
import { useShop } from '../hooks/useShopData';
import { useSyncStatus } from '../hooks/useSyncStatus';
import { api, ApiError } from '../lib/apiClient';
import { formatMinor, formatMoney, toMinor } from '../lib/currency';
import { fullDate, shortDate } from '../lib/dates';
import type { ShiftRow } from '../types/api';
import type { DayFigures } from '../types/database';
import { t } from '../i18n';

/** 60-second day close: count the drawer, explain any difference, lock with PIN. */
export default function DayClosePage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { role, features: shopFeatures } = useShop();
  const { withElevation } = useElevation();
  const { pending } = useSyncStatus();
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const today = useQuery({ queryKey: ['closing', 'today'], queryFn: () => api<DayFigures>('/closings/today'), refetchInterval: 30_000 });
  const history = useQuery({
    queryKey: ['closing', 'history'],
    queryFn: async () => (await api<{ closings: Array<{ business_date: string; expected_cash: string; counted_cash: string; variance: string; variance_note: string | null }> }>('/closings')).closings,
  });

  const shiftsOn = shopFeatures.shifts;
  const shifts = useQuery({ queryKey: ['shifts', 'today'], enabled: shiftsOn, queryFn: async () => (await api<{ shifts: ShiftRow[] }>('/shifts')).shifts });
  const f = today.data;
  const expected = f ? toMinor(f.expected_cash) : 0;
  const countedMinor = counted ? toMinor(counted) : null;
  const variance = countedMinor === null ? null : countedMinor - expected;
  const needsNote = variance !== null && variance !== 0;

  const lock = async () => {
    if (!f || countedMinor === null) return;
    if (needsNote && note.trim().length < 3) return toast.error(t('Add a short note explaining the difference'));
    setBusy(true);
    try {
      const r = await withElevation('Lock day closing', () =>
        api('/closings', { body: { counted_cash: counted, expected_cash_seen: f.expected_cash, variance_note: needsNote ? note.trim() : null } }),
      );
      if (!r) return;
      toast.success(`${shortDate(f.business_date)} locked`);
      await qc.invalidateQueries({ queryKey: ['closing'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'EXPECTED_CHANGED') {
        toast.warning(t('New entries just came in. Check the updated expected cash'));
        await today.refetch();
      } else toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t('60s Day Close')} subtitle={f ? fullDate(f.business_date) : undefined} />
      {today.isLoading || !f ? (
        <SkeletonBlock className="h-72 rounded-md" />
      ) : f.closing ? (
        <Card className="animate-rise-in text-center">
          <CheckCircle2 className="mx-auto mb-2 size-10 text-cash-accent" />
          <p className="font-display text-xl">{t('Day locked')}</p>
          <div className="num mt-3 grid grid-cols-3 gap-2 text-sm">
            <div>
              <p className="text-xs text-ink-muted">{t('Expected')}</p>
              <p className="font-semibold">{formatMoney(f.expected_cash)}</p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">{t('Counted')}</p>
              <p className="font-semibold">{formatMoney(f.closing.counted_cash)}</p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">{t('Variance')}</p>
              <p className={`font-semibold ${toMinor(f.closing.variance) < 0 ? 'text-rose' : toMinor(f.closing.variance) > 0 ? 'text-cash' : ''}`}>
                {formatMoney(f.closing.variance, { sign: true })}
              </p>
            </div>
          </div>
          {f.closing.variance_note && <p className="mt-3 rounded bg-muted p-3 text-sm">“{f.closing.variance_note}”</p>}
        </Card>
      ) : (
        <>
          <Card className="animate-rise-in">
            <div className="space-y-1.5 rounded bg-muted p-3 text-sm">
              <Row label={t('Opening float')} value={formatMoney(f.opening_float)} />
              <Row label={t('Cash sales')} value={`+${formatMoney(f.cash_sales)}`} tone="cash" />
              <Row label={t('Khata collected (cash)')} value={`+${formatMoney(f.cash_payments_in)}`} tone="cash" />
              <Row label={t('Expenses paid')} value={`−${formatMoney(f.cash_expenses)}`} tone="rose" />
              {toMinor(f.cash_refunds) > 0 && <Row label={t('Cash refunds')} value={`−${formatMoney(f.cash_refunds)}`} tone="rose" />}
              {toMinor(f.cash_supplier_payments ?? '0') > 0 && <Row label={t('Paid to suppliers (cash)')} value={`−${formatMoney(f.cash_supplier_payments!)}`} tone="rose" />}
              <div className="mt-1 border-t border-line pt-1.5">
                <Row label={t('Expected cash')} value={formatMoney(f.expected_cash)} strong />
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-2 text-xs text-ink-muted">
              <span className="num">{t('Bank today')}{' '}{formatMinor(toMinor(f.bank_sales) + toMinor(f.bank_payments_in))}</span>
              <span className="num">{t('· Khata given')}{' '}{formatMoney(f.credit_sales)}</span>
              <span>· {f.invoice_count}{' '}{t('bills')}</span>
            </div>
            {pending > 0 && (
              <p className="mt-3 rounded bg-amber-tint p-3 text-sm font-semibold text-on-amber-tint">
                {pending === 1
                  ? t('1 entry is still queued on this device. Sync before closing so the expected cash is right.')
                  : t('{n} entries are still queued on this device. Sync before closing so the expected cash is right.', { n: pending })}
              </p>
            )}

            <div className="mt-4">
              <NumericKeypadInput autoFocus label={t('Counted cash in drawer')} value={counted} onChange={setCounted} invalid={needsNote && !note} />
            </div>
            {variance !== null && (
              <div
                className={`mt-3 flex items-center justify-between rounded p-3 font-semibold ${
                  variance === 0 ? 'bg-cash-tint text-on-cash-tint' : variance < 0 ? 'bg-rose-tint text-on-rose-tint' : 'bg-amber-tint text-on-amber-tint'
                }`}
                role="status"
              >
                <span>{t('Variance')}</span>
                <span className="num text-lg">
                  {variance === 0 ? t('Exact match') : `${formatMinor(variance, { sign: true })} ${variance < 0 ? 'short' : 'over'}`}
                </span>
              </div>
            )}
            {needsNote && (
              <div className="mt-3">
                <Field label={t('Why is there a difference?')} hint={t('Required')} htmlFor="v-note">
                  <Textarea id="v-note" maxLength={300} placeholder={t('e.g. Gave Rs 50 change from pocket')} value={note} onChange={(e) => setNote(e.target.value)} invalid={note.trim().length < 3} />
                </Field>
              </div>
            )}
          </Card>
          <div className="mt-4">
            {role === 'owner' ? (
              <Button block size="lg" icon={<Lock className="size-5" />} loading={busy} disabled={countedMinor === null || (needsNote && note.trim().length < 3)} onClick={() => void lock()}>
                {t('Lock closing')}
              </Button>
            ) : (
              <p className="rounded bg-muted p-3 text-center text-sm text-ink-muted">{t('Only the owner can lock the day.')}</p>
            )}
          </div>
        </>
      )}

      {shifts.data && shifts.data.length > 0 && (
        <div className="mt-6">
          <ShiftsTodayCard shifts={shifts.data} />
        </div>
      )}

      {history.data && history.data.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-lg font-semibold">{t('Past closings')}</h2>
          <ul className="divide-y divide-line rounded-md border border-line bg-card">
            {history.data.map((c) => {
              const v = toMinor(c.variance);
              return (
                <li key={c.business_date} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{fullDate(c.business_date)}</p>
                    {c.variance_note && <p className="truncate text-xs text-ink-muted">{c.variance_note}</p>}
                  </div>
                  <p className="num text-sm">{formatMoney(c.counted_cash)}</p>
                  <Pill tone={v === 0 ? 'cash' : v < 0 ? 'rose' : 'amber'} className="num">
                    {v === 0 ? t('Exact') : formatMinor(v, { sign: true })}
                  </Pill>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function Row({ label, value, tone, strong }: { label: string; value: string; tone?: 'cash' | 'rose'; strong?: boolean }) {
  const c = tone === 'cash' ? 'text-cash dark:text-cash-accent' : tone === 'rose' ? 'text-rose dark:text-rose-accent' : '';
  return (
    <div className={`flex justify-between ${strong ? 'text-base font-semibold' : ''}`}>
      <span className={tone ? c : ''}>{label}</span>
      <span className={`num ${c}`}>{value}</span>
    </div>
  );
}
