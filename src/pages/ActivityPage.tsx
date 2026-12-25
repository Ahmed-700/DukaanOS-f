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
      <PageHeader title={seeAll ? 'Activity' : 'My activity'} subtitle={seeAll ? 'Bills, payments, credit notes and expenses: who did what' : 'Your bills, payments, refunds and expenses'} />
      <div className="mb-3 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
          <Input type="search" placeholder="Search bill # or customer" className="pl-10" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search activity" />
        </div>
        <FilterPills
          label="Activity type"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: 'All' },
            { value: 'sale', label: 'Sales' },
            { value: 'payment', label: 'Payments' },
            { value: 'credit', label: 'Khata' },
            { value: 'refund', label: 'Refunds' },
            { value: 'expense', label: 'Expenses' },
            ...(seeAll
              ? [
                  { value: 'purchase' as const, label: 'Purchases' },
                  { value: 'supplier_payment' as const, label: 'Supplier payments' },
                ]
              : []),
          ]}
        />
        {seeAll && people.length > 1 && (
          <FilterPills
            label="Team member"
            value={member}
            onChange={setMember}
            options={[{ value: 'all', label: 'Everyone' }, ...people.map((m) => ({ value: m.user_id, label: m.display_name ?? (m.role === 'owner' ? 'Owner' : 'Cashier') }))]}
          />
        )}
      </div>
      {query.isLoading ? (
        <SkeletonList rows={8} />
      ) : !rows.length ? (
        <Card>
          <EmptyState icon={<ReceiptText className="size-6" />} title="Nothing here yet" />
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
              Load more
            </Button>
          )}
        </Card>
      )}
      <RefundModal invoiceId={refundId} onClose={() => setRefundId(null)} />
      <BillSheet invoiceId={billId} onClose={() => setBillId(null)} />
    </div>
  );
}
