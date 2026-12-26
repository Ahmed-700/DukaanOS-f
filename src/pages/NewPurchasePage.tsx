import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileImage, KeyRound, PackagePlus, Plus, ScanBarcode, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useElevation } from '../components/auth/PinLockModal';
import { BarcodeScannerSheet } from '../components/scan/BarcodeScannerSheet';
import { BottomSheet } from '../components/ui/BottomSheet';
import { sanitizeAmount } from '../components/ui/NumericKeypadInput';
import { Button, Card, Field, Input, PageHeader } from '../components/ui/primitives';
import { useToast } from '../components/ui/Toast';
import { PhotoSourcePicker } from '../components/upload/PhotoSourcePicker';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useShop } from '../hooks/useShopData';
import { api, ApiError } from '../lib/apiClient';
import { formatMinor, formatMoney, formatQty, fromMinor, lineTotalMinor, toMinor } from '../lib/currency';
import { formatBytes, type CompressedImage } from '../lib/imageCompressor';
import { uuid } from '../lib/validators';
import type { Supplier, SupplierOrder } from '../types/api';
import { relativeDay } from '../lib/dates';
import { useOpenOrders } from '../components/suppliers/OpenOrders';
import type { Product } from '../types/database';
import { SupplierFormSheet, useSuppliers } from '../components/suppliers/SupplierParts';
import { t } from '../i18n';

interface Line {
  key: string;
  product_id?: string;
  new_product?: { name: string; sale_price: string; unit: string; barcode: string | null };
  name: string;
  unit: string;
  qty: string;
  unit_cost: string;
}

/**
 * Record a delivery: pick the supplier, add items (search, scan or new), type qty and cost,
 * say what you paid now. Stock goes up, costs are averaged, the rest goes on the supplier's khata.
 * Online only: it changes costs and supplier balances, which must not be guessed offline.
 */
