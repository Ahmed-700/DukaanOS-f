import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileImage, Paperclip, Plus, Wallet, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { PhotoSourcePicker } from '../components/upload/PhotoSourcePicker';
import { BottomSheet } from '../components/ui/BottomSheet';
import { FilterPills } from '../components/ui/FilterPills';
import { NumericKeypadInput } from '../components/ui/NumericKeypadInput';
import { Button, Card, EmptyState, Field, Input, PageHeader, Pill, SegmentedControl } from '../components/ui/primitives';
import { SkeletonList } from '../components/ui/SkeletonList';
import { useToast } from '../components/ui/Toast';
import { db } from '../db/indexedDb';
import { enqueue } from '../db/syncEngine';
import { useShop } from '../hooks/useShopData';
import { api, ApiError } from '../lib/apiClient';
import { formatMinor, formatMoney, fromMinor, toMinor } from '../lib/currency';
import { relativeDay } from '../lib/dates';
import { formatBytes, type CompressedImage } from '../lib/imageCompressor';
import { uuid } from '../lib/validators';
import type { ExpensesResponse } from '../types/api';
import type { Expense } from '../types/database';
import { t } from '../i18n';

type Cat = Expense['category'];
const CATS: Array<{ value: Cat | 'all'; label: string }> = [
  { value: 'all', label: t('All') },
  { value: 'supplier', label: t('Supplier') },
  { value: 'rent', label: t('Rent') },
  { value: 'utilities', label: t('Bills') },
  { value: 'salary', label: t('Salary') },
  { value: 'transport', label: t('Transport') },
  { value: 'other', label: t('Other') },
];

export default function ExpensesPage() {
  const [params, setParams] = useSearchParams();
  const { role, can } = useShop();
  const [cat, setCat] = useState<Cat | 'all'>('all');
  const [adding, setAdding] = useState(params.get('new') === '1');
  const [viewBill, setViewBill] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['expenses', cat],
    queryFn: () => api<ExpensesResponse>(`/expenses?category=${cat}&days=30`),
  });
  const total = (q.data?.expenses ?? []).reduce((a, e) => a + toMinor(e.amount), 0);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={can('expenses.view_all') ? t('Expenses') : t('My expenses')}
        subtitle={
          <>
            {t('Last 30 days')}{' '}<span className="num font-semibold text-rose dark:text-rose-accent">{formatMinor(total)}</span>
          </>
        }
        action={
          <Button icon={<Plus className="size-5" />} onClick={() => setAdding(true)}>
            <span className="hidden sm:inline">{t('Add expense')}</span>
          </Button>
        }
      />
      <div className="mb-3">
        <FilterPills label={t('Expense category')} value={cat} onChange={setCat} options={CATS} />
      </div>
      {q.isLoading ? (
        <SkeletonList rows={5} />
      ) : !q.data?.expenses.length ? (
        <Card>
          <EmptyState icon={<Wallet className="size-6" />} title={t('No expenses')} body={t('Record cash paid out so the day close adds up.')} action={<Button onClick={() => setAdding(true)}>{t('Add expense')}</Button>} />
        </Card>
      ) : (
        <ul className="divide-y divide-line rounded-md border border-line bg-card">
          {q.data.expenses.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {CATS.find((c) => c.value === e.category)?.label}
                  {e.vendor_name && <span className="font-normal text-ink-muted"> · {e.vendor_name}</span>}
                </p>
                <p className="text-xs text-ink-muted">
                  {relativeDay(e.spent_at)} · {e.paid_from === 'cash' ? t('From drawer') : t('Bank')}
                  {e.note && ` · ${e.note}`}
                </p>
              </div>
              {e.bills.length > 0 &&
                (role === 'owner' ? (
                  <button type="button" onClick={() => setViewBill(e.bills[0]!.id)} className="pressable" aria-label={t('View supplier bill')}>
                    <Pill tone="primary">
                      <Paperclip className="size-3" />{' '}{t('Bill')}
                    </Pill>
                  </button>
                ) : (
                  <Pill>
                    <Paperclip className="size-3" />
                  </Pill>
                ))}
              <p className="num font-semibold text-rose dark:text-rose-accent">−{formatMoney(e.amount)}</p>
            </li>
          ))}
        </ul>
      )}
      <ExpenseSheet
        open={adding}
        onClose={() => {
          setAdding(false);
          if (params.get('new')) setParams({}, { replace: true });
        }}
      />
      <BillViewer billId={viewBill} onClose={() => setViewBill(null)} />
    </div>
  );
}

function ExpenseSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const { can } = useShop();
  const toast = useToast();
  const [category, setCategory] = useState<Cat>('supplier');
  const [amount, setAmount] = useState('');
  const [paidFrom, setPaidFrom] = useState<'cash' | 'bank'>('cash');
  const [vendor, setVendor] = useState('');
  const [billNo, setBillNo] = useState('');
  const [note, setNote] = useState('');
  const [bill, setBill] = useState<CompressedImage | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setCategory('supplier');
      setAmount('');
      setPaidFrom('cash');
      setVendor('');
      setBillNo('');
      setNote('');
      setBill(null);
    }
  }, [open]);

  const save = async () => {
    const minor = toMinor(amount || '0');
    if (!(minor > 0)) return toast.error(t('Enter an amount'));
    setSaving(true);
    try {
      const client_tx_id = uuid();
      // Bill photo rides along: stored locally and uploaded once the expense has synced,
      // so this works offline too.
      if (bill) {
        await (await db()).put('pendingUploads', { client_tx_id, blob: bill.blob, vendor_name: vendor.trim() || null, bill_number: billNo.trim() || null });
      }
      await enqueue(
        {
          type: 'expense',
          client_tx_id,
          device_created_at: new Date().toISOString(),
          category,
          amount: fromMinor(minor),
          paid_from: paidFrom,
          vendor_name: vendor.trim() || null,
          note: note.trim() || null,
        },
        `Expense ${formatMinor(minor)}${vendor ? ` · ${vendor}` : ''}`,
      );
      bill?.revoke();
      toast.success(`Expense ${formatMinor(minor)} recorded`);
      setTimeout(() => void qc.invalidateQueries({ queryKey: ['expenses'] }), 800);
      onClose();
    } catch (e) {
      toast.error((e as ApiError).message ?? 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!saving}
      title={t('Add expense')}
      footer={
        <Button block size="lg" variant="rose" loading={saving} onClick={() => void save()}>
          {t('Save expense')}
        </Button>
      }
    >
      <div className="space-y-4">
        <NumericKeypadInput autoFocus label={t('Amount')} tone="rose" value={amount} onChange={setAmount} />
        <Field label={t('Category')}>
          <div className="flex flex-wrap gap-2">
            {CATS.slice(1).map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setCategory(c.value as Cat)}
                className={`pressable h-10 rounded-full border px-4 text-sm font-semibold ${category === c.value ? 'border-primary bg-primary text-white' : 'border-line bg-card'}`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </Field>
        {can('expenses.bank') ? (
          <Field label={t('Paid from')}>
            <SegmentedControl
              value={paidFrom}
              onChange={setPaidFrom}
              options={[
                { value: 'cash', label: t('Cash drawer') },
                { value: 'bank', label: t('Bank') },
              ]}
            />
          </Field>
        ) : (
          <p className="rounded bg-muted p-3 text-sm text-ink-muted">{t('Paid from the cash drawer')}</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={category === 'supplier' ? t('Distributor') : t('Paid to')} hint={t('Optional')} htmlFor="e-vendor">
            <Input id="e-vendor" maxLength={80} value={vendor} onChange={(e) => setVendor(e.target.value)} />
          </Field>
          <Field label={t('Bill no.')} hint={t('Optional')} htmlFor="e-billno">
            <Input id="e-billno" mono maxLength={40} value={billNo} onChange={(e) => setBillNo(e.target.value)} />
          </Field>
        </div>
        <Field label={t('Note')} hint={t('Optional')} htmlFor="e-note">
          <Input id="e-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {bill ? (
          <div className="flex items-center gap-3 rounded-md border border-line p-2">
            <img src={bill.url} alt={t('Supplier bill')} className="size-16 rounded object-cover" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="flex items-center gap-1 font-semibold">
                <FileImage className="size-4" />{' '}{t('Bill photo attached')}
              </p>
              <p className="num text-xs text-ink-muted">{formatBytes(bill.size)}</p>
            </div>
            <button
              type="button"
              aria-label={t('Remove bill photo')}
              onClick={() => {
                bill.revoke();
                setBill(null);
              }}
              className="pressable grid size-10 place-items-center rounded-full hover:bg-muted"
            >
              <X className="size-4" />
            </button>
          </div>
        ) : (
          <PhotoSourcePicker label={t('Supplier bill photo (optional)')} onConfirm={setBill} />
        )}
      </div>
    </BottomSheet>
  );
}

export function BillViewer({ billId, onClose }: { billId: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['bill-image', billId], enabled: !!billId, queryFn: () => api<{ url: string }>(`/bills/${billId}/image`) });
  return (
    <BottomSheet open={!!billId} onClose={onClose} title={t('Supplier bill')} size="lg">
      <div className="grid min-h-60 place-items-center overflow-hidden rounded-md border border-line bg-muted">
        {q.data ? <img src={q.data.url} alt={t('Supplier bill')} className="max-h-[70dvh] w-auto object-contain" /> : q.isError ? <p className="text-sm text-rose">{(q.error as Error).message}</p> : <div className="skeleton h-60 w-full" />}
      </div>
      <p className="mt-2 text-center text-xs text-ink-muted">{t('Private link, expires in 2 minutes.')}</p>
    </BottomSheet>
  );
}
