import { ArrowDownLeft, ArrowUpRight, BellRing, BookOpen, CalendarClock, CircleCheckBig, CloudOff, KeyRound, Package, ReceiptText, ShoppingCart, TriangleAlert, Truck, Wallet } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ShiftCard, ShiftsTodayCard } from '../components/shift/ShiftCard';
import { Button, Card, Pill } from '../components/ui/primitives';
import { SkeletonBlock, SkeletonList } from '../components/ui/SkeletonList';
import { flush } from '../db/syncEngine';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useDashboard, useShop } from '../hooks/useShopData';
import { useSyncStatus } from '../hooks/useSyncStatus';
import { formatMinor, formatMoney, formatQty, toMinor } from '../lib/currency';
import { relativeDay, timeOf } from '../lib/dates';
import type { DashboardResponse } from '../types/api';
import type { ActivityItem } from '../types/database';
import { ps, t } from '../i18n';

export default function DashboardPage() {
  const { data, isLoading, isError, error } = useDashboard();
  const { pending, conflicts } = useSyncStatus();
  const online = useOnlineStatus();
  const { shop, features } = useShop();
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-40 rounded-md" />
        <div className="grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonBlock key={i} className="h-24 rounded-md" />
          ))}
        </div>
        <SkeletonList rows={3} />
      </div>
    );
  }
  if (isError || !data) {
    return <Card className="text-sm text-rose">{(error as Error)?.message ?? t('Could not load dashboard')}</Card>;
  }

  if (!data.today || !data.khata) return <CashierDashboard data={data} />;

  const fig = data.today;
  const khata = data.khata;
  const cashIn = toMinor(fig.cash_sales) + toMinor(fig.cash_payments_in);
  const cashOut = toMinor(fig.cash_expenses) + toMinor(fig.cash_refunds) + toMinor(fig.cash_supplier_payments ?? '0');

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_360px] md:gap-6">
      <div className="space-y-4">
        {/* Expected cash hero */}
        <Card className="animate-rise-in md:p-6">
          <div className="flex items-start justify-between">
            <p className="text-sm font-semibold text-ink-muted">{t('Expected cash in drawer')}</p>
            {fig.closing ? <Pill tone="cash">{t('Day closed')}</Pill> : <Pill tone="primary">{fig.invoice_count}{' '}{t('bills today')}</Pill>}
          </div>
          <p className="num mt-1 text-4xl font-bold tracking-[-0.5px] md:text-5xl">{formatMoney(fig.expected_cash)}</p>
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3">
            <div>
              <p className="text-xs font-semibold text-ink-muted">{t('Float')}</p>
              <p className="num text-sm">{formatMoney(fig.opening_float)}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-cash dark:text-cash-accent">{t('Cash in')}</p>
              <p className="num text-sm text-cash dark:text-cash-accent">+{formatMinor(cashIn)}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-rose dark:text-rose-accent">{t('Out')}</p>
              <p className="num text-sm text-rose dark:text-rose-accent">−{formatMinor(cashOut)}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
            <span className="num">{t('Bank in')}{' '}{formatMinor(toMinor(fig.bank_sales) + toMinor(fig.bank_payments_in))}</span>
            <span className="num">{t('Khata given')}{' '}{formatMoney(fig.credit_sales)}</span>
          </div>
        </Card>

        {/* Quick actions */}
        <div className="grid grid-cols-2 gap-3">
          <Link to="/sale" className="pressable flex h-24 flex-col justify-between rounded-md bg-primary p-4 text-white">
            <ShoppingCart className="size-6" />
            <span className="text-lg font-semibold">{t('New Sale')}</span>
          </Link>
          <Link to="/khata" className="pressable flex h-24 flex-col justify-between rounded-md border border-line bg-card p-4">
            <BookOpen className="size-6 text-cash dark:text-cash-accent" />
            <span className="text-lg font-semibold">{t('Khata Entry')}</span>
          </Link>
          <Link to="/more/expenses?new=1" className="pressable flex h-24 flex-col justify-between rounded-md border border-line bg-card p-4">
            <Wallet className="size-6 text-rose dark:text-rose-accent" />
            <span className="text-lg font-semibold">{t('Add Expense')}</span>
          </Link>
          <Link to="/more/close-day" className="pressable flex h-24 flex-col justify-between rounded-md border border-line bg-card p-4">
            <CircleCheckBig className="size-6 text-primary" />
            <span className="text-lg font-semibold">{t('Day Close')}</span>
          </Link>
        </div>

        {/* Alerts */}
        <section aria-labelledby="alerts-h" className="space-y-2">
          <h2 id="alerts-h" className="text-lg font-semibold">
            {t('Alerts')}
          </h2>
          {!shop?.bank_name && (
            <AlertRow tone="amber" icon={<TriangleAlert className="size-5" />} text={t('Add bank details so reminders include them')} action={t('Settings')} onAction={() => navigate('/more/settings')} />
          )}
          {data.pending_proofs > 0 && (
            <AlertRow
              tone="primary"
              icon={<BellRing className="size-5" />}
              text={data.pending_proofs === 1 ? t('1 payment screenshot to review') : t('{n} payment screenshots to review', { n: data.pending_proofs })}
              action={t('Review')}
              onAction={() => setParams({ review: 'proofs' })}
            />
          )}
          {conflicts.length > 0 && (
            <AlertRow tone="rose" icon={<TriangleAlert className="size-5" />} text={(conflicts.length === 1 ? t('1 queued entry needs a decision') : t('{n} queued entries need a decision', { n: conflicts.length }))} action={t('Review')} onAction={() => setParams({ review: 'sync' })} />
          )}
          {pending > 0 && (
            <AlertRow
              tone="amber"
              icon={<CloudOff className="size-5" />}
              text={pending === 1 ? t('1 entry queued offline') : t('{n} entries queued offline', { n: pending })}
              action={online ? t('Sync') : undefined}
              onAction={() => void flush()}
            />
          )}
          {data.low_stock.map((p) => (
            <AlertRow
              key={p.id}
              tone="rose"
              icon={<TriangleAlert className="size-5" />}
              text={t('{name}: {qty} {unit} left', { name: p.name, qty: formatQty(p.stock_qty), unit: p.unit })}
              note={p.ordered_at ? t('Ordered: {when}', { when: relativeDay(p.ordered_at) }) : undefined}
              action={t('Order')}
              onAction={() => navigate(`/more/reorder?item=${p.id}`)}
              secondAction={t('Restock')}
              onSecondAction={() => navigate(`/stock?restock=${p.id}`)}
            />
          ))}
          {data.late_orders?.map((o) => (
            <AlertRow
              key={o.id}
              tone="amber"
              icon={<Truck className="size-5" />}
              text={t('Order from {name} not received yet', { name: o.supplier_name })}
              note={t('Ordered: {when}', { when: relativeDay(o.sent_at) })}
              action={t('View')}
              onAction={() => navigate(`/more/reorder?supplier=${o.supplier_id}`)}
            />
          ))}
          {(khata.past_due ?? 0) > 0 && (
            <AlertRow
              tone="amber"
              icon={<CalendarClock className="size-5" />}
              text={khata.past_due === 1 ? t('1 customer missed their pay-by date') : t('{n} customers missed their pay-by date', { n: khata.past_due })}
              action={t('Remind')}
              onAction={() => navigate('/khata?filter=past_due')}
            />
          )}
          {features.creditLimits && khata.over_limit > 0 && (
            <AlertRow tone="rose" icon={<TriangleAlert className="size-5" />} text={t('{a} customer(s) over credit limit', { a: khata.over_limit })} action={t('View')} onAction={() => navigate('/khata?filter=over_limit')} />
          )}
          {!data.low_stock.length && !pending && !conflicts.length && !data.pending_proofs && shop?.bank_name && (!features.creditLimits || khata.over_limit === 0) && !khata.past_due && !data.late_orders?.length && (
            <p className="rounded-md border border-dashed border-line p-4 text-center text-sm text-ink-muted">{t('All good. Nothing needs attention')}</p>
          )}
        </section>
      </div>

      <div className="space-y-4">
        <Card>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-ink-muted">{t('To collect (khata)')}</p>
            <Link to="/khata?filter=overdue" className="text-xs font-semibold text-primary">
              {t('Overdue →')}
            </Link>
          </div>
          <p className="num mt-1 text-2xl font-bold text-rose dark:text-rose-accent">{formatMoney(khata.receivables)}</p>
          <p className="text-xs text-ink-muted">{khata.due_customers}{' '}{t('customer')}{khata.due_customers === 1 ? '' : ps()}{' '}{t('with a balance')}</p>
        </Card>

        {data.shifts_today.length > 0 && <ShiftsTodayCard shifts={data.shifts_today} />}

        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-semibold">{t('Recent activity')}</h2>
            <Link to="/more/activity" className="text-xs font-semibold text-primary">
              {t('All →')}
            </Link>
          </div>
          {data.recent_activity.length ? (
            <ul className="divide-y divide-line">
              {data.recent_activity.map((a) => (
                <ActivityRow key={`${a.kind}-${a.id}`} a={a} />
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-ink-muted">{t('No activity yet today')}</p>
          )}
        </Card>
      </div>
    </div>
  );
}

function AlertRow({
  tone,
  icon,
  text,
  note,
  action,
  onAction,
  secondAction,
  onSecondAction,
}: {
  tone: 'rose' | 'amber' | 'primary';
  icon: React.ReactNode;
  text: string;
  note?: string;
  action?: string;
  onAction?: () => void;
  secondAction?: string;
  onSecondAction?: () => void;
}) {
  const bg = tone === 'rose' ? 'bg-rose-tint text-on-rose-tint' : tone === 'amber' ? 'bg-amber-tint text-on-amber-tint' : 'bg-primary-tint text-on-primary-tint';
  const btn = tone === 'rose' ? 'rose' : tone === 'amber' ? 'amber' : 'primary';
  return (
    <div className={`animate-rise-in flex min-h-16 items-center gap-3 rounded-md px-4 py-2 ${bg}`}>
      {icon}
      <div className="min-w-0 flex-1 text-sm font-semibold">
        <p>{text}</p>
        {note && <p className="text-xs font-normal opacity-80">{note}</p>}
        {secondAction && (
          <button type="button" onClick={onSecondAction} className="mt-0.5 py-1 text-xs underline">
            {secondAction}
          </button>
        )}
      </div>
      {action && (
        <Button variant={btn} onClick={onAction} className="shrink-0">
          {action}
        </Button>
      )}
    </div>
  );
}

export function ActivityRow({ a, trailing, onOpen }: { a: ActivityItem; trailing?: React.ReactNode; onOpen?: () => void }) {
  const isIn = a.kind === 'sale' || a.kind === 'payment';
  const isCredit = a.kind === 'credit' || (a.kind === 'sale' && a.method === 'credit');
  const isOut = a.kind === 'expense' || a.kind === 'refund' || a.kind === 'purchase' || a.kind === 'supplier_payment';
  const color = isOut || isCredit ? 'text-rose dark:text-rose-accent' : 'text-cash dark:text-cash-accent';
  const Icon = a.kind === 'expense' || a.kind === 'supplier_payment' || a.kind === 'purchase' ? ArrowUpRight : a.kind === 'refund' ? ReceiptText : ArrowDownLeft;
  const method = a.method === 'credit' ? t('Khata') : a.method === 'bank' ? t('Bank') : a.method === 'split' ? t('Split') : t('Cash');
  const body = (
    <>
      <Icon className={`size-4 shrink-0 ${color}`} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {a.customer_name ? `${a.customer_name} · ` : ''}
          {a.title}
        </p>
        <p className="text-xs text-ink-muted">
          {timeOf(a.created_at)} · {method}
          {a.status && a.status !== 'completed' ? ` · ${a.status.replace('_', ' ')}` : ''}
          {a.actor_name && a.actor_role === 'cashier' ? ` · by ${a.actor_name}` : ''}
        </p>
        {a.kind === 'refund' && a.reason && <p className="truncate text-xs italic text-ink-muted">{t('Reason: “')}{a.reason}”</p>}
      </div>
      <p className={`num font-semibold ${color}`}>
        {isIn && !isCredit ? '+' : ''}
        {formatMoney(a.amount)}
      </p>
    </>
  );
  return (
    <li className="flex items-center gap-2">
      {onOpen ? (
        <button type="button" onClick={onOpen} className="pressable flex min-w-0 flex-1 items-center gap-3 py-2.5 text-start">
          {body}
        </button>
      ) : a.customer_id ? (
        <Link to={`/khata/${a.customer_id}`} className="pressable flex min-w-0 flex-1 items-center gap-3 py-2.5">
          {body}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3 py-2.5">{body}</div>
      )}
      {trailing}
    </li>
  );
}

/** Cashier home: their shift handover, counter shortcuts, their own recent activity. */
function CashierDashboard({ data }: { data: DashboardResponse }) {
  const { pending, conflicts } = useSyncStatus();
  const online = useOnlineStatus();
  const { member, features } = useShop();
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  const shiftLabel = member?.shift_start && member.shift_end ? `${member.shift_start}–${member.shift_end}` : null;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_360px] md:gap-6">
      <div className="space-y-4">
        <p className="text-sm text-ink-muted">
          {t('Assalam o Alaikum')}{member?.display_name ? `, ${member.display_name}` : ''}
        </p>
        {features.shifts && data.shift && <ShiftCard status={data.shift} shiftLabel={shiftLabel} />}

        {features.pin && !member?.has_pin && (
          <AlertRow tone="amber" icon={<KeyRound className="size-5" />} text={t('Set your counter PIN. It’s needed for refunds and locking the counter')} action={t('Set PIN')} onAction={() => navigate('/more/settings')} />
        )}

        <div className="grid grid-cols-2 gap-3">
          <Link to="/sale" className="pressable flex h-24 flex-col justify-between rounded-md bg-primary p-4 text-white">
            <ShoppingCart className="size-6" />
            <span className="text-lg font-semibold">{t('New Sale')}</span>
          </Link>
          <Link to="/khata" className="pressable flex h-24 flex-col justify-between rounded-md border border-line bg-card p-4">
            <BookOpen className="size-6 text-cash dark:text-cash-accent" />
            <span className="text-lg font-semibold">{t('Khata Entry')}</span>
          </Link>
          <Link to="/more/expenses?new=1" className="pressable flex h-24 flex-col justify-between rounded-md border border-line bg-card p-4">
            <Wallet className="size-6 text-rose dark:text-rose-accent" />
            <span className="text-lg font-semibold">{t('Add Expense')}</span>
          </Link>
          <Link to="/stock" className="pressable flex h-24 flex-col justify-between rounded-md border border-line bg-card p-4">
            <Package className="size-6 text-primary" />
            <span className="text-lg font-semibold">{t('Check Stock')}</span>
          </Link>
        </div>

        <section aria-labelledby="c-alerts-h" className="space-y-2">
          <h2 id="c-alerts-h" className="text-lg font-semibold">
            {t('Alerts')}
          </h2>
          {conflicts.length > 0 && (
            <AlertRow tone="rose" icon={<TriangleAlert className="size-5" />} text={(conflicts.length === 1 ? t('1 queued entry needs a decision') : t('{n} queued entries need a decision', { n: conflicts.length }))} action={t('Review')} onAction={() => setParams({ review: 'sync' })} />
          )}
          {pending > 0 && (
            <AlertRow tone="amber" icon={<CloudOff className="size-5" />} text={pending === 1 ? t('1 entry queued offline') : t('{n} entries queued offline', { n: pending })} action={online ? t('Sync') : undefined} onAction={() => void flush()} />
          )}
          {data.pending_proofs > 0 && (
            <AlertRow tone="primary" icon={<BellRing className="size-5" />} text={(data.pending_proofs === 1 ? t('1 payment screenshot is waiting for the owner') : t('{n} payment screenshots are waiting for the owner', { n: data.pending_proofs }))} />
          )}
          {data.low_stock.map((p) => (
            <AlertRow key={p.id} tone="rose" icon={<TriangleAlert className="size-5" />} text={t('{a}: {b} {c} left. Tell the owner', { a: p.name, b: formatQty(p.stock_qty), c: p.unit })} />
          ))}
          {!conflicts.length && !pending && !data.pending_proofs && !data.low_stock.length && (
            <p className="rounded-md border border-dashed border-line p-4 text-center text-sm text-ink-muted">{t('All good. Nothing needs attention')}</p>
          )}
        </section>
      </div>

      <div className="space-y-4">
        <ShiftsTodayCard shifts={data.shifts_today} />
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-semibold">{t('Your recent activity')}</h2>
            <Link to="/more/activity" className="text-xs font-semibold text-primary">
              {t('All →')}
            </Link>
          </div>
          {data.recent_activity.length ? (
            <ul className="divide-y divide-line">
              {data.recent_activity.map((a) => (
                <ActivityRow key={`${a.kind}-${a.id}`} a={a} />
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-ink-muted">{t('Nothing yet. Your sales will show here')}</p>
          )}
        </Card>
      </div>
    </div>
  );
}
