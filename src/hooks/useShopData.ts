import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getAll, kvGet, kvSet, putOne, replaceAll } from '../db/indexedDb';
import { api, ApiError } from '../lib/apiClient';
import { fromMinor, setCurrency, toMinor } from '../lib/currency';
import { daysLate } from '../lib/dueDates';
import type { CustomerDetailResponse, DashboardResponse, MeResponse } from '../types/api';
import type { Permission } from '../lib/permissions';
import type { Customer, Product } from '../types/database';

const isOffline = (e: unknown) => e instanceof ApiError && e.isNetwork;

/** Network first; on a network failure serve the last good copy from IndexedDB. */
async function withOfflineFallback<T>(fetcher: () => Promise<T>, save: (v: T) => Promise<void>, load: () => Promise<T | undefined>) {
  try {
    const v = await fetcher();
    void save(v);
    return v;
  } catch (e) {
    if (isOffline(e)) {
      const cached = await load();
      if (cached !== undefined) return cached;
    }
    throw e;
  }
}

export function useMe(enabled = true) {
  return useQuery({
    queryKey: ['me'],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const me = await withOfflineFallback(
        () => api<MeResponse>('/me'),
        (v) => kvSet('me', v),
        () => kvGet<MeResponse>('me'),
      );
      if (me.shop) setCurrency(me.shop.currency_code);
      return me;
    },
  });
}

export function useShop() {
  const { data } = useMe();
  const m = data?.membership ?? null;
  return {
    shop: data?.shop ?? null,
    role: m?.role ?? null,
    hasPin: !!m?.has_pin,
    member: m,
    /** Older cached /me copies have no features: treat as all-on (the old behaviour). */
    features: {
      pin: data?.shop?.features?.pin ?? true,
      shifts: data?.shop?.features?.shifts ?? true,
      creditLimits: data?.shop?.features?.credit_limits ?? true,
    },
    /** UX only: the server enforces every permission itself. */
    can: (perm: Permission) => !!m?.permissions?.includes(perm),
  };
}

export function useProducts(includeCost = false) {
  return useQuery({
    queryKey: ['products', { includeCost }],
    staleTime: 60_000,
    // Cost view is fetched only on demand, right after a PIN elevation (refetch()).
    enabled: !includeCost,
    queryFn: async () => {
      if (includeCost) return (await api<{ products: Product[] }>('/products?include_cost=1')).products;
      return withOfflineFallback(
        async () => (await api<{ products: Product[] }>('/products')).products,
        (rows) => replaceAll('products', rows),
        async () => {
          const rows = await getAll('products');
          return rows.length ? rows.sort((a, b) => a.name.localeCompare(b.name)) : undefined;
        },
      );
    },
  });
}

export type CustomerFilter = 'all' | 'due' | 'overdue' | 'advance' | 'over_limit' | 'past_due';

function filterLocal(rows: Customer[], filter: CustomerFilter, q: string) {
  const needle = q.trim().toLowerCase();
  return rows
    .filter((c) => !needle || c.name.toLowerCase().includes(needle) || (c.phone ?? '').includes(needle))
    .filter((c) => {
      const bal = toMinor(c.current_balance);
      if (filter === 'due') return bal > 0;
      if (filter === 'advance') return bal < 0;
      if (filter === 'overdue') return bal > 0 && (c.aging_days ?? 0) >= 7;
      if (filter === 'over_limit') return toMinor(c.credit_limit) > 0 && bal > toMinor(c.credit_limit);
      if (filter === 'past_due') return bal > 0 && !!c.due_date && daysLate(c.due_date) > 0;
      return true;
    })
    .sort((a, b) => toMinor(b.current_balance) - toMinor(a.current_balance) || a.name.localeCompare(b.name));
}

