import { useQuery } from '@tanstack/react-query';
import { BookOpen, ChevronRight, CornerDownLeft, Package, ReceiptText, Search, Truck, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useCustomers, useProducts, useShop } from '../../hooks/useShopData';
import { api } from '../../lib/apiClient';
import { formatMinor, formatMoney, formatQty, toMinor } from '../../lib/currency';
import { relativeDay } from '../../lib/dates';
import type { Permission } from '../../lib/permissions';
import { BillSheet } from '../pos/BillSheet';
import { t } from '../../i18n';

interface ServerHits {
  bills: Array<{ id: string; invoice_no: number; total: string; status: string; created_at: string; customer_name: string | null }>;
  suppliers: Array<{ id: string; name: string; phone: string | null; current_balance: string }>;
}

const PAGES: Array<{ label: string; to: string; words: string; perm?: Permission }> = [
  { label: t('New sale'), to: '/sale', words: 'sale pos counter bill' },
  { label: t('Khata'), to: '/khata', words: 'khata udhaar customers credit' },
  { label: t('Stock'), to: '/stock', words: 'stock items products inventory' },
  { label: t('Import items'), to: '/stock/import', words: 'import excel csv upload items', perm: 'stock.manage' },
  { label: t('Expenses'), to: '/more/expenses', words: 'expenses kharcha bills' },
  { label: t('Order stock'), to: '/more/reorder', words: 'order reorder low stock supplier restock', perm: 'purchases.manage' },
  { label: t('Suppliers & purchases'), to: '/more/suppliers', words: 'suppliers purchases distributor buy', perm: 'purchases.manage' },
  { label: t('Reports & profit'), to: '/more/reports', words: 'reports profit sales best sellers margin', perm: 'dashboard.full' },
  { label: t('Day close'), to: '/more/close-day', words: 'day close cash drawer counted', perm: 'closing.manage' },
  { label: t('Activity'), to: '/more/activity', words: 'activity history refunds' },
  { label: t('Team'), to: '/more/team', words: 'team cashier staff', perm: 'team.manage' },
  { label: t('Settings'), to: '/more/settings', words: 'settings printer pin text size bank' },
];

/**
 * One search box for everything: customers and items come from this phone (instant, works
 * offline); bill numbers and suppliers come from the server when online.
 */
