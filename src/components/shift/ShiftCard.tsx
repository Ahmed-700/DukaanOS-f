import { useQueryClient } from '@tanstack/react-query';
import { Clock, LogIn, LogOut, Users } from 'lucide-react';
import { useState } from 'react';
import { api, ApiError } from '../../lib/apiClient';
import { formatMinor, formatMoney, toMinor } from '../../lib/currency';
import { relativeDay, timeOf } from '../../lib/dates';
import type { ShiftBreakdown, ShiftRow, ShiftStatus } from '../../types/api';
import { BottomSheet } from '../ui/BottomSheet';
import { NumericKeypadInput } from '../ui/NumericKeypadInput';
import { Button, Card, Field, Pill, Textarea } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { t } from '../../i18n';

/**
 * Shift cash handover for the signed-in member: when the shift started the drawer should
 * have held X; now / at the end it should hold Y. Both cashiers see the last handover, so
 * the evening cashier can compare against what the morning cashier left.
 */
export function ShiftCard({ status, shiftLabel }: { status: ShiftStatus; shiftLabel?: string | null }) {
  const [sheet, setSheet] = useState<'start' | 'end' | null>(null);
  const cur = status.current;
  const last = status.last_handover;

  return (
    <Card className="animate-rise-in md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-muted">
            <Clock className="size-4" /> {cur ? t('Your shift is on') : t('Your shift')}
          </p>
          {shiftLabel && <p className="num mt-0.5 text-xs text-ink-muted">{t('Scheduled')}{' '}{shiftLabel}</p>}
        </div>
        {cur ? <Pill tone="cash">{t('Since')}{' '}{timeOf(cur.started_at)}</Pill> : <Pill>{t('Not started')}</Pill>}
      </div>

      {cur ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded bg-muted p-3">
              <p className="text-xs text-ink-muted">{t('Expected cash when you started')}</p>
              <p className="num text-lg font-bold">{formatMoney(cur.start_expected_cash)}</p>
              {cur.start_counted_cash && <p className="num text-xs text-ink-muted">{t('You counted')}{' '}{formatMoney(cur.start_counted_cash)}</p>}
            </div>
            <div className="rounded bg-primary-tint p-3 text-on-primary-tint">
              <p className="text-xs">{t('Expected cash now')}</p>
              <p className="num text-lg font-bold">{formatMoney(status.expected_cash_now)}</p>
            </div>
          </div>
          <p className="num mt-2 text-xs text-ink-muted">
            {t('Your cash this shift:')}{' '}<b className="text-ink">{formatMoney(cur.so_far.net_cash, { sign: true })}</b>{' '}{t('(sales')}{' '}{formatMoney(cur.so_far.cash_sales)}
            {toMinor(cur.so_far.cash_collected) > 0 && ` + khata ${formatMoney(cur.so_far.cash_collected)}`}
            {toMinor(cur.so_far.cash_expenses) > 0 && ` − expenses ${formatMoney(cur.so_far.cash_expenses)}`}
            {toMinor(cur.so_far.cash_refunds) > 0 && ` − refunds ${formatMoney(cur.so_far.cash_refunds)}`})
          </p>
          <Button block variant="secondary" className="mt-3" icon={<LogOut className="size-4" />} onClick={() => setSheet('end')}>
            {t('End my shift')}
          </Button>
        </>
      ) : (
        <>
          <div className="mt-3 rounded bg-primary-tint p-3 text-on-primary-tint">
            <p className="text-xs">{t('Expected cash in drawer right now')}</p>
            <p className="num text-2xl font-bold">{formatMoney(status.expected_cash_now)}</p>
          </div>
          {last && <HandoverLine row={last} />}
          <Button block className="mt-3" icon={<LogIn className="size-4" />} disabled={status.day_closed} onClick={() => setSheet('start')}>
            {status.day_closed ? t('Day is closed') : t('Start my shift')}
          </Button>
        </>
      )}

      <StartShiftSheet open={sheet === 'start'} onClose={() => setSheet(null)} expected={status.expected_cash_now} />
      {cur && <EndShiftSheet open={sheet === 'end'} onClose={() => setSheet(null)} status={status} />}
    </Card>
  );
}