export function useCustomers(filter: CustomerFilter = 'all', q = '') {
  return useQuery({
    queryKey: ['customers', filter, q],
    staleTime: 30_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      try {
        const params = new URLSearchParams({ filter });
        if (q.trim()) params.set('q', q.trim());
        const { customers } = await api<{ customers: Customer[] }>(`/customers?${params}`);
        if (filter === 'all' && !q.trim()) {
          // keep offline-created customers that haven't synced yet
          const pending = (await getAll('customers')).filter((c) => c.pending);
          await replaceAll('customers', [...customers, ...pending.filter((p) => !customers.some((c) => c.id === p.id))]);
          return [...pending.filter((p) => !customers.some((c) => c.id === p.id)), ...customers];
        }
        return customers;
      } catch (e) {
        if (isOffline(e)) return filterLocal(await getAll('customers'), filter, q);
        throw e;
      }
    },
  });
}

export function useCustomerDetail(id: string | undefined) {
  return useQuery({
    queryKey: ['customer', id],
    enabled: !!id,
    queryFn: () => api<CustomerDetailResponse>(`/customers/${id}`),
  });
}

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    staleTime: 15_000,
    refetchInterval: 60_000,
    queryFn: () =>
      withOfflineFallback(
        () => api<DashboardResponse>('/dashboard'),
        (v) => kvSet('dashboard', v),
        () => kvGet<DashboardResponse>('dashboard'),
      ),
  });
}

// ------------------------------------------------------------------ optimistic helpers
/** Reflect a queued sale immediately: stock down, customer balance up by the credit part. */
export async function applyOptimisticSale(
  qc: QueryClient,
  lines: Array<{ product_id: string | null; qtyMinor: number }>,
  customerId: string | null,
  creditMinor: number,
) {
  qc.setQueriesData<Product[]>({ queryKey: ['products'] }, (rows) =>
    rows?.map((p) => {
      const sold = lines.filter((l) => l.product_id === p.id).reduce((a, l) => a + l.qtyMinor, 0);
      return sold ? { ...p, stock_qty: fromMinor(toMinor(p.stock_qty) - sold) } : p;
    }),
  );
  const products = await getAll('products');
  for (const p of products) {
    const sold = lines.filter((l) => l.product_id === p.id).reduce((a, l) => a + l.qtyMinor, 0);
    if (sold) await putOne('products', { ...p, stock_qty: fromMinor(toMinor(p.stock_qty) - sold) });
  }
  if (customerId && creditMinor) await adjustCustomerBalance(qc, customerId, creditMinor);
}

export async function adjustCustomerBalance(qc: QueryClient, customerId: string, deltaMinor: number) {
  const bump = (c: Customer) =>
    c.id === customerId ? { ...c, current_balance: fromMinor(toMinor(c.current_balance) + deltaMinor) } : c;
  qc.setQueriesData<Customer[]>({ queryKey: ['customers'] }, (rows) => rows?.map(bump));
  const local = (await getAll('customers')).find((c) => c.id === customerId);
  if (local) await putOne('customers', bump(local));
}

/** Optimistic "pay by" change in every cached copy of this customer. */
export async function setCustomerDueLocal(qc: QueryClient, customerId: string, due: string | null) {
  const set = (c: Customer) => (c.id === customerId ? { ...c, due_date: due } : c);
  qc.setQueriesData<Customer[]>({ queryKey: ['customers'] }, (rows) => rows?.map(set));
  qc.setQueryData<CustomerDetailResponse>(['customer', customerId], (d) => (d ? { ...d, customer: { ...d.customer, due_date: due } } : d));
  const local = (await getAll('customers')).find((c) => c.id === customerId);
  if (local) await putOne('customers', set(local));
}

export function useInvalidateShopData() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
    void qc.invalidateQueries({ queryKey: ['products'] });
    void qc.invalidateQueries({ queryKey: ['customers'] });
    void qc.invalidateQueries({ queryKey: ['customer'] });
    void qc.invalidateQueries({ queryKey: ['activity'] });
    void qc.invalidateQueries({ queryKey: ['closing'] });
    void qc.invalidateQueries({ queryKey: ['expenses'] });
  };
}
