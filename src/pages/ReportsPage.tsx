import { dateLocale } from '../lib/dates';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarClock, Eye, PackageX, Send, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useElevation } from '../components/auth/PinLockModal';
import { DailySalesChart, type DayPoint } from '../components/reports/DailySalesChart';
import { FilterPills } from '../components/ui/FilterPills';
import { Button, Card, EmptyState, Input, PageHeader, Pill } from '../components/ui/primitives';
import { SkeletonList } from '../components/ui/SkeletonList';
import { useShop } from '../hooks/useShopData';
import { api } from '../lib/apiClient';
import { formatMinor, formatMoney, formatQty, toMinor } from '../lib/currency';
import { dueLabel, daysLate, isoDay } from '../lib/dueDates';
import { shareText } from '../lib/share';
import { ps, t } from '../i18n';

interface Report {
  range: { from: string; to: string; days: number };
  sales: { bills: number; gross: string; discount: string; refunds: string; net: string; cash: string; bank: string; credit: string };
  daily: DayPoint[];
  collections: { cash: string; bank: string };
  expenses: Array<{ category: string; amount: string }>;
  buying: { purchases: string; supplier_cash: string };
  top_items: Array<{ key: string; name: string; custom: boolean; qty: string; revenue: string; profit: string | null }>;
  slow_movers: Array<{ id: string; name: string; unit: string; stock_qty: string; stock_value: string; last_sold_at: string | null }>;
  debtors: Array<{ id: string; name: string; balance: string; due_date: string | null; aging_days: number | null }>;
  profit: null | {
    revenue_costed: string;
    cogs: string;
    gross: string;
    margin_pct: number | null;
    revenue_uncosted: string;
    coverage_pct: number | null;
    running_expenses: string;
    net: string;
    has_estimated: boolean;
  };
  profit_locked: boolean;
}

type Period = 'today' | 'yesterday' | 'week' | 'month' | 'last_month' | 'custom';

function rangeFor(p: Period, custom: { from: string; to: string }) {
  const now = new Date();
  const d = (y: number, m: number, day: number) => isoDay(new Date(y, m, day));
  const y = now.getFullYear();
  const m = now.getMonth();
  if (p === 'today') return { from: isoDay(now), to: isoDay(now) };
  if (p === 'yesterday') {
    const t = d(y, m, now.getDate() - 1);
    return { from: t, to: t };
  }
  if (p === 'week') {
    const monday = (now.getDay() + 6) % 7; // weeks start on Monday
    return { from: d(y, m, now.getDate() - monday), to: isoDay(now) };
  }
  if (p === 'month') return { from: d(y, m, 1), to: isoDay(now) };
  if (p === 'last_month') return { from: d(y, m - 1, 1), to: d(y, m, 0) };
  return custom;
}

const pct = (part: string, whole: string) => (toMinor(whole) > 0 ? Math.round((toMinor(part) / toMinor(whole)) * 100) : 0);
const CATEGORY: Record<string, string> = { supplier: t('Supplier payments'), rent: t('Rent'), utilities: t('Bills & utilities'), salary: t('Salaries'), transport: t('Transport'), other: t('Other') };