export function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const { can } = useShop();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q.trim());
  const [bill, setBill] = useState<string | null>(null);
  const customers = useCustomers('all', '');
  const products = useProducts(false);

  useEffect(() => {
    if (!open) return;
    setQ('');
    setTimeout(() => input.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  const needle = dq.toLowerCase();
  const digits = needle.replace(/[\s-]/g, '');
  const local = useMemo(() => {
    if (!needle) return { customers: [], items: [], pages: [] };
    return {
      customers: (customers.data ?? []).filter((c) => c.name.toLowerCase().includes(needle) || (digits.length >= 3 && (c.phone ?? '').includes(digits.replace(/^0/, '')))).slice(0, 6),
      items: (products.data ?? []).filter((p) => p.name.toLowerCase().includes(needle) || p.barcode?.toLowerCase() === needle || p.category?.toLowerCase().includes(needle)).slice(0, 6),
      pages: PAGES.filter((p) => (!p.perm || can(p.perm)) && (p.label.toLowerCase().includes(needle) || p.words.includes(needle))).slice(0, 3),
    };
  }, [needle, digits, customers.data, products.data, can]);

  const server = useQuery({
    queryKey: ['search', dq],
    enabled: open && online && dq.length > 0,
    staleTime: 15_000,
    queryFn: () => api<ServerHits>(`/search?q=${encodeURIComponent(dq)}`),
  });

  const go = (to: string) => {
    onClose();
    navigate(to);
  };
  const nothing =
    needle && !local.customers.length && !local.items.length && !local.pages.length && !server.data?.bills.length && !server.data?.suppliers.length && !server.isFetching;

  if (!open) return <BillSheet invoiceId={bill} onClose={() => setBill(null)} />;

  const row = 'pressable flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-muted';
  // Portal: the header that opens this is a sticky stacking context.
  return createPortal(
    <>
      <div className="fixed inset-0 z-50 flex flex-col bg-surface md:items-center md:bg-black/40 md:p-10" role="dialog" aria-modal="true" aria-label={t('Search')}>
        <div className="flex w-full flex-1 flex-col overflow-hidden bg-surface md:max-w-xl md:flex-none md:rounded-lg md:shadow-xl">
          <div className="flex items-center gap-2 border-b border-line p-3">
            <Search className="size-5 shrink-0 text-ink-muted" />
            <input
              ref={input}
              type="text"
              inputMode="search"
              autoComplete="off"
              enterKeyHint="search"
              className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none"
              placeholder={t('Customer, item, bill number…')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label={t('Search everything')}
            />
            <button type="button" onClick={onClose} aria-label={t('Close search')} className="pressable grid size-11 place-items-center rounded-full hover:bg-muted">
              <X className="size-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto pb-6 md:max-h-[60vh]">
            {!needle && (
              <p className="p-6 text-center text-sm text-ink-muted">
                {t('Type a name, phone, item or bill number (like')}{' '}<span className="num">#120</span>).
              </p>
            )}
            {local.customers.length > 0 && (
              <Section title={t('Customers')}>
                {local.customers.map((c) => (
                  <button key={c.id} type="button" className={row} onClick={() => go(`/khata/${c.id}`)}>
                    <BookOpen className="size-5 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{c.name}</span>
                      {c.phone && <span className="num text-xs text-ink-muted">{c.phone}</span>}
                    </span>
                    {toMinor(c.current_balance) !== 0 && (
                      <span className={`num text-sm font-semibold ${toMinor(c.current_balance) > 0 ? 'text-rose dark:text-rose-accent' : 'text-cash dark:text-cash-accent'}`}>
                        {formatMinor(Math.abs(toMinor(c.current_balance)))}
                      </span>
                    )}
                  </button>
                ))}
              </Section>
            )}
            {local.items.length > 0 && (
              <Section title={t('Items')}>
                {local.items.map((p) => (
                  <button key={p.id} type="button" className={row} onClick={() => go(`/stock?q=${encodeURIComponent(p.name)}`)}>
                    <Package className="size-5 shrink-0 text-amber" />
                    <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                    <span className="num shrink-0 text-xs text-ink-muted">
                      {formatMoney(p.sale_price)} · {formatQty(p.stock_qty)} {p.unit}
                    </span>
                  </button>
                ))}
              </Section>
            )}
            {!!server.data?.bills.length && (
              <Section title={t('Bills')}>
                {server.data.bills.map((b) => (
                  <button key={b.id} type="button" className={row} onClick={() => setBill(b.id)}>
                    <ReceiptText className="size-5 shrink-0 text-cash" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">
                        {t('Bill #')}{b.invoice_no}
                        {b.customer_name && ` · ${b.customer_name}`}
                      </span>
                      <span className="text-xs text-ink-muted">{relativeDay(b.created_at)}</span>
                    </span>
                    <span className="num text-sm font-semibold">{formatMoney(b.total)}</span>
                  </button>
                ))}
              </Section>
            )}
            {!!server.data?.suppliers.length && (
              <Section title={t('Suppliers')}>
                {server.data.suppliers.map((s) => (
                  <button key={s.id} type="button" className={row} onClick={() => go(`/more/suppliers/${s.id}`)}>
                    <Truck className="size-5 shrink-0 text-amber" />
                    <span className="min-w-0 flex-1 truncate font-semibold">{s.name}</span>
                    {toMinor(s.current_balance) > 0 && <span className="num text-sm font-semibold text-rose">{t('owe')}{' '}{formatMoney(s.current_balance)}</span>}
                  </button>
                ))}
              </Section>
            )}
            {local.pages.length > 0 && (
              <Section title={t('Go to')}>
                {local.pages.map((p) => (
                  <button key={p.to} type="button" className={row} onClick={() => go(p.to)}>
                    <CornerDownLeft className="size-5 shrink-0 text-ink-muted" />
                    <span className="flex-1 font-semibold">{p.label}</span>
                    <ChevronRight className="size-4 text-ink-muted" />
                  </button>
                ))}
              </Section>
            )}
            {nothing && <p className="p-6 text-center text-sm text-ink-muted">{t('Nothing found for “')}{dq}”.</p>}
            {needle && !online && <p className="px-4 pt-2 text-center text-xs text-ink-muted">{t('Offline: searching customers and items on this phone only.')}</p>}
          </div>
        </div>
      </div>
      <BillSheet invoiceId={bill} onClose={() => setBill(null)} />
    </>,
    document.body,
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="pt-3">
      <h3 className="px-4 pb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">{title}</h3>
      <div className="divide-y divide-line">{children}</div>
    </section>
  );
}
