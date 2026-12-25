import { useQueryClient } from '@tanstack/react-query';
import { Calculator, PackagePlus, ScanBarcode, Search } from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { BarcodeScannerSheet } from '../components/scan/BarcodeScannerSheet';
import { useToast } from '../components/ui/Toast';
import { CustomerPicker } from '../components/khata/CustomerPicker';
import { CartBottomSheet, CartPanel, type PayMethod } from '../components/pos/CartBottomSheet';
import { ProductQuickCard } from '../components/pos/ProductQuickCard';
import { ReceiptSuccessSheet, type ReceiptData } from '../components/pos/ReceiptSuccessSheet';
import { SplitPaymentModal, type SplitResult } from '../components/pos/SplitPaymentModal';
import { useCart } from '../components/pos/useCart';
import { BottomSheet } from '../components/ui/BottomSheet';
import { FilterPills } from '../components/ui/FilterPills';
import { NumericKeypadInput, sanitizeAmount } from '../components/ui/NumericKeypadInput';
import { Button, EmptyState, Field, Input } from '../components/ui/primitives';
import { SkeletonBlock } from '../components/ui/SkeletonList';
import { rememberSale } from '../db/indexedDb';
import { enqueue } from '../db/syncEngine';
import { itemSignature, useLedgerGuards } from '../hooks/useLedgerGuards';
import { applyOptimisticSale, useProducts, useShop } from '../hooks/useShopData';
import { formatMinor, fromMinor, lineTotalMinor, toMinor } from '../lib/currency';
import { uuid } from '../lib/validators';
import type { Customer } from '../types/database';
import { t } from '../i18n';

