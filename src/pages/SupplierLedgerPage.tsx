import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, Banknote, PackagePlus, Pencil, Phone, Scale, Send, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useElevation } from '../components/auth/PinLockModal';
import { PurchaseDetailSheet, SupplierFormSheet } from '../components/suppliers/SupplierParts';
import { OpenOrders } from '../components/suppliers/OpenOrders';
import { BottomSheet } from '../components/ui/BottomSheet';
import { useConfirm } from '../components/ui/ConfirmDialog';
import { NumericKeypadInput } from '../components/ui/NumericKeypadInput';
import { Button, Card, EmptyState, Field, Input, SegmentedControl } from '../components/ui/primitives';
import { SkeletonList } from '../components/ui/SkeletonList';
import { useToast } from '../components/ui/Toast';
import { api, ApiError } from '../lib/apiClient';
import { formatMinor, formatMoney, fromMinor, toMinor } from '../lib/currency';
import { relativeDay } from '../lib/dates';
import { uuid } from '../lib/validators';
import type { Supplier, SupplierEntry } from '../types/api';
import { t } from '../i18n';

/** One supplier's khata: what you bought, what you paid, what you still owe. */
export default function SupplierLedgerPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const q = useQuery({
    queryKey: ['supplier', id],
    enabled: !!id,
    queryFn: () => api<{ supplier: Supplier; entries: SupplierEntry[] }>(`/suppliers/${id}`),
  });
  const [paying, setPaying] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [openPurchase, setOpenPurchase] = useState<string | null>(null);

  if (q.isLoading) return <SkeletonList rows={6} />;
  if (q.isError || !q.data) return <Card className="text-sm text-rose">{(q.error as Error)?.message ?? t('Supplier not found')}</Card>;
  const { supplier: s, entries } = q.data;
  const bal = toMinor(s.current_balance);

  const remove = async () => {
    if (!(await confirm({ title: `Remove ${s.name}?`, body: t('Their history stays in your records.'), confirmLabel: t('Remove'), tone: 'rose' }))) return;
    try {
      await api(`/suppliers/${s.id}`, { method: 'PATCH', body: { is_active: false } });
      await qc.invalidateQueries({ queryKey: ['suppliers'] });
      navigate('/more/suppliers', { replace: true });
    } catch (e) {
      toast.error((e as ApiError).message);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Card>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl leading-tight">{s.name}</h1>
            {s.phone && (
              <a href={`tel:${s.phone}`} className="num mt-1 inline-flex items-center gap-1 text-sm text-ink-muted underline">
                <Phone className="size-3.5" /> {s.phone}
              </a>
            )}
            {s.notes && <p className="mt-1 text-sm text-ink-muted">{s.notes}</p>}
          </div>
          <div className="shrink-0 text-end">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{bal > 0 ? t('You owe') : bal < 0 ? t('Advance paid') : t('Settled')}</p>
            <p className={`num text-[1.75rem] font-bold leading-tight ${bal > 0 ? 'text-rose dark:text-rose-accent' : bal < 0 ? 'text-cash dark:text-cash-accent' : ''}`}>
              {formatMinor(Math.abs(bal))}
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Link to={`/more/purchases/new?supplier=${s.id}`}>
            <Button block icon={<PackagePlus className="size-5" />}>
              {t('New purchase')}
            </Button>
          </Link>
          <Button block variant="cash" icon={<Banknote className="size-5" />} onClick={() => setPaying(true)}>
            {t('Pay supplier')}
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Link to={`/more/reorder?supplier=${s.id}`}>
            <Button size="sm" variant="secondary" icon={<Send className="size-4" />}>
              {t('Send order')}
            </Button>
          </Link>
          <Button size="sm" variant="ghost" icon={<Scale className="size-4" />} onClick={() => setAdjusting(true)}>
            {t('Correct balance')}
          </Button>
          <Button size="sm" variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>
            {t('Edit')}
          </Button>
          {bal === 0 && (
            <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>
              {t('Remove')}
            </Button>
          )}
        </div>
      </Card>

      <OpenOrders supplierId={s.id} />

      {!entries.length ? (
        <Card>
          <EmptyState icon={<PackagePlus className="size-6" />} title={t('No entries yet')} body={t('Record a purchase from this supplier, or set an opening balance with Correct balance.')} />
        </Card>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
          {entries.map((e) => {
            const isPurchase = e.entry_type === 'purchase';
            const isPayment = e.entry_type === 'payment';
            const amt = toMinor(e.amount);
            const Body = (
              <>
                <div className={`grid size-9 shrink-0 place-items-center rounded-full ${isPayment ? 'bg-cash-tint text-on-cash-tint' : isPurchase ? 'bg-rose-tint text-on-rose-tint' : 'bg-muted text-ink-muted'}`}>
                  {isPayment ? <ArrowUpRight className="size-4" /> : isPurchase ? <ArrowDownLeft className="size-4" /> : <Scale className="size-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {isPurchase ? `Purchase${e.bill_number ? ` · Bill ${e.bill_number}` : ''}` : isPayment ? `Paid (${e.method})` : amt > 0 ? t('Balance increased') : t('Balance reduced')}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {relativeDay(e.created_at)}
                    {e.note && !isPurchase && ` · ${e.note}`}
                  </p>
                </div>
                <div className="shrink-0 text-end">
                  <p className={`num font-semibold ${isPayment ? 'text-cash dark:text-cash-accent' : ''}`}>
                    {isPayment ? '−' : amt > 0 ? '+' : '−'}
                    {formatMinor(Math.abs(amt))}
                  </p>
                  <p className="num text-xs text-ink-muted">{t('bal')}{' '}{formatMoney(e.balance_after)}</p>
                </div>
              </>
            );
            return (
              <li key={e.id}>
                {isPurchase && e.purchase_id ? (
                  <button type="button" className="pressable flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-muted/60" onClick={() => setOpenPurchase(e.purchase_id)}>
                    {Body}
                  </button>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3">{Body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <PaySupplierSheet supplier={paying ? s : null} onClose={() => setPaying(false)} />
      <AdjustSupplierSheet supplier={adjusting ? s : null} onClose={() => setAdjusting(false)} />
      <SupplierFormSheet open={editing} supplier={s} onClose={() => setEditing(false)} />
      <PurchaseDetailSheet id={openPurchase} onClose={() => setOpenPurchase(null)} />
    </div>
  );
}

const refresh = (qc: ReturnType<typeof useQueryClient>, id: string) =>
  Promise.all([['supplier', id], ['suppliers'], ['dashboard'], ['closing'], ['activity']].map((k) => qc.invalidateQueries({ queryKey: k })));

function PaySupplierSheet({ supplier, onClose }: { supplier: Supplier | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'cash' | 'bank'>('cash');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const txId = useRef(uuid());
  useEffect(() => {
    if (!supplier) return;
    setAmount('');
    setMethod('cash');
    setNote('');
    txId.current = uuid();
  }, [supplier]);
  const minor = toMinor(amount || '0');
  const owed = supplier ? toMinor(supplier.current_balance) : 0;

  const pay = async () => {
    if (!supplier || !(minor > 0)) return;
    setBusy(true);
    try {
      await api(`/suppliers/${supplier.id}/payments`, { body: { client_tx_id: txId.current, amount: fromMinor(minor), method, note: note.trim() || null } });
      await refresh(qc, supplier.id);
      toast.success(`Paid ${formatMinor(minor)} to ${supplier.name}`);
      onClose();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={!!supplier}
      onClose={onClose}
      dismissible={!busy}
      title={supplier ? `Pay ${supplier.name}` : ''}
      footer={
        <Button block size="lg" variant="cash" loading={busy} disabled={!(minor > 0)} onClick={() => void pay()}>
          {t('Pay')}{' '}{minor > 0 ? formatMinor(minor) : ''}
        </Button>
      }
    >
      <div className="space-y-4">
        <NumericKeypadInput autoFocus label={t('Amount')} value={amount} onChange={setAmount} />
        {owed > 0 && (
          <Button size="sm" variant="secondary" onClick={() => setAmount(fromMinor(owed))}>
            {t('Full balance')}{' '}{formatMinor(owed)}
          </Button>
        )}
        <SegmentedControl
          value={method}
          onChange={setMethod}
          options={[
            { value: 'cash', label: t('Cash (from drawer)') },
            { value: 'bank', label: t('Bank transfer') },
          ]}
        />
        <Field label={t('Note')} hint={t('Optional')} htmlFor="sp-note">
          <Input id="sp-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. Cheque no., part payment')} />
        </Field>
        {minor > owed && owed >= 0 && minor > 0 && <p className="text-xs text-ink-muted">{t('This is more than you owe; the extra is kept as an advance.')}</p>}
      </div>
    </BottomSheet>
  );
}

function AdjustSupplierSheet({ supplier, onClose }: { supplier: Supplier | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { withElevation } = useElevation();
  const [dir, setDir] = useState<'up' | 'down'>('up');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const txId = useRef(uuid());
  useEffect(() => {
    if (!supplier) return;
    setDir('up');
    setAmount('');
    setNote('');
    txId.current = uuid();
  }, [supplier]);
  const minor = toMinor(amount || '0');
  const valid = minor > 0 && note.trim().length >= 3;

  const save = async () => {
    if (!supplier || !valid) return;
    setBusy(true);
    try {
      const r = await withElevation('Correct a supplier balance', () =>
        api(`/suppliers/${supplier.id}/adjustments`, { body: { client_tx_id: txId.current, amount: fromMinor(dir === 'up' ? minor : -minor), note: note.trim() } }),
      );
      if (!r) return;
      await refresh(qc, supplier.id);
      toast.success(t('Balance corrected'));
      onClose();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={!!supplier}
      onClose={onClose}
      dismissible={!busy}
      title={t('Correct balance')}
      footer={
        <Button block size="lg" loading={busy} disabled={!valid} onClick={() => void save()}>
          {dir === 'up' ? t('Increase') : t('Reduce')}{' '}{t('by')}{' '}{minor > 0 ? formatMinor(minor) : '…'}
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-muted">{t('For opening dues from before DukaanOS, a missed bill, or a discount the supplier gave. Not for payments: use Pay supplier.')}</p>
        <SegmentedControl
          value={dir}
          onChange={setDir}
          options={[
            { value: 'up', label: t('I owe more (+)') },
            { value: 'down', label: t('I owe less (−)') },
          ]}
        />
        <NumericKeypadInput label={t('Amount')} value={amount} onChange={setAmount} />
        <Field label={t('Reason')} htmlFor="sa-note" error={note && note.trim().length < 3 ? 'Say why (3+ letters)' : undefined}>
          <Input id="sa-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. Opening balance on 1 Jan')} />
        </Field>
      </div>
    </BottomSheet>
  );
}
