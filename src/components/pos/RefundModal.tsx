import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/apiClient';
import { formatMinor, formatQty, fromMinor, lineTotalMinor, toMinor } from '../../lib/currency';
import { relativeDay } from '../../lib/dates';
import { uuid } from '../../lib/validators';
import type { InvoiceDetailResponse } from '../../types/api';
import { useElevation } from '../auth/PinLockModal';
import { BottomSheet } from '../ui/BottomSheet';
import { Button, Field, Input, Pill } from '../ui/primitives';
import { SkeletonList } from '../ui/SkeletonList';
import { useToast } from '../ui/Toast';
import { t } from '../../i18n';

/**
 * Partial/full credit note. Invoices are immutable: this records a refund that restores
 * stock (optional) and knocks the khata part off first; the server does the math. PIN-gated.
 */
export function RefundModal({ invoiceId, onClose }: { invoiceId: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { withElevation } = useElevation();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [restock, setRestock] = useState(true);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [txId, setTxId] = useState(uuid);

  const q = useQuery({
    queryKey: ['invoice', invoiceId],
    enabled: !!invoiceId,
    queryFn: () => api<InvoiceDetailResponse>(`/invoices/${invoiceId}`),
  });

  useEffect(() => {
    if (invoiceId) {
      setQty({});
      setReason('');
      setRestock(true);
      setTxId(uuid()); // one id per refund attempt: retries stay idempotent
    }
  }, [invoiceId]);

  const inv = q.data?.invoice;
  const items = q.data?.items ?? [];
  const refundable = (i: (typeof items)[number]) => toMinor(i.qty) - toMinor(i.refunded_qty);
  const grossMinor = items.reduce((a, i) => a + lineTotalMinor(qty[i.id] ?? 0, toMinor(i.unit_price)), 0);
  // Mirror the server's discount proration for the preview.
  const estMinor = inv && toMinor(inv.subtotal) > 0 ? Math.round((grossMinor * toMinor(inv.total)) / toMinor(inv.subtotal)) : 0;
  const selected = Object.values(qty).some((v) => v > 0);

  const submit = async () => {
    if (!inv) return;
    if (reason.trim().length < 3) return toast.error(t('Add a short reason'));
    setBusy(true);
    try {
      const r = await withElevation('Refund / credit note', () =>
        api<{ refund_amount: string; refund_cash: string; refund_credit: string }>(`/invoices/${inv.id}/refunds`, {
          body: {
            client_tx_id: txId,
            items: Object.entries(qty)
              .filter(([, v]) => v > 0)
              .map(([invoice_item_id, v]) => ({ invoice_item_id, qty: fromMinor(v) })),
            restock_items: restock,
            reason: reason.trim(),
          },
        }),
      );
      if (!r) return;
      const parts = [
        toMinor(r.refund_cash) > 0 && t('{a} cash out', { a: formatMinor(toMinor(r.refund_cash)) }),
        toMinor(r.refund_credit) > 0 && t('{a} off khata', { a: formatMinor(toMinor(r.refund_credit)) }),
      ].filter(Boolean);
      toast.success(t('Credit note {a}: {b}', { a: formatMinor(toMinor(r.refund_amount)), b: parts.join(' + ') }));
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['invoice', inv.id] }),
        qc.invalidateQueries({ queryKey: ['customer'] }),
        qc.invalidateQueries({ queryKey: ['customers'] }),
        qc.invalidateQueries({ queryKey: ['products'] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] }),
        qc.invalidateQueries({ queryKey: ['activity'] }),
      ]);
      onClose();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={!!invoiceId}
      onClose={onClose}
      dismissible={!busy}
      size="lg"
      title={inv ? `Refund · Bill #${inv.invoice_no}` : t('Refund')}
      footer={
        <Button block size="lg" variant="rose" icon={<RotateCcw className="size-5" />} disabled={!selected} loading={busy} onClick={() => void submit()}>
          {selected ? t('Issue credit note ≈ {a}', { a: formatMinor(estMinor) }) : t('Select items to refund')}
        </Button>
      }
    >
      {q.isLoading || !inv ? (
        <SkeletonList rows={3} />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            <span>{relativeDay(inv.created_at)}</span>
            {inv.customer_name && <span>· {inv.customer_name}</span>}
            <span className="num">{t('· Total')}{' '}{formatMinor(toMinor(inv.total))}</span>
            {inv.status !== 'completed' && <Pill tone="amber">{inv.status.replace('_', ' ')}</Pill>}
          </div>
          <ul className="divide-y divide-line rounded-md border border-line">
            {items.map((i) => {
              const max = refundable(i);
              const v = qty[i.id] ?? 0;
              return (
                <li key={i.id} className="flex items-center gap-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{i.name}</p>
                    <p className="num text-xs text-ink-muted">
                      {formatMinor(toMinor(i.unit_price))} × {formatQty(i.qty)}
                      {toMinor(i.refunded_qty) > 0 && ` ${t('· {a} already refunded', { a: formatQty(i.refunded_qty) })}`}
                    </p>
                  </div>
                  {max > 0 ? (
                    <div className="flex items-center rounded border border-line">
                      <button type="button" aria-label={t('Less')} disabled={v <= 0} onClick={() => setQty((s) => ({ ...s, [i.id]: Math.max(0, v - 100) }))} className="pressable grid size-10 place-items-center">
                        <Minus className="size-4" />
                      </button>
                      <span className="num w-10 text-center text-sm font-semibold">{formatQty(v / 100)}</span>
                      <button
                        type="button"
                        aria-label={t('More')}
                        disabled={v >= max}
                        onClick={() => setQty((s) => ({ ...s, [i.id]: Math.min(max, v + 100) }))}
                        className="pressable grid size-10 place-items-center"
                      >
                        <Plus className="size-4" />
                      </button>
                    </div>
                  ) : (
                    <Pill>{t('Refunded')}</Pill>
                  )}
                </li>
              );
            })}
          </ul>
          <label className="flex items-center justify-between rounded bg-muted p-3">
            <span>
              <span className="block font-semibold">{t('Put items back on the shelf')}</span>
              <span className="text-xs text-ink-muted">{t('Restores stock quantities')}</span>
            </span>
            <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="size-5 accent-[var(--color-primary)]" />
          </label>
          <Field label={t('Reason')} hint={t('Required · the owner sees this in Activity')} htmlFor="rf-reason">
            <Input id="rf-reason" placeholder={t('e.g. Damaged pack returned')} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {q.data!.refunds.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">{t('Previous credit notes')}</p>
              <ul className="space-y-1 text-sm">
                {q.data!.refunds.map((r) => (
                  <li key={r.id} className="flex justify-between">
                    <span className="truncate text-ink-muted">
                      {relativeDay(r.created_at)} · {r.reason}
                    </span>
                    <span className="num font-semibold">{formatMinor(toMinor(r.refund_amount))}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
