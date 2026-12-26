import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, FileUp, Package, PackagePlus, ScanBarcode, Search, SlidersHorizontal, Truck } from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { BarcodeScannerSheet } from '../components/scan/BarcodeScannerSheet';
import { ProductPhotoField, type PhotoChange } from '../components/upload/ProductPhotoField';
import { SupplierSelect } from '../components/suppliers/SupplierSelect';
import { relativeDay } from '../lib/dates';
import { z } from 'zod';
import { useElevation } from '../components/auth/PinLockModal';
import { StockBadge } from '../components/pos/ProductQuickCard';
import { BottomSheet } from '../components/ui/BottomSheet';
import { FilterPills } from '../components/ui/FilterPills';
import { sanitizeAmount } from '../components/ui/NumericKeypadInput';
import { Button, Card, EmptyState, Field, Input, PageHeader, SegmentedControl } from '../components/ui/primitives';
import { SkeletonList } from '../components/ui/SkeletonList';
import { useToast } from '../components/ui/Toast';
import { useProducts, useShop } from '../hooks/useShopData';
import { api, ApiError, currentElevation } from '../lib/apiClient';
import { formatMinor, formatMoney, formatQty, toMinor } from '../lib/currency';
import { fieldErrors } from '../lib/validators';
import type { Product } from '../types/database';
import { t } from '../i18n';

type Filter = 'all' | 'low' | 'out';

