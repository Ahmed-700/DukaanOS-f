import { BookOpen, Search, UserPlus } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CustomerFormSheet } from '../components/khata/CustomerFormSheet';
import { CustomerRow } from '../components/khata/CustomerRow';
import { FilterPills } from '../components/ui/FilterPills';
import { Button, Card, EmptyState, Input, PageHeader } from '../components/ui/primitives';
import { SkeletonList } from '../components/ui/SkeletonList';
import { useCustomers, useShop, type CustomerFilter } from '../hooks/useShopData';
import { daysLate } from '../lib/dueDates';
import { formatMinor, toMinor } from '../lib/currency';
import { ps, t } from '../i18n';

const FILTERS: CustomerFilter[] = ['all', 'due', 'past_due', 'overdue', 'advance', 'over_limit'];

export default function KhataListPage() {
  const [params, setParams] = useSearchParams();
  const filter = (FILTERS.includes(params.get('filter') as CustomerFilter) ? params.get('filter') : 'all') as CustomerFilter;
  const { features } = useShop();
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const [adding, setAdding] = useState(false);
  const { data, isLoading, isError, error, isFetching } = useCustomers(filter, dq);
  const all = useCustomers('all', '');

  const counts = useMemo(() => {
    const rows = all.data ?? [];
    return {
      due: rows.filter((c) => toMinor(c.current_balance) > 0).length,
      overdue: rows.filter((c) => toMinor(c.current_balance) > 0 && (c.aging_days ?? 0) >= 7).length,
      over_limit: rows.filter((c) => toMinor(c.credit_limit) > 0 && toMinor(c.current_balance) > toMinor(c.credit_limit)).length,
      past_due: rows.filter((c) => toMinor(c.current_balance) > 0 && !!c.due_date && daysLate(c.due_date) > 0).length,
      receivable: rows.reduce((a, c) => a + Math.max(0, toMinor(c.current_balance)), 0),
    };
  }, [all.data]);

  return (
    <div>
      <PageHeader
        title={t('Khata')}
        subtitle={
          <>
            {t('To collect')}{' '}<span className="num font-semibold text-rose dark:text-rose-accent">{formatMinor(counts.receivable)}</span>{' '}{t('from')}{' '}{counts.due}{' '}{t('customer')}{counts.due === 1 ? '' : ps()}
          </>
        }
        action={
          <Button icon={<UserPlus className="size-5" />} onClick={() => setAdding(true)}>
            <span className="hidden sm:inline">{t('New customer')}</span>
          </Button>
        }
      />
      <div className="mb-3 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
          <Input type="search" placeholder={t('Search name or phone')} className="ps-10" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Search customers')} />
        </div>
        <FilterPills
          label={t('Khata filters')}
          value={filter}
          onChange={(f) => setParams(f === 'all' ? {} : { filter: f }, { replace: true })}
          options={[
            { value: 'all', label: t('All') },
            { value: 'due', label: t('Due'), count: counts.due },
            ...(counts.past_due ? [{ value: 'past_due' as const, label: t('Date passed'), count: counts.past_due }] : []),
            { value: 'overdue', label: t('Overdue'), count: counts.overdue },
            ...(features.creditLimits ? [{ value: 'over_limit' as const, label: t('Over limit'), count: counts.over_limit }] : []),
            { value: 'advance', label: t('Advance') },
          ]}
        />
      </div>

      {isLoading ? (
        <SkeletonList rows={6} />
      ) : isError ? (
        <Card className="text-sm text-rose">{(error as Error).message}</Card>
      ) : !data?.length ? (
        <Card>
          <EmptyState
            icon={<BookOpen className="size-6" />}
            title={q ? t('No matches') : filter === 'all' ? t('No customers yet') : t('Nobody here')}
            body={filter === 'overdue' ? t('Customers whose oldest unpaid credit is 7+ days old show up here.') : t('Add a customer to start their khata.')}
            action={filter === 'all' && !q ? <Button onClick={() => setAdding(true)}>{t('Add customer')}</Button> : undefined}
          />
        </Card>
      ) : (
        <div className={`divide-y divide-line overflow-hidden rounded-md border border-line bg-card transition-opacity duration-150 ${isFetching ? 'opacity-80' : ''}`}>
          {data.map((c) => (
            <CustomerRow key={c.id} c={c} />
          ))}
        </div>
      )}
      <CustomerFormSheet open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}