export default function PosSalePage() {
  const { shop, can, role, member } = useShop();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [scanOpen, setScanOpen] = useState(false);
  const guard = useLedgerGuards();
  const cart = useCart();
  const { data: products, isLoading } = useProducts();
  const [params] = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);

  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const [category, setCategory] = useState('all');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [pendingMethod, setPendingMethod] = useState<PayMethod | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  // PWA shortcut "New Sale" → /sale?focus=cart: ready to search/scan immediately.
  useEffect(() => {
    if (params.get('focus') === 'cart') searchRef.current?.focus();
  }, [params]);

  const categories = useMemo(() => {
    const set = new Set((products ?? []).map((p) => p.category).filter((c): c is string => !!c));
    return [{ value: 'all', label: t('All items') }, ...[...set].sort().map((c) => ({ value: c, label: c }))];
  }, [products]);

  const visible = useMemo(() => {
    const needle = dq.trim().toLowerCase();
    return (products ?? []).filter(
      (p) => (category === 'all' || p.category === category) && (!needle || p.name.toLowerCase().includes(needle) || p.barcode?.toLowerCase() === needle),
    );
  }, [products, dq, category]);

  const qtyInCart = (id: string) => cart.lines.filter((l) => l.product_id === id).reduce((a, l) => a + l.qtyMinor, 0);

  /** Barcode scanners type the code + Enter. Exact barcode match adds instantly. */
  const onSearchEnter = () => {
    const code = q.trim().toLowerCase();
    const hit = products?.find((p) => p.barcode?.toLowerCase() === code) ?? (visible.length === 1 ? visible[0] : undefined);
    if (hit) {
      cart.addProduct(hit, toMinor(hit.sale_price));
      setQ('');
    }
  };

  /** Camera scan: each code adds one of that item; the scanner stays open for the next. */
  const onScan = useCallback(
    (code: string) => {
      const hit = products?.find((p) => p.barcode?.toLowerCase() === code.toLowerCase());
      if (hit) {
        cart.addProduct(hit, toMinor(hit.sale_price));
        toast.success(`${hit.name} added`);
      } else if (can('stock.manage')) {
        toast.info(t('No item has barcode {a}', { a: code }), { label: t('Add item'), onClick: () => navigate(`/stock?new=1&barcode=${encodeURIComponent(code)}`) });
      } else {
        toast.error(t('No item has barcode {a}. Ask the owner to add it.', { a: code }));
      }
      return true;
    },
    [products, cart, toast, can, navigate],
  );
  const closeScan = useCallback(() => setScanOpen(false), []);

  const commit = async (method: PayMethod, split?: SplitResult, customerOverride?: Customer | null) => {
    const customer = customerOverride !== undefined ? customerOverride : cart.customer;
    const total = cart.totalMinor;
    if (!cart.lines.length || total < 0) return;

    if ((method === 'khata' || (split && split.creditMinor > 0)) && !customer) {
      setPendingMethod(method);
      setPickerOpen(true);
      return;
    }
    let cash = 0;
    let bank = 0;
    let credit = 0;
    if (method === 'cash') cash = total;
    else if (method === 'bank') bank = total;
    else if (method === 'khata') credit = total;
    else if (split) ({ cashMinor: cash, bankMinor: bank, creditMinor: credit } = split);

    const items = cart.lines.map((l) => ({ product_id: l.product_id, name: l.name, qtyMinor: l.qtyMinor }));
    setBusy(true);
    try {
      let overrideToken: string | undefined;
      let confirmDuplicate: boolean | undefined;
      if (customer) {
        const g = await guard({ customer, kind: 'sale', totalMinor: total, creditMinor: credit, items });
        if (!g.ok) return;
        overrideToken = g.overrideToken;
        confirmDuplicate = g.confirmDuplicate;
      }
      const client_tx_id = uuid();
      await enqueue(
        {
          type: 'sale',
          client_tx_id,
          device_created_at: new Date().toISOString(),
          customer_id: customer?.id ?? null,
          items: cart.lines.map((l) => ({ product_id: l.product_id, name: l.name, qty: fromMinor(l.qtyMinor), unit_price: fromMinor(l.unitMinor) })),
          discount: fromMinor(cart.discountMinor),
          payments: { cash: fromMinor(cash), bank: fromMinor(bank), credit: fromMinor(credit) },
          credit_override_token: overrideToken,
          confirm_duplicate: confirmDuplicate,
        },
        `Bill ${formatMinor(total)}${customer ? ` · ${customer.name}` : ''}`,
      );
      await rememberSale({ client_tx_id, customer_id: customer?.id ?? null, total: fromMinor(total), signature: itemSignature(items), at: Date.now() });
      await applyOptimisticSale(qc, items, customer?.id ?? null, credit);

      setReceipt({
        client_tx_id,
        shopName: shop?.name ?? 'DukaanOS',
        createdAt: new Date().toISOString(),
        discount: cart.discountMinor > 0 ? fromMinor(cart.discountMinor) : null,
        customerId: customer?.id ?? null,
        customerDue: customer?.due_date ?? null,
        servedBy: role === 'cashier' ? (member?.display_name ?? null) : null,
        items: cart.lines.map((l) => ({ name: l.name, qty: fromMinor(l.qtyMinor), line_total: fromMinor(lineTotalMinor(l.qtyMinor, l.unitMinor)) })),
        total: fromMinor(total),
        paid: { cash: fromMinor(cash), bank: fromMinor(bank), credit: fromMinor(credit) },
        customerName: customer?.name ?? null,
        customerPhone: customer?.phone ?? null,
        balanceAfter: customer ? fromMinor(toMinor(customer.current_balance) + credit) : null,
      });
      cart.clear();
      setSheetOpen(false);
      setSplitOpen(false);
      navigator.vibrate?.(30);
    } finally {
      setBusy(false);
    }
  };

  const onPay = (m: PayMethod) => (m === 'split' ? setSplitOpen(true) : void commit(m));

  const panelProps = {
    cart,
    busy,
    onPay,
    onPickCustomer: () => {
      setPendingMethod(null);
      setPickerOpen(true);
    },
  };

  return (
    <div className="md:grid md:grid-cols-[minmax(0,1fr)_380px] md:gap-6">
      <section>
        <div className="mb-3 flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
            <Input
              ref={searchRef}
              type="search"
              enterKeyHint="go"
              placeholder={t('Search item or scan barcode')}
              className="ps-10"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onSearchEnter()}
              aria-label={t('Search products')}
            />
          </div>
          <Button variant="tint" icon={<ScanBarcode className="size-5" />} onClick={() => setScanOpen(true)} aria-label={t('Scan barcode')}>
            <span className="hidden sm:inline">{t('Scan')}</span>
          </Button>
          <Button variant="tint" icon={<Calculator className="size-5" />} onClick={() => setCustomOpen(true)} aria-label={t('Custom item')}>
            <span className="hidden sm:inline">{t('Custom item')}</span>
          </Button>
        </div>
        {categories.length > 1 && (
          <div className="mb-3">
            <FilterPills label={t('Categories')} value={category} onChange={setCategory} options={categories} />
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <SkeletonBlock key={i} className="h-28 rounded-md" />
            ))}
          </div>
        ) : !products?.length ? (
          <EmptyState
            icon={<PackagePlus className="size-6" />}
            title={t('No items yet')}
            body={t('Add your fast-moving items in Stock, or use Custom item for one-off sales.')}
            action={
              <Link to="/stock?new=1">
                <Button>{t('Add items')}</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 pb-20 sm:grid-cols-3 md:pb-0 xl:grid-cols-4">
            {visible.map((p) => (
              <ProductQuickCard key={p.id} p={p} inCartQty={qtyInCart(p.id)} onAdd={() => cart.addProduct(p, toMinor(p.sale_price))} />
            ))}
            {!visible.length && <p className="col-span-full py-8 text-center text-sm text-ink-muted">{t('No items match “')}{q}”</p>}
          </div>
        )}
      </section>

      {/* Desktop cart */}
      <aside className="hidden md:block">
        <div className="sticky top-20 rounded-md border border-line bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl">{t('Current bill')}</h2>
            <span className="num text-sm text-ink-muted">{cart.count}{' '}{t('items')}</span>
          </div>
          <CartPanel {...panelProps} />
        </div>
      </aside>

      {/* Mobile cart */}
      <CartBottomSheet {...panelProps} open={sheetOpen} setOpen={setSheetOpen} />

      <CustomerPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(c) => {
          cart.setCustomer(c);
          setPickerOpen(false);
          // Continue the checkout that needed a customer (khata / split remainder).
          if (pendingMethod === 'khata') void commit('khata', undefined, c);
          setPendingMethod(null);
        }}
      />
      <SplitPaymentModal
        open={splitOpen}
        onClose={() => setSplitOpen(false)}
        totalMinor={cart.totalMinor}
        hasCustomer={!!cart.customer}
        onPickCustomer={() => {
          setPendingMethod('split');
          setPickerOpen(true);
        }}
        onConfirm={(r) => void commit('split', r)}
      />
      <BarcodeScannerSheet open={scanOpen} onClose={closeScan} onDetect={onScan} title={t('Scan items')} hint={t('Each scan adds one. Keep scanning, then close.')} />
      <CustomItemSheet open={customOpen} onClose={() => setCustomOpen(false)} onAdd={(n, p, qy) => cart.addCustom(n, p, qy)} />
      <ReceiptSuccessSheet
        receipt={receipt}
        onNewSale={() => {
          setReceipt(null);
          setTimeout(() => searchRef.current?.focus(), 200);
        }}
      />
    </div>
  );
}

