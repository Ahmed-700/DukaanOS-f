import { useQuery } from '@tanstack/react-query';
import { ChevronRight, PackagePlus, Send, Truck, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { FilterPills } from '../components/ui/FilterPills';
import { Button, Card, EmptyState, PageHeader, Pill } from '../components/ui/primitives';
import { SkeletonList } from '../components/ui/SkeletonList';
import { api } from '../lib/apiClient';
import { formatMinor, formatMoney, toMinor } from '../lib/currency';
import { relativeDay } from '../lib/dates';
import type { PurchaseRow } from '../types/api';
import { PurchaseDetailSheet, SupplierFormSheet, useSuppliers } from '../components/suppliers/SupplierParts';
import { ps, t } from '../i18n';

/** Who you buy from, what you owe them, and every stock purchase. Owner only. */
export default function SuppliersPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'purchases' ? 'purchases' : 'suppliers';
  const suppliers = useSuppliers();
  const purchases = useQuery({
    queryKey: ['purchases'],
    enabled: tab === 'purchases',
    queryFn: async () => (await api<{ purchases: PurchaseRow[] }>('/purchases?days=90')).purchases,
  });
  const [adding, setAdding] = useState(false);
  const [openPurchase, setOpenPurchase] = useState<string | null>(null);
  const owed = (suppliers.data ?? []).reduce((a, s) => a + Math.max(0, toMinor(s.current_balance)), 0);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t('Suppliers')}
        subtitle={
          owed > 0 ? (
            <>
              {t('You owe')}{' '}<span className="num font-semibold text-rose dark:text-rose-accent">{formatMinor(owed)}</span>
            </>
          ) : (
            t('Purchases and supplier khata')
          )
        }
        action={
          <div className="flex gap-2">
            <Button variant="secondary" icon={<UserPlus className="size-4" />} aria-label={t('Add supplier')} onClick={() => setAdding(true)}>
              <span className="hidden sm:inline">{t('Add supplier')}</span>
            </Button>
            <Link to="/more/reorder">
              <Button variant="secondary" icon={<Send className="size-4" />} aria-label={t('Order stock')}>
                <span className="hidden sm:inline">{t('Order stock')}</span>
              </Button>
            </Link>
            <Link to="/more/purchases/new">
              <Button icon={<PackagePlus className="size-5" />}>
                <span className="hidden sm:inline">{t('New purchase')}</span>
                <span className="sm:hidden">{t('Buy')}</span>
              </Button>
            </Link>
          </div>
        }
      />
      <div className="mb-3">
        <FilterPills
          label={t('View')}
          value={tab}
          onChange={(v) => setParams(v === 'suppliers' ? {} : { tab: v }, { replace: true })}
          options={[
            { value: 'suppliers', label: t('Suppliers'), count: suppliers.data?.length },
            { value: 'purchases', label: t('Purchases') },
          ]}
        />
      </div>

      {tab === 'suppliers' ? (
        suppliers.isLoading ? (
          <SkeletonList rows={4} />
        ) : suppliers.isError ? (
          <Card className="text-sm text-rose">{(suppliers.error as Error).message}</Card>
        ) : !suppliers.data?.length ? (
          <Card>
            <EmptyState
              icon={<Truck className="size-6" />}
              title={t('No suppliers yet')}
              body={t('Add the distributors you buy from. Record each delivery as a purchase: stock and costs update, and you see what you owe.')}
              action={<Button onClick={() => setAdding(true)}>{t('Add supplier')}</Button>}
            />
          </Card>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
            {suppliers.data.map((s) => {
              const bal = toMinor(s.current_balance);
              return (
                <li key={s.id}>
                  <Link to={`/more/suppliers/${s.id}`} className="pressable flex items-center gap-3 px-4 py-3 hover:bg-muted/60">
                    <div className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-tint text-on-primary-tint">
                      <Truck className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{s.name}</p>
                      <p className="truncate text-xs text-ink-muted">
                        {s.phone && <span className="num">{s.phone} · </span>}
                        {s.last_entry_at ? `Last: ${relativeDay(s.last_entry_at)}` : t('No purchases yet')}
                      </p>
                    </div>
                    <div className="shrink-0 text-end">
                      <p className={`num font-semibold ${bal > 0 ? 'text-rose dark:text-rose-accent' : bal < 0 ? 'text-cash dark:text-cash-accent' : 'text-ink-muted'}`}>
                        {formatMinor(Math.abs(bal))}
                      </p>
                      <p className="text-[0.6875rem] font-semibold uppercase tracking-wide text-ink-muted">{bal > 0 ? t('You owe') : bal < 0 ? t('Advance') : t('Settled')}</p>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-ink-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )
      ) : purchases.isLoading ? (
        <SkeletonList rows={4} />
      ) : !purchases.data?.length ? (
        <Card>
          <EmptyState icon={<PackagePlus className="size-6" />} title={t('No purchases in the last 90 days')} body={t('Record a delivery to add stock and update costs.')} />
        </Card>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
          {purchases.data.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setOpenPurchase(p.id)} className="pressable flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-muted/60">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.supplier_name ?? t('Cash purchase')}</p>
                  <p className="truncate text-xs text-ink-muted">
                    {relativeDay(p.created_at)}
                    {p.bill_number && ` · Bill ${p.bill_number}`} · {p.item_count}{' '}{t('item')}{p.item_count === 1 ? '' : ps()}
                  </p>
                </div>
                <div className="shrink-0 text-end">
                  <p className="num font-semibold">{formatMoney(p.total)}</p>
                  {toMinor(p.on_credit) > 0 ? <Pill tone="amber">{t('Credit')}{' '}{formatMoney(p.on_credit)}</Pill> : <Pill tone="cash">{t('Paid')}</Pill>}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <SupplierFormSheet open={adding} onClose={() => setAdding(false)} />
      <PurchaseDetailSheet id={openPurchase} onClose={() => setOpenPurchase(null)} />
    </div>
  );
}