/** Owner reports: sales, how customers paid, profit (PIN), best and slow items, who owes. */
export default function ReportsPage() {
  const { shop, can } = useShop();
  const { withElevation } = useElevation();
  const [period, setPeriod] = useState<Period>('today');
  const today = isoDay(new Date());
  const [custom, setCustom] = useState({ from: today, to: today });
  const range = useMemo(() => rangeFor(period, custom), [period, custom]);
  const validCustom = range.from <= range.to;

  const q = useQuery({
    queryKey: ['report', range.from, range.to],
    enabled: validCustom,
    placeholderData: keepPreviousData,
    queryFn: () => api<Report>(`/reports?from=${range.from}&to=${range.to}`),
  });
  const r = q.data;

  const unlockProfit = () => withElevation('See profit', () => q.refetch());

  const share = () => {
    if (!r) return;
    const lines = [
      `*${shop?.name ?? 'Shop'}* report: ${r.range.from === r.range.to ? r.range.from : `${r.range.from} to ${r.range.to}`}`,
      `Sales: ${formatMoney(r.sales.net)} (${r.sales.bills} bills)`,
      `Cash ${formatMoney(r.sales.cash)} · Bank ${formatMoney(r.sales.bank)} · Khata ${formatMoney(r.sales.credit)}`,
      t('Khata collected: {a}', { a: formatMinor(toMinor(r.collections.cash) + toMinor(r.collections.bank)) }),
      ...(r.profit ? [t('Gross profit: {a}{b}', { a: formatMoney(r.profit.gross), b: r.profit.margin_pct != null ? ` (${r.profit.margin_pct}%)` : '' }), t('Profit after expenses: {a}', { a: formatMoney(r.profit.net) })] : []),
    ];
    void shareText(lines.join('\n'), { prefer: 'native', title: t('Shop report') });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        title={t('Reports')}
        subtitle={r ? (r.range.days === 1 ? new Date(`${r.range.from}T00:00:00`).toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' }) : `${r.range.days} days`) : undefined}
        action={
          r && (
            <Button variant="secondary" icon={<Send className="size-4" />} onClick={share} aria-label={t('Share report')}>
              <span className="hidden sm:inline">{t('Share')}</span>
            </Button>
          )
        }
      />
      <FilterPills
        label={t('Period')}
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'today', label: t('Today') },
          { value: 'yesterday', label: t('Yesterday') },
          { value: 'week', label: t('This week') },
          { value: 'month', label: t('This month') },
          { value: 'last_month', label: t('Last month') },
          { value: 'custom', label: t('Pick dates') },
        ]}
      />
      {period === 'custom' && (
        <div className="grid grid-cols-2 gap-2">
          <Input type="date" aria-label={t('From')} max={today} value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
          <Input type="date" aria-label={t('To')} max={today} value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
          {!validCustom && <p className="col-span-2 text-sm text-rose">{t('The end date is before the start date.')}</p>}
        </div>
      )}

      {q.isLoading || !r ? (
        q.isError ? <Card className="text-sm text-rose">{(q.error as Error).message}</Card> : <SkeletonList rows={5} />
      ) : (
        <div className={`space-y-4 transition-opacity ${q.isFetching ? 'opacity-60' : ''}`}>
          {/* Sales headline */}
          <Card>
            <p className="text-sm font-semibold text-ink-muted">{t('Sales')}</p>
            <p className="num text-[2rem] font-bold leading-tight">{formatMoney(r.sales.net)}</p>
            <p className="text-sm text-ink-muted">
              {r.sales.bills}{' '}{t('bill')}{r.sales.bills === 1 ? '' : ps()}
              {r.sales.bills > 0 && <>{' '}{t('· average')}{' '}{formatMinor(Math.round(toMinor(r.sales.net) / r.sales.bills))}</>}
              {toMinor(r.sales.refunds) > 0 && <>{' '}{t('· refunds')}{' '}{formatMoney(r.sales.refunds)}</>}
              {toMinor(r.sales.discount) > 0 && <>{' '}{t('· discounts')}{' '}{formatMoney(r.sales.discount)}</>}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
              {(
                [
                  [t('Cash'), r.sales.cash],
                  [t('Bank'), r.sales.bank],
                  [t('Khata'), r.sales.credit],
                ] as const
              ).map(([label, v]) => (
                <div key={label} className="rounded-md bg-muted p-3">
                  <p className="text-xs font-semibold text-ink-muted">{label}</p>
                  <p className="num font-semibold">{formatMoney(v)}</p>
                  <p className="num text-xs text-ink-muted">{pct(v, paidTotal(r.sales))}%</p>
                </div>
              ))}
            </div>
          </Card>

          {/* Profit */}
          {can('cost.view') && (
            <Card>
              <div className="mb-2 flex items-center gap-2">
                <TrendingUp className="size-5 text-cash" />
                <p className="font-semibold">{t('Profit')}</p>
              </div>
              {!r.profit ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-ink-muted">{t('Profit uses your cost prices, so it needs your PIN.')}</p>
                  <Button icon={<Eye className="size-4" />} onClick={() => void unlockProfit()}>
                    {t('Show profit')}
                  </Button>
                </div>
              ) : (
                <ProfitBlock p={r.profit} />
              )}
            </Card>
          )}

          {/* Daily chart */}
          {r.daily.length > 1 && (
            <Card>
              <p className="mb-3 font-semibold">{t('Sales per day')}</p>
              <DailySalesChart days={r.daily} />
            </Card>
          )}

          {/* Money in and out */}
          <Card>
            <p className="mb-2 font-semibold">{t('Money in and out')}</p>
            <dl className="space-y-1.5 text-sm">
              <Row label={t('Khata collected (cash)')} value={formatMoney(r.collections.cash)} />
              <Row label={t('Khata collected (bank)')} value={formatMoney(r.collections.bank)} />
              {r.expenses.map((e) => (
                <Row key={e.category} label={`Expense: ${CATEGORY[e.category] ?? e.category}`} value={`−${formatMoney(e.amount)}`} />
              ))}
              {toMinor(r.buying.purchases) > 0 && <Row label={t('Stock bought (purchases)')} value={formatMoney(r.buying.purchases)} />}
              {toMinor(r.buying.supplier_cash) > 0 && <Row label={t('Cash paid to suppliers')} value={`−${formatMoney(r.buying.supplier_cash)}`} />}
              {!r.expenses.length && toMinor(r.collections.cash) + toMinor(r.collections.bank) === 0 && toMinor(r.buying.purchases) === 0 && (
                <p className="text-ink-muted">{t('No collections, expenses or purchases in this period.')}</p>
              )}
            </dl>
          </Card>

          {/* Best sellers */}
          <Card>
            <p className="mb-2 font-semibold">{t('Best sellers')}</p>
            {!r.top_items.length ? (
              <p className="text-sm text-ink-muted">{t('No sales in this period.')}</p>
            ) : (
              <ol className="divide-y divide-line text-sm">
                {r.top_items.map((it, i) => (
                  <li key={it.key} className="flex items-center gap-3 py-2">
                    <span className="num w-5 shrink-0 text-ink-muted">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{it.name}</span>
                      <span className="num text-xs text-ink-muted">
                        {formatQty(it.qty)}{' '}{t('sold')}{it.custom && t(' · custom item')}
                      </span>
                    </span>
                    <span className="shrink-0 text-end">
                      <span className="num block font-semibold">{formatMoney(it.revenue)}</span>
                      {r.profit && <span className="num text-xs text-ink-muted">{it.profit != null ? `profit ${formatMoney(it.profit)}` : t('no cost price')}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          {/* Slow movers */}
          <Card>
            <p className="mb-1 flex items-center gap-2 font-semibold">
              <PackageX className="size-5 text-amber" />{' '}{t('Not selling')}
            </p>
            <p className="mb-2 text-xs text-ink-muted">{t('In stock, but no sales in this period. Most money tied up first.')}</p>
            {!r.slow_movers.length ? (
              <p className="text-sm text-ink-muted">{t('Everything in stock sold at least once. 👍')}</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {r.slow_movers.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{s.name}</span>
                      <span className="text-xs text-ink-muted">
                        {formatQty(s.stock_qty)} {s.unit}{' '}{t('in stock ·')}{' '}{s.last_sold_at ? `last sold ${new Date(s.last_sold_at).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' })}` : t('never sold')}
                      </span>
                    </span>
                    <span className="num shrink-0 text-end font-semibold">{formatMoney(s.stock_value)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Who owes */}
          <Card>
            <p className="mb-2 font-semibold">{t('Who owes the most')}</p>
            {!r.debtors.length ? (
              <EmptyState icon={<CalendarClock className="size-6" />} title={t('Nobody owes you anything')} />
            ) : (
              <ul className="divide-y divide-line text-sm">
                {r.debtors.map((d) => (
                  <li key={d.id}>
                    <Link to={`/khata/${d.id}`} className="pressable flex items-center gap-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{d.name}</span>
                        <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                          {d.aging_days != null && <span>{t('oldest unpaid')}{' '}{d.aging_days}{' '}{t('day')}{d.aging_days === 1 ? '' : ps()}</span>}
                          {d.due_date && <Pill tone={daysLate(d.due_date) > 0 ? 'rose' : 'muted'}>{dueLabel(d.due_date)}</Pill>}
                        </span>
                      </span>
                      <span className="num shrink-0 font-semibold text-rose dark:text-rose-accent">{formatMoney(d.balance)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

/** Sum of how customers paid (before refunds), the base for the cash/bank/khata shares. */
function paidTotal(s: Report['sales']) {
  return ((toMinor(s.cash) + toMinor(s.bank) + toMinor(s.credit)) / 100).toFixed(2);
}

function ProfitBlock({ p }: { p: NonNullable<Report['profit']> }) {
  const net = toMinor(p.net);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-md bg-cash-tint p-3 text-on-cash-tint">
          <p className="text-xs font-semibold">{t('Gross profit')}</p>
          <p className="num text-xl font-bold">{formatMoney(p.gross)}</p>
          {p.margin_pct != null && <p className="num text-xs">{p.margin_pct}{t('% of sales')}</p>}
        </div>
        <div className={`rounded-md p-3 ${net >= 0 ? 'bg-muted' : 'bg-rose-tint text-on-rose-tint'}`}>
          <p className="text-xs font-semibold">{t('After expenses')}</p>
          <p className="num text-xl font-bold">{formatMoney(p.net)}</p>
          <p className="num text-xs opacity-80">{t('expenses')}{' '}{formatMoney(p.running_expenses)}</p>
        </div>
      </div>
      <dl className="space-y-1.5 text-sm">
        <Row label={t('Sales with cost price')} value={formatMoney(p.revenue_costed)} />
        <Row label={t('Cost of those goods')} value={`−${formatMoney(p.cogs)}`} />
      </dl>
      {toMinor(p.revenue_uncosted) > 0 && (
        <p className="rounded bg-amber-tint p-3 text-xs text-on-amber-tint">
          {formatMoney(p.revenue_uncosted)}{' '}{t('of sales (')}{Math.round(100 - (p.coverage_pct ?? 0))}{t('%) had no cost price (custom items or items without a cost), so they’re left out of profit.')}{' '}
          <Link to="/stock" className="font-semibold underline">
            {t('Add cost prices')}
          </Link>
        </p>
      )}
      {p.has_estimated && <p className="text-xs text-ink-muted">{t('Bills from before this update use today’s cost price as an estimate.')}</p>}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="num font-semibold">{value}</dd>
    </div>
  );
}
