import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Copy, Eye, Send, Truck } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { OpenOrders, ORDER_KEYS } from '../components/suppliers/OpenOrders';
import { SupplierSelect } from '../components/suppliers/SupplierSelect';
import { useSuppliers } from '../components/suppliers/SupplierParts';
import { sanitizeAmount } from '../components/ui/NumericKeypadInput';
import { Button, Card, EmptyState, Input, PageHeader, Pill } from '../components/ui/primitives';
import { SkeletonList } from '../components/ui/SkeletonList';
import { useToast } from '../components/ui/Toast';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useShop } from '../hooks/useShopData';
import { t } from '../i18n';
import { api, ApiError } from '../lib/apiClient';
import { formatQty, fromMinor, toMinor } from '../lib/currency';
import { relativeDay } from '../lib/dates';
import { copyText, shareText } from '../lib/share';
import { phoneSchema, uuid } from '../lib/validators';
import { supplierOrderMessage } from '../lib/whatsapp';
import type { ReorderItem, Supplier } from '../types/api';

/**
 * Order low stock: one card per supplier with all their low items ticked, a suggested
 * quantity for each, and one WhatsApp message. Nothing here changes stock or money; stock
 * goes up only when the delivery is recorded as a purchase.
 *   /more/reorder                 every supplier with something low
 *   /more/reorder?supplier=<id>   just that supplier
 *   /more/reorder?item=<id>       the supplier of that item (or choose one for it)
 */
export default function ReorderPage() {
  const [params] = useSearchParams();
  const itemId = params.get('item');
  const suppliers = useSuppliers();
  const online = useOnlineStatus();
  const q = useQuery({ queryKey: ['reorder'], queryFn: async () => (await api<{ items: ReorderItem[] }>('/reorder')).items });

  const focus = q.data?.find((i) => i.id === itemId) ?? null;
  const onlySupplier = params.get('supplier') ?? focus?.preferred_supplier_id ?? null;

  const low = (q.data ?? []).filter((i) => i.is_low);
  const unlinked = low.filter((i) => !i.preferred_supplier_id && (!focus || i.id === focus.id));
  const groups = (suppliers.data ?? [])
    .filter((s) => (onlySupplier ? s.id === onlySupplier : !focus && low.some((i) => i.preferred_supplier_id === s.id)))
    .map((s) => ({ supplier: s, items: (q.data ?? []).filter((i) => i.preferred_supplier_id === s.id) }));
  const filtered = !!(params.get('supplier') || itemId);
  const loading = q.isLoading || suppliers.isLoading;
  const failed = (q.isError && !q.data) || (suppliers.isError && !suppliers.data);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={t('Order stock')} subtitle={t('Send your suppliers one message with everything that is low')} />
      {!online && <p className="rounded bg-amber-tint p-3 text-sm text-on-amber-tint">{t('You’re offline. Orders need the internet.')}</p>}
      {loading ? (
        <SkeletonList rows={5} />
      ) : failed ? (
        <Card className="text-sm text-rose">{((q.error ?? suppliers.error) as Error).message}</Card>
      ) : (
        <>
          {!!unlinked.length && !params.get('supplier') && <ChooseSupplier items={unlinked} online={online} />}
          {groups.map((g) => (
            <OrderCard key={g.supplier.id} supplier={g.supplier} items={g.items} focusId={itemId} online={online} />
          ))}
          {!groups.length && !unlinked.length && (
            <Card>
              <EmptyState icon={<CheckCircle2 className="size-6" />} title={t('Nothing is low right now')} body={t('When an item falls to its low alert level, it shows up here ready to order.')} />
            </Card>
          )}
          {filtered && (
            <Link to="/more/reorder" className="block text-center text-sm font-semibold text-primary underline">
              {t('Show everything that is low')}
            </Link>
          )}
          <OpenOrders supplierId={onlySupplier ?? undefined} />
        </>
      )}
    </div>
  );
}