export default function StockPage() {
  const [params, setParams] = useSearchParams();
  const { withElevation } = useElevation();
  const { can } = useShop();
  const manage = can('stock.manage');
  const [showCost, setShowCost] = useState(false);
  const base = useProducts(false);
  const withCost = useProducts(true);
  const [q, setQ] = useState(() => params.get('q') ?? '');
  const dq = useDeferredValue(q);
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Product | 'new' | null>(params.get('new') ? 'new' : null);
  // From the counter's "Add item" on an unknown scan: open a new item with that barcode.
  const [newBarcode, setNewBarcode] = useState(params.get('barcode') ?? '');
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (params.get('new') || params.get('barcode')) {
      params.delete('new');
      params.delete('barcode');
      setParams(params, { replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Scan to find an item; an unknown code offers to create it. */
  const onScan = useCallback(
    (code: string) => {
      const hit = base.data?.find((p) => p.barcode?.toLowerCase() === code.toLowerCase());
      if (hit) {
        setQ(code);
        if (manage) setAdjusting(hit);
      } else if (manage) {
        setNewBarcode(code);
        setEditing('new');
      } else {
        toast.error(t('No item has barcode {a}', { a: code }));
      }
      return false;
    },
    [base.data, manage, toast],
  );
  const closeScan = useCallback(() => setScanOpen(false), []);

  // Cost visibility dies with the 5-minute elevation token (or on idle/background).
  useEffect(() => {
    if (!showCost) return;
    const t = setInterval(() => !currentElevation() && setShowCost(false), 10_000);
    return () => clearInterval(t);
  }, [showCost]);

  const products = (showCost ? withCost.data : base.data) ?? base.data;

  useEffect(() => {
    const id = params.get('restock');
    if (id && base.data) {
      const p = base.data.find((x) => x.id === id);
      if (p) setAdjusting(p);
      params.delete('restock');
      setParams(params, { replace: true });
    }
  }, [params, setParams, base.data]);

  const list = useMemo(() => {
    const needle = dq.trim().toLowerCase();
    return (products ?? []).filter((p) => {
      const qty = toMinor(p.stock_qty);
      if (filter === 'out' && qty > 0) return false;
      if (filter === 'low' && (qty <= 0 || qty > toMinor(p.low_stock_threshold))) return false;
      return !needle || p.name.toLowerCase().includes(needle) || p.barcode?.toLowerCase().includes(needle) || p.category?.toLowerCase().includes(needle);
    });
  }, [products, dq, filter]);

  const counts = useMemo(() => {
    const rows = base.data ?? [];
    return {
      low: rows.filter((p) => toMinor(p.stock_qty) > 0 && toMinor(p.stock_qty) <= toMinor(p.low_stock_threshold)).length,
      out: rows.filter((p) => toMinor(p.stock_qty) <= 0).length,
    };
  }, [base.data]);

  const toggleCost = async () => {
    if (showCost) return setShowCost(false);
    const ok = await withElevation('Show cost prices', async () => {
      await withCost.refetch();
      return true;
    });
    if (ok) setShowCost(true);
  };

  return (
    <div>
      <PageHeader
        title={t('Stock')}
        subtitle={`${base.data?.length ?? 0} items`}
        action={
          manage ? (
            <div className="flex gap-2">
              <Link to="/stock/import">
                <Button variant="secondary" icon={<FileUp className="size-4" />} aria-label={t('Import items')}>
                  <span className="hidden sm:inline">{t('Import')}</span>
                </Button>
              </Link>
              {can('cost.view') && (
                <Button variant="secondary" icon={showCost ? <EyeOff className="size-4" /> : <Eye className="size-4" />} onClick={() => void toggleCost()}>
                  <span className="hidden sm:inline">{showCost ? t('Hide cost') : t('Show cost')}</span>
                </Button>
              )}
              <Button icon={<PackagePlus className="size-5" />} onClick={() => { setNewBarcode(''); setEditing('new'); }}>
                <span className="hidden sm:inline">{t('Add item')}</span>
              </Button>
            </div>
          ) : undefined
        }
      />
      <div className="mb-3 space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
            <Input type="search" placeholder={t('Search item, barcode, category')} className="ps-10" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Search stock')} />
          </div>
          <Button variant="tint" icon={<ScanBarcode className="size-5" />} onClick={() => setScanOpen(true)} aria-label={t('Scan barcode')} />
        </div>
        <FilterPills
          label={t('Stock filters')}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('All') },
            { value: 'low', label: t('Low stock'), count: counts.low },
            { value: 'out', label: t('Out of stock'), count: counts.out },
          ]}
        />
      </div>

      {can('purchases.manage') && filter !== 'all' && counts.low + counts.out > 0 && (
        <Link to="/more/reorder" className="mb-3 block">
          <Button block variant="cash" icon={<Truck className="size-5" />}>
            {t('Order low items from suppliers')}
          </Button>
        </Link>
      )}

      {base.isLoading ? (
        <SkeletonList rows={6} />
      ) : !list.length ? (
        <Card>
          <EmptyState
            icon={<Package className="size-6" />}
            title={base.data?.length ? t('Nothing matches') : t('No items yet')}
            body={base.data?.length ? undefined : t('Add your fast-moving items so billing is one tap.')}
            action={
              !base.data?.length && manage ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => setEditing('new')}>{t('Add first item')}</Button>
                  <Link to="/stock/import">
                    <Button variant="secondary" icon={<FileUp className="size-4" />}>
                      {t('Import a list')}
                    </Button>
                  </Link>
                </div>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
          {list.map((p) => {
            const margin = showCost && p.cost_price != null ? toMinor(p.sale_price) - toMinor(p.cost_price) : null;
            return (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                {p.image_url && (
                  <img src={p.image_url} alt="" loading="lazy" decoding="async" className="size-11 shrink-0 rounded border border-line bg-white object-contain" />
                )}
                <button type="button" disabled={!manage} onClick={() => setEditing(p)} className="pressable min-w-0 flex-1 text-start disabled:opacity-100">
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                    <span className="num">{formatMoney(p.sale_price)}</span>
                    {p.category && <span>· {p.category}</span>}
                    {p.ordered_at && <span className="font-semibold text-amber">· {t('Ordered: {when}', { when: relativeDay(p.ordered_at) })}</span>}
                    {showCost && (
                      <span className="num text-on-primary-tint">
                        {t('· cost')}{' '}{p.cost_price != null ? formatMoney(p.cost_price) : '—'}
                        {margin !== null && ` · margin ${formatMinor(margin)}`}
                      </span>
                    )}
                  </p>
                </button>
                <StockBadge p={p} />
                {manage && (
                  <Button size="sm" variant="secondary" aria-label={t('Adjust stock for {a}', { a: p.name })} onClick={() => setAdjusting(p)}>
                    <SlidersHorizontal className="size-4" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ProductSheet product={editing} costVisible={showCost} initialBarcode={newBarcode} onClose={() => setEditing(null)} />
      <BarcodeScannerSheet open={scanOpen} onClose={closeScan} onDetect={onScan} title={t('Find item by barcode')} />
      <AdjustStockSheet product={adjusting} onClose={() => setAdjusting(null)} />
    </div>
  );
}

const ProductSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(80),
  sale_price: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, 'Enter a price'),
  cost_price: z.string().regex(/^(\d{1,10}(\.\d{1,2})?)?$/, 'Enter a valid cost'),
  stock_qty: z.string().regex(/^\d{0,8}(\.\d{1,2})?$/, 'Enter a quantity'),
  low_stock_threshold: z.string().regex(/^\d{0,8}(\.\d{1,2})?$/, 'Enter a number'),
  category: z.string().max(40),
  barcode: z.string().regex(/^([A-Za-z0-9-]{3,32})?$/, '3–32 letters or digits'),
  unit: z.string().trim().min(1).max(12),
  reorder_qty: z.string().regex(/^\d{0,8}(\.\d{1,2})?$/, t('Enter a quantity')),
});

function ProductSheet({
  product,
  costVisible,
  initialBarcode = '',
  onClose,
}: {
  product: Product | 'new' | null;
  costVisible: boolean;
  initialBarcode?: string;
  onClose: () => void;
}) {
  const [scanOpen, setScanOpen] = useState(false);
  const closeScan = useCallback(() => setScanOpen(false), []);
  const qc = useQueryClient();
  const toast = useToast();
  const isNew = product === 'new';
  const p = product && product !== 'new' ? product : null;
  const [form, setForm] = useState<z.input<typeof ProductSchema>>({ name: '', sale_price: '', cost_price: '', stock_qty: '', low_stock_threshold: '5', category: '', barcode: '', unit: 'pc', reorder_qty: '' });
  const canSuppliers = useShop().can('purchases.manage');
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<PhotoChange>({ kind: 'keep' });

  useEffect(() => {
    if (!product) return;
    setErrors(null);
    setPhoto({ kind: 'keep' });
    setForm({
      name: p?.name ?? '',
      sale_price: p ? String(Number(p.sale_price)) : '',
      cost_price: p?.cost_price != null ? String(Number(p.cost_price)) : '',
      stock_qty: p ? String(Number(p.stock_qty)) : '',
      low_stock_threshold: p ? String(Number(p.low_stock_threshold)) : '5',
      category: p?.category ?? '',
      barcode: p?.barcode ?? (isNew ? initialBarcode : ''),
      unit: p?.unit ?? 'pc',
      reorder_qty: p?.reorder_qty != null ? String(Number(p.reorder_qty)) : '',
    });
    setSupplierId(p?.preferred_supplier_id ?? null);
  }, [product]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: keyof typeof form, numeric = false) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: numeric ? sanitizeAmount(e.target.value) : e.target.value }));

  const save = async () => {
    const errs = fieldErrors(ProductSchema, form);
    setErrors(errs);
    if (errs) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        sale_price: form.sale_price,
        category: form.category.trim() || null,
        barcode: form.barcode.trim() || null,
        unit: form.unit.trim(),
        low_stock_threshold: form.low_stock_threshold || '0',
      };
      // Cost is only sent when it's visible (PIN-elevated); the server ignores it otherwise.
      if (isNew || costVisible) body.cost_price = form.cost_price || null;
      if (isNew) body.stock_qty = form.stock_qty || '0';
      if (canSuppliers) {
        body.preferred_supplier_id = supplierId;
        body.reorder_qty = Number(form.reorder_qty) > 0 ? form.reorder_qty : null;
      }
      const saved = await api<Product>(isNew ? '/products' : `/products/${p!.id}`, { method: isNew ? 'POST' : 'PATCH', body });
      const id = isNew ? saved.id : p!.id;
      // The photo goes up after the item is saved, so a slow upload never loses the item.
      let photoFailed = false;
      try {
        if (photo.kind === 'new') {
          const f = new FormData();
          f.append('photo', photo.image.blob, photo.image.type === 'image/webp' ? 'item.webp' : 'item.jpg');
          await api(`/products/${id}/image`, { form: f });
        } else if (photo.kind === 'remove') {
          await api(`/products/${id}/image`, { method: 'DELETE' });
        }
      } catch {
        photoFailed = true;
      }
      await qc.invalidateQueries({ queryKey: ['products'] });
      if (photoFailed) toast.error(t('Item saved, but the photo didn’t upload. Open the item and try again.'));
      else toast.success(isNew ? t('{a} added', { a: form.name }) : t('Item updated'));
      onClose();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setSaving(false);
    }
  };

  const archive = async () => {
    if (!p || !confirm(t('Remove {a} from the counter? Past bills keep it.', { a: p.name }))) return;
    await api(`/products/${p.id}`, { method: 'PATCH', body: { is_active: false } });
    await qc.invalidateQueries({ queryKey: ['products'] });
    onClose();
  };

  return (
    <BottomSheet
      open={!!product}
      onClose={onClose}
      dismissible={!saving}
      title={isNew ? t('Add item') : t('Edit item')}
      footer={
        <div className="flex gap-2">
          {!isNew && (
            <Button variant="danger-soft" onClick={() => void archive()}>
              {t('Remove')}
            </Button>
          )}
          <Button block size="lg" loading={saving} onClick={() => void save()}>
            {isNew ? t('Add item') : t('Save')}
          </Button>
        </div>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <ProductPhotoField currentUrl={p?.image_url} change={photo} onChange={setPhoto} name={form.name} />
        <Field label={t('Item name')} error={errors?.name} htmlFor="p-name">
          <Input id="p-name" data-autofocus value={form.name} onChange={set('name')} invalid={!!errors?.name} placeholder={t('e.g. Atta 5kg')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Sale price')} error={errors?.sale_price} htmlFor="p-price">
            <Input id="p-price" mono inputMode="decimal" value={form.sale_price} onChange={set('sale_price', true)} invalid={!!errors?.sale_price} />
          </Field>
          <Field label={t('Cost price')} hint={isNew || costVisible ? t('Private') : t('PIN')} error={errors?.cost_price} htmlFor="p-cost">
            <Input
              id="p-cost"
              mono
              inputMode="decimal"
              disabled={!isNew && !costVisible}
              placeholder={!isNew && !costVisible ? '••••' : ''}
              value={!isNew && !costVisible ? '' : form.cost_price}
              onChange={set('cost_price', true)}
            />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {isNew && (
            <Field label={t('Opening stock')} htmlFor="p-qty">
              <Input id="p-qty" mono inputMode="decimal" value={form.stock_qty} onChange={set('stock_qty', true)} placeholder="0" />
            </Field>
          )}
          <Field label={t('Low alert at')} htmlFor="p-low">
            <Input id="p-low" mono inputMode="decimal" value={form.low_stock_threshold} onChange={set('low_stock_threshold', true)} />
          </Field>
          <Field label={t('Unit')} htmlFor="p-unit">
            <Input id="p-unit" value={form.unit} onChange={set('unit')} placeholder={t('pc / kg / L')} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Category')} hint={t('Optional')} htmlFor="p-cat">
            <Input id="p-cat" value={form.category} onChange={set('category')} placeholder={t('Dairy')} />
          </Field>
          <Field label={t('Barcode')} hint={t('Optional')} error={errors?.barcode} htmlFor="p-bar">
            <div className="flex gap-1.5">
              <Input id="p-bar" mono value={form.barcode} onChange={set('barcode')} invalid={!!errors?.barcode} />
              <Button type="button" variant="tint" aria-label={t('Scan barcode')} icon={<ScanBarcode className="size-5" />} onClick={() => setScanOpen(true)} />
            </div>
          </Field>
        </div>
        {canSuppliers && !!product && (
          <div className="grid grid-cols-[1.6fr_1fr] gap-3">
            <Field label={t('Supplier')} hint={t('Optional')} htmlFor="p-supplier">
              <SupplierSelect id="p-supplier" value={supplierId} onChange={setSupplierId} emptyLabel={t('Not set')} />
            </Field>
            <Field label={t('Usual order')} error={errors?.reorder_qty} htmlFor="p-reorder">
              <Input id="p-reorder" mono inputMode="decimal" value={form.reorder_qty} onChange={set('reorder_qty', true)} placeholder={t('Auto')} />
            </Field>
          </div>
        )}
        <button type="submit" className="hidden" />
      </form>
      <BarcodeScannerSheet
        open={scanOpen}
        onClose={closeScan}
        title={t('Scan this item’s barcode')}
        onDetect={(code) => {
          setForm((f) => ({ ...f, barcode: code }));
          return false;
        }}
      />
    </BottomSheet>
  );
}

function AdjustStockSheet({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [mode, setMode] = useState<'add' | 'remove'>('add');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (product) {
      setMode('add');
      setQty('');
      setReason('');
    }
  }, [product]);

  const save = async () => {
    if (!product || !(toMinor(qty || '0') > 0)) return;
    setSaving(true);
    try {
      const delta = (mode === 'add' ? 1 : -1) * Number(qty);
      await api(`/products/${product.id}/adjust-stock`, { body: { delta, reason: reason.trim() || (mode === 'add' ? 'Restock' : 'Damaged / expired') } });
      await qc.invalidateQueries({ queryKey: ['products'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`${product.name}: stock ${mode === 'add' ? '+' : '−'}${qty}`);
      onClose();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={!!product}
      onClose={onClose}
      title={product ? `Stock · ${product.name}` : ''}
      footer={
        <Button block size="lg" variant={mode === 'add' ? 'cash' : 'rose'} loading={saving} disabled={!(toMinor(qty || '0') > 0)} onClick={() => void save()}>
          {mode === 'add' ? t('Add to stock') : t('Remove from stock')}
        </Button>
      }
    >
      {product && (
        <div className="space-y-4">
          <p className="num text-sm text-ink-muted">
            {t('Now:')}{' '}{formatQty(product.stock_qty)} {product.unit}
          </p>
          <SegmentedControl
            value={mode}
            onChange={setMode}
            options={[
              { value: 'add', label: t('Restock (+)') },
              { value: 'remove', label: t('Remove (−)') },
            ]}
          />
          <Field label={t('Quantity')} htmlFor="a-qty">
            <Input id="a-qty" data-autofocus mono inputMode="decimal" value={qty} onChange={(e) => setQty(sanitizeAmount(e.target.value))} placeholder="0" className="text-xl" />
          </Field>
          <Field label={t('Reason')} hint={t('Optional')} htmlFor="a-reason">
            <Input id="a-reason" value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} placeholder={mode === 'add' ? t('Distributor delivery') : t('Damaged / expired')} />
          </Field>
        </div>
      )}
    </BottomSheet>
  );
}