export default function NewPurchasePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const online = useOnlineStatus();
  const { features } = useShop();
  const { elevate, withElevation } = useElevation();
  const suppliers = useSuppliers();

  // Unit costs are private (PIN), so the screen asks once up front when PIN protection is on.
  const [unlocked, setUnlocked] = useState(!features.pin);
  const askPin = useCallback(async () => setUnlocked(await elevate('Record a purchase')), [elevate]);
  useEffect(() => {
    if (!unlocked) void askPin();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const products = useQuery({
    queryKey: ['purchase-products'],
    enabled: unlocked,
    staleTime: 60_000,
    queryFn: async () => (await api<{ products: Product[] }>('/products?include_cost=1')).products,
  });

  const [supplierId, setSupplierId] = useState(params.get('supplier') ?? '');
  const [lines, setLines] = useState<Line[]>([]);
  const [q, setQ] = useState('');
  const [paidCash, setPaidCash] = useState('');
  const [paidBank, setPaidBank] = useState('');
  const [billNo, setBillNo] = useState('');
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<CompressedImage | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [newItem, setNewItem] = useState<{ barcode: string } | null>(null);
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string | null>(null);
  // One id per form: a retry after a dropped connection can never record the bill twice.
  const txId = useRef(uuid());

  const addProduct = useCallback((p: Product) => {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.product_id === p.id);
      if (i >= 0) {
        const next = [...ls];
        next[i] = { ...next[i]!, qty: String(Number(next[i]!.qty || '0') + 1) };
        return next;
      }
      return [...ls, { key: uuid(), product_id: p.id, name: p.name, unit: p.unit, qty: '1', unit_cost: p.cost_price != null ? String(Number(p.cost_price)) : '' }];
    });
    setQ('');
  }, []);

  // Arriving from "Received" (or the hint below): fill in what was ordered. Costs start at the
  // last known price; everything stays editable because deliveries often differ.
  const [orderId, setOrderId] = useState(params.get('order'));
  const openForSupplier = useOpenOrders(supplierId || null, !!supplierId && !orderId);
  const order = useQuery({ queryKey: ['supplier-order', orderId], enabled: unlocked && !!orderId, queryFn: () => api<SupplierOrder>(`/reorder/orders/${orderId}`) });
  const filled = useRef<string | null>(null);
  useEffect(() => {
    if (!order.data || !products.data || filled.current === order.data.id) return;
    filled.current = order.data.id;
    if (order.data.status !== 'sent') {
      setOrderId(null);
      toast.info(t('This order is already closed'));
      return;
    }
    const byId = new Map(products.data.map((p) => [p.id, p]));
    setSupplierId(order.data.supplier_id);
    setLines(
      order.data.items.flatMap((i) => {
        const p = byId.get(i.product_id);
        return p ? [{ key: uuid(), product_id: p.id, name: p.name, unit: p.unit, qty: String(Number(i.qty)), unit_cost: p.cost_price != null ? String(Number(p.cost_price)) : '' }] : [];
      }),
    );
  }, [order.data, products.data, toast]);

  const matches = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return [];
    return (products.data ?? []).filter((p) => p.name.toLowerCase().includes(n) || p.barcode?.toLowerCase() === n).slice(0, 8);
  }, [q, products.data]);

  const onScan = useCallback(
    (code: string) => {
      const hit = products.data?.find((p) => p.barcode?.toLowerCase() === code.toLowerCase());
      if (hit) {
        addProduct(hit);
        toast.success(`${hit.name} +1`);
        return true;
      }
      setNewItem({ barcode: code });
      return false;
    },
    [products.data, addProduct, toast],
  );
  const closeScan = useCallback(() => setScanOpen(false), []);

  const lineTotals = lines.map((l) => lineTotalMinor(toMinor(l.qty || '0'), toMinor(l.unit_cost || '0')));
  const totalMinor = lineTotals.reduce((a, b) => a + b, 0);
  const cashMinor = toMinor(paidCash || '0');
  const bankMinor = toMinor(paidBank || '0');
  const creditMinor = totalMinor - cashMinor - bankMinor;
  const supplier = suppliers.data?.find((s) => s.id === supplierId) ?? null;

  const problem = !lines.length
    ? 'Add at least one item'
    : lines.some((l) => !(toMinor(l.qty || '0') > 0))
      ? 'Every item needs a quantity'
      : lines.some((l) => l.unit_cost === '')
        ? 'Every item needs a cost'
        : totalMinor <= 0
          ? 'The bill total must be more than 0'
          : creditMinor < 0
            ? 'Paid is more than the bill total'
            : creditMinor > 0 && !supplier
              ? 'Choose a supplier to buy on credit, or pay the full amount'
              : null;

  const save = async () => {
    if (problem) return setErrors(problem);
    setErrors(null);
    setBusy(true);
    try {
      const body = {
        client_tx_id: txId.current,
        supplier_id: supplier?.id ?? null,
        ...(orderId && order.data?.supplier_id === supplier?.id ? { order_id: orderId } : {}),
        bill_number: billNo.trim() || null,
        note: note.trim() || null,
        paid_cash: fromMinor(cashMinor),
        paid_bank: fromMinor(bankMinor),
        items: lines.map((l) => ({
          ...(l.product_id
            ? { product_id: l.product_id }
            : { new_product: { name: l.new_product!.name, sale_price: l.new_product!.sale_price, unit: l.new_product!.unit, barcode: l.new_product!.barcode } }),
          qty: l.qty,
          unit_cost: l.unit_cost,
        })),
      };
      const r = await withElevation('Record a purchase', () => api<{ status: string; purchase: { id: string } }>('/purchases', { body }));
      if (!r) return;
      if (photo) {
        const form = new FormData();
        form.append('purchase_id', r.purchase.id);
        if (supplier) form.append('vendor_name', supplier.name);
        if (billNo.trim()) form.append('bill_number', billNo.trim());
        form.append('photo', photo.blob, photo.type === 'image/webp' ? 'bill.webp' : 'bill.jpg');
        await api('/bills', { form }).catch(() => toast.error(t('Purchase saved, but the bill photo did not upload. Try again from the purchase.')));
      }
      await Promise.all(
        [['products'], ['purchase-products'], ['suppliers'], ['purchases'], ['dashboard'], ['closing'], ['activity'], ['reorder'], ['supplier-orders'], ['supplier-order']].map((k) => qc.invalidateQueries({ queryKey: k })),
      );
      if (supplier) await qc.invalidateQueries({ queryKey: ['supplier', supplier.id] });
      toast.success(t('Purchase of {a} recorded', { a: formatMinor(totalMinor) }));
      navigate(supplier ? `/more/suppliers/${supplier.id}` : '/more/suppliers?tab=purchases', { replace: true });
    } catch (e) {
      setErrors((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  if (!unlocked) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title={t('New purchase')} />
        <Card className="text-center">
          <KeyRound className="mx-auto mb-2 size-8 text-primary" />
          <p className="font-semibold">{t('Your PIN is needed')}</p>
          <p className="mt-1 text-sm text-ink-muted">{t('Purchases show and change cost prices.')}</p>
          <Button className="mt-4" onClick={() => void askPin()}>
            {t('Enter PIN')}
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-24 md:pb-6">
      <PageHeader title={t('New purchase')} subtitle={t('Stock in from a supplier')} />
      {!online && <p className="rounded bg-amber-tint p-3 text-sm text-on-amber-tint">{t('You’re offline. Purchases need the internet, so this can’t be saved yet.')}</p>}

      {orderId && order.data?.status === 'sent' && (
        <p className="rounded bg-cash-tint p-3 text-sm text-on-cash-tint">{t('Filled in from your order. Check quantities and costs against the bill.')}</p>
      )}
      {orderId && order.isError && <p className="rounded bg-amber-tint p-3 text-sm text-on-amber-tint">{t('Could not load the order. You can still add the items yourself.')}</p>}
      {!orderId && !lines.length && !!openForSupplier.data?.length && (
        <div className="flex items-center justify-between gap-3 rounded bg-primary-tint p-3 text-sm text-on-primary-tint">
          <p>{t('You ordered from them: {when}', { when: relativeDay(openForSupplier.data[0]!.sent_at) })}</p>
          <Button size="sm" onClick={() => setOrderId(openForSupplier.data![0]!.id)}>
            {t('Fill in order')}
          </Button>
        </div>
      )}

      <Card>
        <Field label={t('Supplier')} hint={t('Needed for credit')} htmlFor="pu-supplier">
          <div className="flex gap-2">
            <select
              id="pu-supplier"
              className="h-12 min-w-0 flex-1 rounded border border-line bg-card px-3 text-base"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
            >
              <option value="">{t('No supplier (paid in full)')}</option>
              {suppliers.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {toMinor(s.current_balance) > 0 ? ` · owe ${formatMoney(s.current_balance)}` : ''}
                </option>
              ))}
            </select>
            <Button variant="secondary" aria-label={t('Add supplier')} icon={<Plus className="size-5" />} onClick={() => setAddingSupplier(true)} />
          </div>
        </Field>
      </Card>

      <Card>
        <p className="mb-2 font-semibold">{t('Items')}</p>
        <div className="relative">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
              <Input type="search" className="ps-10" placeholder={t('Search your items')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Search items to add')} />
            </div>
            <Button variant="tint" aria-label={t('Scan barcode')} icon={<ScanBarcode className="size-5" />} onClick={() => setScanOpen(true)} />
          </div>
          {matches.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-20 mt-1 divide-y divide-line overflow-hidden rounded-md border border-line bg-card shadow-lg">
              {matches.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => addProduct(p)} className="pressable flex w-full items-center justify-between gap-3 px-3 py-2.5 text-start hover:bg-muted">
                    <span className="min-w-0 truncate font-semibold">{p.name}</span>
                    <span className="num shrink-0 text-xs text-ink-muted">
                      {formatQty(p.stock_qty)} {p.unit}
                      {p.cost_price != null && ` · cost ${formatMoney(p.cost_price)}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {q.trim() && !matches.length && !products.isLoading && (
          <p className="mt-2 text-sm text-ink-muted">
            {t('No item called “')}{q.trim()}”.{' '}
            <button type="button" className="font-semibold text-primary underline" onClick={() => setNewItem({ barcode: '' })}>
              {t('Add it as a new item')}
            </button>
          </p>
        )}

        {lines.length > 0 && (
          <ul className="mt-3 divide-y divide-line">
            {lines.map((l, i) => (
              <li key={l.key} className="py-3">
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate font-semibold">
                    {l.name}
                    {l.new_product && <span className="ms-1 text-xs font-semibold text-cash">{t('NEW')}</span>}
                  </p>
                  <button
                    type="button"
                    aria-label={`Remove ${l.name}`}
                    className="pressable grid size-9 place-items-center rounded-full text-ink-muted hover:bg-muted"
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="mt-1.5 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                  <Field label={`Qty (${l.unit})`} htmlFor={`q-${l.key}`}>
                    <Input
                      id={`q-${l.key}`}
                      mono
                      inputMode="decimal"
                      value={l.qty}
                      onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, qty: sanitizeAmount(e.target.value) } : x)))}
                    />
                  </Field>
                  <Field label={t('Cost each')} htmlFor={`c-${l.key}`}>
                    <Input
                      id={`c-${l.key}`}
                      mono
                      inputMode="decimal"
                      value={l.unit_cost}
                      invalid={l.unit_cost === ''}
                      onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, unit_cost: sanitizeAmount(e.target.value) } : x)))}
                    />
                  </Field>
                  <p className="num min-w-20 pb-3 text-end font-semibold">{formatMinor(lineTotals[i]!)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Button className="mt-3" variant="ghost" icon={<PackagePlus className="size-4" />} onClick={() => setNewItem({ barcode: '' })}>
          {t('New item not in stock')}
        </Button>
      </Card>

      <Card>
        <div className="mb-3 flex items-baseline justify-between">
          <p className="font-semibold">{t('Bill total')}</p>
          <p className="num text-2xl font-bold">{formatMinor(totalMinor)}</p>
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={!totalMinor} onClick={() => { setPaidCash(fromMinor(totalMinor)); setPaidBank(''); }}>
            {t('Paid all cash')}
          </Button>
          <Button size="sm" variant="secondary" disabled={!totalMinor} onClick={() => { setPaidBank(fromMinor(totalMinor)); setPaidCash(''); }}>
            {t('Paid all bank')}
          </Button>
          {supplier && (
            <Button size="sm" variant="secondary" disabled={!totalMinor} onClick={() => { setPaidCash(''); setPaidBank(''); }}>
              {t('All on credit')}
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Cash paid now')} htmlFor="pu-cash">
            <Input id="pu-cash" mono inputMode="decimal" placeholder="0" value={paidCash} onChange={(e) => setPaidCash(sanitizeAmount(e.target.value))} />
          </Field>
          <Field label={t('Bank paid now')} htmlFor="pu-bank">
            <Input id="pu-bank" mono inputMode="decimal" placeholder="0" value={paidBank} onChange={(e) => setPaidBank(sanitizeAmount(e.target.value))} />
          </Field>
        </div>
        <div className={`mt-3 flex items-center justify-between rounded p-3 text-sm ${creditMinor > 0 ? 'bg-amber-tint text-on-amber-tint' : creditMinor < 0 ? 'bg-rose-tint text-on-rose-tint' : 'bg-muted'}`}>
          <span className="font-semibold">{creditMinor > 0 ? `On credit${supplier ? ` (owe ${supplier.name})` : ''}` : creditMinor < 0 ? t('Paid too much') : t('Fully paid')}</span>
          <span className="num font-semibold">{formatMinor(Math.abs(creditMinor))}</span>
        </div>
        {supplier && creditMinor > 0 && (
          <p className="num mt-2 text-xs text-ink-muted">
            {supplier.name}{' '}{t('balance after:')}{' '}{formatMinor(toMinor(supplier.current_balance) + creditMinor)}
          </p>
        )}
      </Card>

      <Card>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Bill number')} hint={t('Optional')} htmlFor="pu-bill">
              <Input id="pu-bill" maxLength={40} value={billNo} onChange={(e) => setBillNo(e.target.value)} />
            </Field>
            <Field label={t('Note')} hint={t('Optional')} htmlFor="pu-note">
              <Input id="pu-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          {photo ? (
            <div className="flex items-center gap-3 rounded-md border border-line p-2">
              <img src={photo.url} alt={t('Supplier bill')} className="size-16 rounded object-cover" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="flex items-center gap-1 font-semibold">
                  <FileImage className="size-4" />{' '}{t('Bill photo attached')}
                </p>
                <p className="num text-xs text-ink-muted">{formatBytes(photo.size)}</p>
              </div>
              <button
                type="button"
                aria-label={t('Remove bill photo')}
                onClick={() => {
                  photo.revoke();
                  setPhoto(null);
                }}
                className="pressable grid size-10 place-items-center rounded-full hover:bg-muted"
              >
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <PhotoSourcePicker label={t('Supplier bill photo (optional)')} onConfirm={setPhoto} />
          )}
        </div>
      </Card>

      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-card p-3 pb-8 md:static md:border-0 md:bg-transparent md:p-0">
        <div className="mx-auto max-w-2xl">
          {errors && <p className="mb-2 text-sm font-semibold text-rose">{errors}</p>}
          <Button block size="lg" variant="cash" loading={busy} disabled={!online || !lines.length} onClick={() => void save()}>
            {lines.length ? t('Save purchase · {a}', { a: formatMinor(totalMinor) }) : t('Add items to save')}
          </Button>
        </div>
      </div>

      <BarcodeScannerSheet open={scanOpen} onClose={closeScan} onDetect={onScan} title={t('Scan delivered items')} hint={t('Each scan adds one. Unknown barcodes become new items.')} />
      <NewItemSheet
        open={!!newItem}
        initialName={q.trim()}
        initialBarcode={newItem?.barcode ?? ''}
        onClose={() => setNewItem(null)}
        onAdd={(np, cost) => {
          setLines((ls) => [...ls, { key: uuid(), new_product: np, name: np.name, unit: np.unit, qty: '1', unit_cost: cost }]);
          setQ('');
          setNewItem(null);
        }}
      />
      <SupplierFormSheet open={addingSupplier} onClose={() => setAddingSupplier(false)} onSaved={(s: Supplier) => setSupplierId(s.id)} />
    </div>
  );
}

function NewItemSheet({
  open,
  initialName,
  initialBarcode,
  onClose,
  onAdd,
}: {
  open: boolean;
  initialName: string;
  initialBarcode: string;
  onClose: () => void;
  onAdd: (np: NonNullable<Line['new_product']>, unitCost: string) => void;
}) {
  const [name, setName] = useState('');
  const [sale, setSale] = useState('');
  const [cost, setCost] = useState('');
  const [unit, setUnit] = useState('pc');
  const [barcode, setBarcode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setSale('');
    setCost('');
    setUnit('pc');
    setBarcode(initialBarcode);
    setErr(null);
  }, [open, initialName, initialBarcode]);

  const add = () => {
    if (!name.trim()) return setErr(t('Enter the item name'));
    if (!(Number(sale) > 0)) return setErr(t('Enter the sale price'));
    if (cost === '') return setErr(t('Enter the cost price'));
    if (barcode && !/^[A-Za-z0-9-]{3,32}$/.test(barcode)) return setErr(t('Barcode should be 3–32 letters/digits'));
    onAdd({ name: name.trim(), sale_price: sale, unit: unit.trim() || 'pc', barcode: barcode || null }, cost);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('New item')}
      footer={
        <Button block size="lg" onClick={add}>
          {t('Add to purchase')}
        </Button>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Field label={t('Item name')} htmlFor="ni-name">
          <Input id="ni-name" data-autofocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Cost each')} htmlFor="ni-cost">
            <Input id="ni-cost" mono inputMode="decimal" value={cost} onChange={(e) => setCost(sanitizeAmount(e.target.value))} />
          </Field>
          <Field label={t('Sale price')} htmlFor="ni-sale">
            <Input id="ni-sale" mono inputMode="decimal" value={sale} onChange={(e) => setSale(sanitizeAmount(e.target.value))} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Unit')} htmlFor="ni-unit">
            <Input id="ni-unit" maxLength={12} value={unit} onChange={(e) => setUnit(e.target.value)} />
          </Field>
          <Field label={t('Barcode')} hint={t('Optional')} htmlFor="ni-bar">
            <Input id="ni-bar" mono value={barcode} onChange={(e) => setBarcode(e.target.value.trim())} />
          </Field>
        </div>
        {err && <p className="text-sm font-semibold text-rose">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </BottomSheet>
  );
}