function HandoverLine({ row }: { row: ShiftRow }) {
  return (
    <p className="mt-2 text-xs text-ink-muted">
      {t('Last handover:')}{' '}<b className="text-ink">{row.member_name ?? t('A team member')}</b>{' '}{t('ended')}{' '}{relativeDay(row.ended_at!)}{' '}{t('with')}{' '}
      <b className="num text-ink">{formatMoney(row.end_expected_cash!)}</b>{' '}{t('expected')}
      {row.end_counted_cash && (
        <>
          {' '}
          {t('(counted')}{' '}<span className="num">{formatMoney(row.end_counted_cash)}</span>)
        </>
      )}
      .
    </p>
  );
}

function useRefreshShift() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
    void qc.invalidateQueries({ queryKey: ['shifts'] });
  };
}

function StartShiftSheet({ open, onClose, expected }: { open: boolean; onClose: () => void; expected: string }) {
  const toast = useToast();
  const refresh = useRefreshShift();
  const [counted, setCounted] = useState('');
  const [busy, setBusy] = useState(false);
  const diff = counted ? toMinor(counted) - toMinor(expected) : null;

  const start = async () => {
    setBusy(true);
    try {
      const r = await api<ShiftRow>('/shifts/start', { body: { counted_cash: counted || null } });
      toast.success(t('Shift started. Expected cash: {a}', { a: formatMoney(r.start_expected_cash) }));
      refresh();
      setCounted('');
      onClose();
    } catch (e) {
      toast.error((e as ApiError).isNetwork ? 'Starting a shift needs internet' : (e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      size="sm"
      title={t('Start my shift')}
      footer={
        <Button block size="lg" loading={busy} icon={<LogIn className="size-5" />} onClick={() => void start()}>
          {t('Start shift')}
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="rounded bg-primary-tint p-3 text-on-primary-tint">
          <p className="text-sm">{t('The drawer should have')}</p>
          <p className="num text-3xl font-bold">{formatMoney(expected)}</p>
        </div>
        <NumericKeypadInput label={t('Cash you counted (optional)')} value={counted} onChange={setCounted} />
        {diff !== null && diff !== 0 && (
          <p className={`rounded p-3 text-sm font-semibold ${diff < 0 ? 'bg-rose-tint text-on-rose-tint' : 'bg-amber-tint text-on-amber-tint'}`}>
            {formatMinor(Math.abs(diff))} {diff < 0 ? 'short' : 'extra'}{' '}{t('compared to expected. Tell the owner before you start.')}
          </p>
        )}
      </div>
    </BottomSheet>
  );
}

function EndShiftSheet({ open, onClose, status }: { open: boolean; onClose: () => void; status: ShiftStatus }) {
  const toast = useToast();
  const refresh = useRefreshShift();
  const cur = status.current!;
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<(ShiftRow & { breakdown: ShiftBreakdown }) | null>(null);
  const diff = counted ? toMinor(counted) - toMinor(status.expected_cash_now) : null;

  const end = async () => {
    if (diff !== null && diff !== 0 && note.trim().length < 3) return toast.error(t('Add a short note about the difference'));
    setBusy(true);
    try {
      const r = await api<ShiftRow & { breakdown: ShiftBreakdown }>('/shifts/end', { body: { counted_cash: counted || null, note: note.trim() || null } });
      setResult(r);
      refresh();
    } catch (e) {
      toast.error((e as ApiError).isNetwork ? 'Ending a shift needs internet' : (e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setResult(null);
    setCounted('');
    setNote('');
    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={close}
      dismissible={!busy}
      title={result ? t('Shift ended') : t('End my shift')}
      footer={
        result ? (
          <Button block size="lg" onClick={close}>
            {t('Done')}
          </Button>
        ) : (
          <Button block size="lg" variant="rose" loading={busy} icon={<LogOut className="size-5" />} onClick={() => void end()}>
            {t('End shift')}
          </Button>
        )
      }
    >
      {result ? (
        <div className="space-y-2 text-sm">
          <Row label={t('Expected when you started ({a})', { a: timeOf(result.started_at) })} value={formatMoney(result.start_expected_cash)} />
          <Row label={t('Expected when you ended ({a})', { a: timeOf(result.ended_at!) })} value={formatMoney(result.end_expected_cash!)} strong />
          <Row label={t('Your cash during the shift')} value={formatMoney(result.breakdown.net_cash, { sign: true })} />
          {result.end_counted_cash && <Row label={t('You counted')} value={formatMoney(result.end_counted_cash)} />}
          <p className="pt-2 text-xs text-ink-muted">{t('The next cashier will see these figures when they start.')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded bg-muted p-3">
              <p className="text-xs text-ink-muted">{t('When you started')}</p>
              <p className="num text-lg font-bold">{formatMoney(cur.start_expected_cash)}</p>
            </div>
            <div className="rounded bg-primary-tint p-3 text-on-primary-tint">
              <p className="text-xs">{t('Expected now')}</p>
              <p className="num text-lg font-bold">{formatMoney(status.expected_cash_now)}</p>
            </div>
          </div>
          <p className="num text-xs text-ink-muted">{t('Your cash this shift:')}{' '}{formatMoney(cur.so_far.net_cash, { sign: true })}</p>
          <NumericKeypadInput label={t('Cash you counted (optional)')} value={counted} onChange={setCounted} />
          {diff !== null && diff !== 0 && (
            <>
              <p className={`rounded p-3 text-sm font-semibold ${diff < 0 ? 'bg-rose-tint text-on-rose-tint' : 'bg-amber-tint text-on-amber-tint'}`}>
                {formatMinor(Math.abs(diff))} {diff < 0 ? 'short' : 'extra'}
              </p>
              <Field label={t('What happened?')} hint={t('Required')} htmlFor="shift-note">
                <Textarea id="shift-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. Gave Rs 50 change from pocket')} />
              </Field>
            </>
          )}
        </div>
      )}
    </BottomSheet>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 rounded bg-muted px-3 py-2 ${strong ? 'font-semibold' : ''}`}>
      <span>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}

/** Today's shifts for everyone: start/end expected cash side by side. */
export function ShiftsTodayCard({ shifts }: { shifts: ShiftRow[] }) {
  return (
    <Card>
      <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold">
        <Users className="size-5 text-primary" />{' '}{t('Shifts today')}
      </h2>
      {shifts.length ? (
        <ul className="divide-y divide-line">
          {shifts.map((s) => (
            <li key={s.id} className="py-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{s.member_name ?? t('Team member')}</span>
                {s.ended_at ? <Pill>{t('Ended')}{' '}{timeOf(s.ended_at)}</Pill> : <Pill tone="cash">{t('On shift')}</Pill>}
              </div>
              <p className="num mt-0.5 text-xs text-ink-muted">
                {timeOf(s.started_at)}{' '}{t('start')}{' '}{formatMoney(s.start_expected_cash)}
                {s.ended_at && (
                  <>
                    {' '}
                    → {timeOf(s.ended_at)}{' '}{t('end')}{' '}{formatMoney(s.end_expected_cash!)}
                    {s.end_counted_cash && ` (counted ${formatMoney(s.end_counted_cash)})`}
                    {s.shift_cash_in && ` ${t('· their cash {a}', { a: formatMoney(s.shift_cash_in, { sign: true }) })}`}
                  </>
                )}
              </p>
              {s.end_note && <p className="mt-0.5 text-xs italic text-ink-muted">“{s.end_note}”</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-3 text-sm text-ink-muted">{t('No shifts started today.')}</p>
      )}
    </Card>
  );
}
