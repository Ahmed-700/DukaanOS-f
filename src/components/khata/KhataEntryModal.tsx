import { useQueryClient } from '@tanstack/react-query';
import { Banknote, Landmark } from 'lucide-react';
import { useEffect, useState } from 'react';
import { enqueue } from '../../db/syncEngine';
import { useLedgerGuards } from '../../hooks/useLedgerGuards';
import { adjustCustomerBalance, setCustomerDueLocal, useShop } from '../../hooks/useShopData';
import { DueDatePicker } from './DueDatePicker';
import { daysLate } from '../../lib/dueDates';
import { formatMinor, fromMinor, toMinor } from '../../lib/currency';
import { uuid } from '../../lib/validators';
import type { CustomerDetailResponse } from '../../types/api';
import type { Customer } from '../../types/database';
import { BottomSheet } from '../ui/BottomSheet';
import { NumericKeypadInput } from '../ui/NumericKeypadInput';
import { Button, Field, Input, SegmentedControl } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { t } from '../../i18n';

/** "You Gave" (credit, +balance) / "You Got" (payment, −balance). Queued via the outbox. */
export function KhataEntryModal({
  open,
  onClose,
  customer,
  kind,
}: {
  open: boolean;
  onClose: () => void;
  customer: Customer;
  kind: 'credit' | 'payment';
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const guard = useLedgerGuards();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'cash' | 'bank'>('cash');
  const [note, setNote] = useState('');
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setAmount('');
      setNote('');
      // Keep an upcoming date; a date that already passed must be chosen again.
      setDueDate(customer.due_date && daysLate(customer.due_date) <= 0 ? customer.due_date : null);
      setError(null);
      setMethod('cash');
    }
  }, [open]);

  const minor = toMinor(amount || '0');
  const balance = toMinor(customer.current_balance);
  const after = kind === 'credit' ? balance + minor : balance - minor;
  const { features } = useShop();
  const limit = features.creditLimits ? toMinor(customer.credit_limit) : 0;
  const overLimit = kind === 'credit' && limit > 0 && after > limit;

  const save = async () => {
    if (!(minor > 0)) {
      setError(t('Enter an amount'));
      return;
    }
    setSaving(true);
    try {
      const g = await guard({ customer, kind, totalMinor: minor, creditMinor: kind === 'credit' ? minor : 0 });
      if (!g.ok) return;
      const client_tx_id = uuid();
      await enqueue(
        {
          type: 'khata_entry',
          client_tx_id,
          device_created_at: new Date().toISOString(),
          customer_id: customer.id,
          entry_type: kind,
          method: kind === 'payment' ? method : 'none',
          amount: fromMinor(minor),
          note: note.trim() || null,
          credit_override_token: g.overrideToken,
          confirm_duplicate: g.confirmDuplicate,
          ...(kind === 'credit' && dueDate && dueDate !== customer.due_date ? { due_date: dueDate } : {}),
        },
        `${kind === 'credit' ? 'You gave' : 'You got'} ${formatMinor(minor)} · ${customer.name}`,
      );
      // Optimistic: list balance + ledger detail.
      const delta = kind === 'credit' ? minor : -minor;
      await adjustCustomerBalance(qc, customer.id, delta);
      if (kind === 'credit' && dueDate && dueDate !== customer.due_date) await setCustomerDueLocal(qc, customer.id, dueDate);
      qc.setQueryData<CustomerDetailResponse>(['customer', customer.id], (d) =>
        d
          ? {
              ...d,
              customer: { ...d.customer, current_balance: fromMinor(toMinor(d.customer.current_balance) + delta) },
              entries: [
                {
                  id: client_tx_id,
                  entry_type: kind,
                  method: kind === 'payment' ? method : 'none',
                  amount: fromMinor(minor),
                  balance_after: fromMinor(toMinor(d.customer.current_balance) + delta),
                  note: note.trim() || null,
                  created_at: new Date().toISOString(),
                  pending: true,
                },
                ...d.entries,
              ],
            }
          : d,
      );
      toast.success(kind === 'credit' ? t('Recorded: you gave {a}', { a: formatMinor(minor) }) : t('Recorded: you got {a}', { a: formatMinor(minor) }));
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const isCredit = kind === 'credit';
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!saving}
      title={isCredit ? t('You gave {a}', { a: customer.name }) : t('You got from {a}', { a: customer.name })}
      footer={
        <Button block size="lg" variant={isCredit ? 'rose' : 'cash'} loading={saving} onClick={() => void save()}>
          {isCredit ? t('Save credit') : t('Save payment')}
        </Button>
      }
    >
      <div className="space-y-4">
        <NumericKeypadInput
          autoFocus
          label={t('Amount')}
          value={amount}
          onChange={(v) => {
            setAmount(v);
            setError(null);
          }}
          tone={isCredit ? 'rose' : 'cash'}
          invalid={!!error}
          quickAmounts={isCredit ? [100, 500, 1000, 2000] : balance > 0 ? [Math.ceil(balance / 100)] : [500, 1000]}
        />
        {error && <p className="-mt-2 text-xs font-semibold text-rose">{error}</p>}

        {!isCredit && (
          <Field label={t('Received as')}>
            <SegmentedControl
              value={method}
              onChange={setMethod}
              options={[
                { value: 'cash', label: <><Banknote className="size-4" />{' '}{t('Cash')}</> },
                { value: 'bank', label: <><Landmark className="size-4" />{' '}{t('Bank transfer')}</> },
              ]}
            />
          </Field>
        )}

        <div className={`flex items-center justify-between rounded p-3 text-sm ${overLimit ? 'bg-rose-tint text-on-rose-tint' : 'bg-muted'}`}>
          <span className="font-semibold">{overLimit ? t('Over credit limit: owner PIN needed') : t('Balance after')}</span>
          <span className="num font-semibold">{formatMinor(after)}</span>
        </div>
        {limit > 0 && (
          <p className="num -mt-2 text-xs text-ink-muted">
            {t('Credit limit')}{' '}{formatMinor(limit)}{' '}{t('· current')}{' '}{formatMinor(balance)}
          </p>
        )}

        {isCredit && <DueDatePicker value={dueDate} onChange={setDueDate} />}

        <Field label={t('Note')} hint={t('Optional')} htmlFor="k-note">
          <Input id="k-note" maxLength={200} placeholder={isCredit ? t('e.g. Atta 10kg + Oil 2L') : t('e.g. Part payment')} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </BottomSheet>
  );
}