function CustomItemSheet({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (name: string, unitMinor: number, qtyMinor: number) => void }) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [qty, setQty] = useState('1');
  useEffect(() => {
    if (open) {
      setName('');
      setPrice('');
      setQty('1');
    }
  }, [open]);
  const priceMinor = toMinor(price || '0');
  const qtyMinor = toMinor(qty || '0');
  const valid = priceMinor > 0 && qtyMinor > 0;
  const add = () => {
    if (!valid) return;
    onAdd(name.trim() || 'Custom item', priceMinor, qtyMinor);
    onClose();
  };
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('Custom item')}
      footer={
        <Button block size="lg" disabled={!valid} onClick={add}>
          {t('Add')}{' '}{valid ? formatMinor(lineTotalMinor(qtyMinor, priceMinor)) : ''}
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
        <NumericKeypadInput autoFocus label={t('Price')} value={price} onChange={setPrice} />
        <div className="grid grid-cols-[1fr_100px] gap-2">
          <Field label={t('Item name')} hint={t('Optional')} htmlFor="ci-name">
            <Input id="ci-name" placeholder={t('e.g. Loose sugar')} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t('Qty')} htmlFor="ci-qty">
            <Input id="ci-qty" mono inputMode="decimal" value={qty} onChange={(e) => setQty(sanitizeAmount(e.target.value))} />
          </Field>
        </div>
        <button type="submit" className="hidden" />
      </form>
    </BottomSheet>
  );
}