/** Low items nobody is linked to yet: choose once, remembered on the item. */
function ChooseSupplier({ items, online }: { items: ReorderItem[]; online: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [saving, setSaving] = useState<string | null>(null);
  const link = async (item: ReorderItem, supplierId: string | null) => {
    if (!supplierId) return;
    setSaving(item.id);
    try {
      await api(`/products/${item.id}`, { method: 'PATCH', body: { preferred_supplier_id: supplierId } });
      await Promise.all([qc.invalidateQueries({ queryKey: ['reorder'] }), qc.invalidateQueries({ queryKey: ['products'] })]);
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setSaving(null);
    }
  };
  return (
    <Card>
      <p className="font-semibold">{t('Who do you buy these from?')}</p>
      <p className="mb-3 text-xs text-ink-muted">{t('Choose once; DukaanOS remembers it for next time.')}</p>
      <ul className="space-y-3">
        {items.map((i) => (
          <li key={i.id}>
            <label htmlFor={`link-${i.id}`} className="mb-1 flex items-center justify-between gap-2 text-sm">
              <span className="truncate font-semibold">{i.name}</span>
              <span className="num shrink-0 text-xs text-ink-muted">{t('{qty} {unit} left', { qty: formatQty(i.stock_qty), unit: i.unit })}</span>
            </label>
            <SupplierSelect id={`link-${i.id}`} value={null} emptyLabel={t('Choose a supplier')} disabled={!online || saving === i.id} onChange={(s) => void link(i, s)} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

interface Edit {
  on?: boolean;
  qty?: string;
}

function OrderCard({ supplier, items, focusId, online }: { supplier: Supplier; items: ReorderItem[]; focusId: string | null; online: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { shop } = useShop();
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  // Same content = same order id, so a double tap or retry can never save an order twice.
  const tx = useRef({ sig: '', id: '' });

  // Low items start ticked, unless they are already on the way.
  const lines = useMemo(
    () =>
      items.map((i) => ({
        item: i,
        on: edits[i.id]?.on ?? ((i.is_low || i.id === focusId) && !i.ordered_at),
        qty: edits[i.id]?.qty ?? String(Number(i.suggested_qty)),
        listed: i.is_low || i.id === focusId || edits[i.id] !== undefined,
      })),
    [items, edits, focusId],
  );
  const shown = lines.filter((l) => l.listed);
  const addable = lines.filter((l) => !l.listed);
  const chosen = shown.filter((l) => l.on);
  const badQty = chosen.some((l) => !(toMinor(l.qty || '0') > 0));
  const edit = (id: string, e: Edit) => setEdits((all) => ({ ...all, [id]: { ...all[id], ...e } }));

  const message = supplierOrderMessage({
    shopName: shop?.name ?? '',
    supplierName: supplier.name,
    items: chosen.map((l) => ({ name: l.item.name, unit: l.item.unit, qty: l.qty || '0' })),
  });

  const send = async (how: 'whatsapp' | 'copy') => {
    if (!chosen.length || badQty) return;
    let to = supplier.phone;
    if (how === 'whatsapp' && !to) {
      const parsed = phoneSchema.safeParse(phone);
      if (!parsed.success) return setPhoneError(parsed.error.issues[0]?.message ?? t('Enter a valid mobile number (03XX-XXXXXXX)'));
      to = parsed.data;
    }
    setPhoneError(null);
    setBusy(true);
    try {
      if (to && !supplier.phone) {
        await api(`/suppliers/${supplier.id}`, { method: 'PATCH', body: { phone: to } });
        void qc.invalidateQueries({ queryKey: ['suppliers'] });
        void qc.invalidateQueries({ queryKey: ['supplier', supplier.id] });
      }
      const payload = chosen.map((l) => ({ product_id: l.item.id, qty: fromMinor(toMinor(l.qty)) }));
      const sig = JSON.stringify(payload);
      if (tx.current.sig !== sig) tx.current = { sig, id: uuid() };
      await api('/reorder/orders', { body: { client_tx_id: tx.current.id, supplier_id: supplier.id, items: payload } });

      if (how === 'copy') {
        if (await copyText(message)) toast.success(t('Order copied: paste it in WhatsApp'));
        else toast.error(t('Could not copy. Open the preview and copy it by hand.'));
      } else {
        const out = await shareText(message, { phone: to, prefer: 'whatsapp' });
        if (out === 'copied') toast.success(t('Copied: paste it in WhatsApp'));
        else if (out === 'failed') toast.error(t('Could not open WhatsApp'));
        else toast.success(t('Order saved. Press send in WhatsApp.'));
      }
      setEdits({});
      setPreview(false);
      await Promise.all(ORDER_KEYS.map((k) => qc.invalidateQueries({ queryKey: k })));
    } catch (e) {
      const ae = e as ApiError;
      toast.error(ae.isNetwork ? t('You’re offline. Orders need the internet.') : ae.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <div className="mb-2 flex items-center gap-2">
        <Truck className="size-5 shrink-0 text-amber" />
        <Link to={`/more/suppliers/${supplier.id}`} className="min-w-0 flex-1 truncate font-semibold">
          {supplier.name}
        </Link>
        {supplier.phone && <span className="num text-xs text-ink-muted">{supplier.phone}</span>}
      </div>

      {shown.length ? (
        <ul className="divide-y divide-line">
          {shown.map(({ item: i, on, qty }) => (
            <li key={i.id} className="flex items-center gap-3 py-2.5">
              <label className="flex min-w-0 flex-1 items-center gap-3">
                <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={on} onChange={(e) => edit(i.id, { on: e.target.checked })} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{i.name}</span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                    <span className="num">{t('{qty} {unit} left', { qty: formatQty(i.stock_qty), unit: i.unit })}</span>
                    {i.ordered_at && <Pill tone="amber">{t('Ordered: {when}', { when: relativeDay(i.ordered_at) })}</Pill>}
                  </span>
                </span>
              </label>
              <Input
                mono
                inputMode="decimal"
                className="w-20! shrink-0 text-center"
                aria-label={t('Quantity for {name}', { name: i.name })}
                value={qty}
                disabled={!on}
                invalid={on && !(toMinor(qty || '0') > 0)}
                onChange={(e) => edit(i.id, { qty: sanitizeAmount(e.target.value) })}
              />
              <span className="w-9 shrink-0 truncate text-xs text-ink-muted">{i.unit}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-ink-muted">{items.length ? t('Nothing from this supplier is low. You can still add items below.') : t('No items are linked to this supplier yet. Set it in the item’s details, or record a purchase from them.')}</p>
      )}

      {addable.length > 0 && (
        <select
          className="mt-2 h-11 w-full rounded border border-dashed border-line bg-card px-3 text-sm"
          aria-label={t('Add another item')}
          value=""
          onChange={(e) => e.target.value && edit(e.target.value, { on: true })}
        >
          <option value="">{t('+ Add another item')}</option>
          {addable.map(({ item: i }) => (
            <option key={i.id} value={i.id}>
              {i.name} ({formatQty(i.stock_qty)} {i.unit})
            </option>
          ))}
        </select>
      )}

      {chosen.length > 0 && !supplier.phone && (
        <div className="mt-3">
          <label htmlFor={`ph-${supplier.id}`} className="mb-1 block text-sm font-semibold">
            {t('Supplier’s WhatsApp number')}
          </label>
          <Input id={`ph-${supplier.id}`} mono inputMode="tel" placeholder={t('03XX XXXXXXX')} value={phone} invalid={!!phoneError} onChange={(e) => setPhone(e.target.value)} />
          <p className={`mt-1 text-xs ${phoneError ? 'font-semibold text-rose' : 'text-ink-muted'}`}>{phoneError ?? t('Saved for next time.')}</p>
        </div>
      )}

      {preview && chosen.length > 0 && (
        <pre dir="auto" className="mt-3 whitespace-pre-wrap rounded-md bg-[#e7ffdb] p-3 font-sans text-sm text-[#111b21]">
          {message}
        </pre>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button className="min-w-40 flex-1" variant="cash" icon={<Send className="size-4" />} loading={busy} disabled={!online || !chosen.length || badQty} onClick={() => void send('whatsapp')}>
          {t('Send on WhatsApp')}
        </Button>
        <Button variant="secondary" aria-label={t('Preview')} icon={<Eye className="size-4" />} disabled={!chosen.length} onClick={() => setPreview((v) => !v)} />
        <Button variant="secondary" aria-label={t('Copy')} icon={<Copy className="size-4" />} disabled={!online || busy || !chosen.length || badQty} onClick={() => void send('copy')} />
      </div>
    </Card>
  );
}
