import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, PackageCheck, Send, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useShop } from '../../hooks/useShopData';
import { t } from '../../i18n';
import { api, ApiError } from '../../lib/apiClient';
import { formatQty } from '../../lib/currency';
import { relativeDay, shortDate } from '../../lib/dates';
import { shareText } from '../../lib/share';
import { supplierFollowUpMessage } from '../../lib/whatsapp';
import type { SupplierOrder } from '../../types/api';
import { useConfirm } from '../ui/ConfirmDialog';
import { Button, Card, Pill } from '../ui/primitives';
import { useToast } from '../ui/Toast';

export const useOpenOrders = (supplierId?: string | null, enabled = true) =>
  useQuery({
    queryKey: ['supplier-orders', supplierId ?? 'all'],
    enabled,
    queryFn: async () => (await api<{ orders: SupplierOrder[] }>(`/reorder/orders${supplierId ? `?supplier_id=${supplierId}` : ''}`)).orders,
  });

/** Everything that shows order state: call after an order is sent, received, nudged or cancelled. */
export const ORDER_KEYS = [['supplier-orders'], ['reorder'], ['products'], ['dashboard']];

/** Orders sent but not received yet: Received (opens a filled-in purchase), follow up, cancel. */
export function OpenOrders({ supplierId }: { supplierId?: string }) {
  const { shop } = useShop();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const q = useOpenOrders(supplierId);
  const [busy, setBusy] = useState<string | null>(null);
  if (!q.data?.length) return null;

  const refresh = () => Promise.all(ORDER_KEYS.map((k) => qc.invalidateQueries({ queryKey: k })));

  const followUp = async (o: SupplierOrder) => {
    setBusy(o.id);
    try {
      await api(`/reorder/orders/${o.id}/nudge`, { method: 'POST' });
      const out = await shareText(supplierFollowUpMessage({ shopName: shop?.name ?? '', supplierName: o.supplier_name, sentOn: shortDate(o.sent_at), items: o.items }), {
        phone: o.supplier_phone,
        prefer: 'whatsapp',
      });
      if (out === 'copied') toast.success(t('Copied: paste it in WhatsApp'));
      if (out === 'failed') toast.error(t('Could not open WhatsApp'));
      await refresh();
    } catch (e) {
      toast.error((e as ApiError).message);
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const cancel = async (o: SupplierOrder) => {
    if (!(await confirm({ title: t('Cancel this order?'), body: t('It is only removed from your list. If the supplier already has the message, tell them too.'), confirmLabel: t('Cancel order'), tone: 'rose' }))) return;
    setBusy(o.id);
    try {
      await api(`/reorder/orders/${o.id}/cancel`, { method: 'POST' });
      toast.success(t('Order cancelled'));
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(null);
      await refresh();
    }
  };

  return (
    <section aria-label={t('Waiting for delivery')} className="space-y-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <ClipboardList className="size-5 text-primary" /> {t('Waiting for delivery')}
      </h2>
      {q.data.map((o) => (
        <Card key={o.id}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-semibold">{o.supplier_name}</p>
              <p className="text-xs text-ink-muted">{t('Ordered: {when}', { when: relativeDay(o.sent_at) })}</p>
            </div>
            {o.is_late && <Pill tone="rose">{t('Not received yet')}</Pill>}
          </div>
          <p className="mt-2 text-sm text-ink-muted">{o.items.map((i) => `${i.name} × ${formatQty(i.qty)}`).join(', ')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to={`/more/purchases/new?supplier=${o.supplier_id}&order=${o.id}`}>
              <Button size="sm" variant="cash" icon={<PackageCheck className="size-4" />}>
                {t('Received')}
              </Button>
            </Link>
            <Button size="sm" variant="secondary" icon={<Send className="size-4" />} loading={busy === o.id} onClick={() => void followUp(o)}>
              {t('Follow up')}
            </Button>
            <Button size="sm" variant="ghost" icon={<X className="size-4" />} disabled={busy === o.id} onClick={() => void cancel(o)}>
              {t('Cancel order')}
            </Button>
          </div>
        </Card>
      ))}
    </section>
  );
}
