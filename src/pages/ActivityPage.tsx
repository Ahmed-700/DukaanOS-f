import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ReceiptText, RotateCcw, Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { RefundModal } from '../components/pos/RefundModal';
import { BillSheet } from '../components/pos/BillSheet';
import { FilterPills } from '../components/ui/FilterPills';
import { Button, Card, EmptyState, Input, PageHeader } from '../components/ui/primitives';
import { SkeletonList } from '../components/ui/SkeletonList';
import { useShop } from '../hooks/useShopData';
import { api } from '../lib/apiClient';
import type { TeamMember } from '../types/api';
import type { ActivityItem } from '../types/database';
import { ActivityRow } from './DashboardPage';
import { t } from '../i18n';

type Kind = 'all' | 'sale' | 'payment' | 'credit' | 'refund' | 'expense' | 'purchase' | 'supplier_payment';

export default function ActivityPage() {
  const [kind, setKind] = useState<Kind>('all');
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q.trim());
  const [refundId, setRefundId] = useState<string | null>(null);
  const [billId, setBillId] = useState<string | null>(null);
  const { can } = useShop();
  const seeAll = can('activity.all');
  const [member, setMember] = useState('all');
  const team = useQuery({
    queryKey: ['team'],
    enabled: can('team.manage'),
    queryFn: () => api<{ members: TeamMember[] }>('/team'),
  });
  const people = team.data?.members ?? [];

  const query = useInfiniteQuery({
    queryKey: ['activity', kind, dq, member],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const p = new URLSearchParams({ kind });
      if (dq) p.set('q', dq);
      if (pageParam) p.set('before', pageParam);
      if (member !== 'all') p.set('member', member);
      return (await api<{ activity: ActivityItem[] }>(`/activity?${p}`)).activity;
    },
    getNextPageParam: (last) => (last.length === 50 ? last[last.length - 1]!.created_at : null),
  });
  const rows = query.data?.pages.flat() ?? [];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={seeAll ? t('Activity') : t('My activity')} subtitle={seeAll ? t('Bills, payments, credit notes and expenses: who did what') : t('Your bills, payments, refunds and expenses')} />
      <div className="mb-3 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
          <Input type="search" placeholder={t('Search bill # or customer')} className="ps-10" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Search activity')} />
        </div>
        <FilterPills
          label={t('Activity type')}
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: t('All') },
            { value: 'sale', label: t('Sales') },
            { value: 'payment', label: t('Payments') },
            { value: 'credit', label: t('Khata') },
            { value: 'refund', label: t('Refunds') },
            { value: 'expense', label: t('Expenses') },
            ...(seeAll
              ? [
                  { value: 'purchase' as const, label: t('Purchases') },
                  { value: 'supplier_payment' as const, label: t('Supplier payments') },
                ]
              : []),
          ]}
        />
        {seeAll && people.length > 1 && (
          <FilterPills
            label={t('Team member')}
            value={member}
            onChange={setMember}
            options={[{ value: 'all', label: t('Everyone') }, ...people.map((m) => ({ value: m.user_id, label: m.display_name ?? (m.role === 'owner' ? t('Owner') : t('Cashier')) }))]}
          />
        )}
      </div>
      {query.isLoading ? (
        <SkeletonList rows={8} />
      ) : !rows.length ? (
        <Card>
          <EmptyState icon={<ReceiptText className="size-6" />} title={t('Nothing here yet')} />
        </Card>
      ) : (
        <Card className="py-1">
          <ul className="divide-y divide-line">
            {rows.map((a) => (
              <ActivityRow
                key={`${a.kind}-${a.id}`}
                a={a}
                onOpen={a.kind === 'sale' ? () => setBillId(a.id) : undefined}
                trailing={
                  a.kind === 'sale' && a.status !== 'refunded' ? (
                    <Button size="sm" variant="ghost" aria-label={`Refund ${a.title}`} onClick={() => setRefundId(a.id)}>
                      <RotateCcw className="size-4" />
                    </Button>
                  ) : undefined
                }
              />
            ))}
          </ul>
          {query.hasNextPage && (
            <Button block variant="ghost" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
              {t('Load more')}
            </Button>
          )}
        </Card>
      )}
      <RefundModal invoiceId={refundId} onClose={() => setRefundId(null)} />
      <BillSheet invoiceId={billId} onClose={() => setBillId(null)} />
    </div>
  );
}
