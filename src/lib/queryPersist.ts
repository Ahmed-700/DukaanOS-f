import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Query } from '@tanstack/react-query';
import { db } from '../db/indexedDb';

/**
 * Keeps the last good copy of everyday screens (dashboard, khata, stock ...) in IndexedDB so
 * a cold start paints real numbers at once while fresh data loads in the background.
 *
 * - Stored in the same `dukaanos` database that sign-out deletes, so it never outlives a session.
 * - Busted per user: someone else signing in on this phone never sees the previous user's copy.
 * - Allowlist only: no images, setup links, public pages, or PIN-gated cost prices.
 */
const KEY = 'rq-cache';
const PERSISTED = new Set(['me', 'dashboard', 'products', 'customers', 'customer', 'activity', 'expenses', 'team', 'proofs', 'closing', 'shifts', 'suppliers', 'supplier', 'purchases']);

export const queryPersister = createAsyncStoragePersister({
  key: KEY,
  throttleTime: 2000,
  storage: {
    getItem: async (k) => ((await (await db()).get('kv', k)) as string | undefined) ?? null,
    setItem: async (k, v) => void (await (await db()).put('kv', v, k)),
    removeItem: async (k) => void (await (await db()).delete('kv', k)),
  },
});

export function shouldPersistQuery(q: Query) {
  if (q.state.status !== 'success') return false;
  const [root, opts] = q.queryKey as [string, { includeCost?: boolean } | undefined];
  if (!PERSISTED.has(root)) return false;
  if (root === 'products' && opts?.includeCost) return false;
  return true;
}

/** The signed-in user's id, read synchronously from the stored auth session (empty if none). */
export function cacheBuster(): string {
  try {
    const raw = localStorage.getItem('dukaanos-auth');
    const id = raw ? (JSON.parse(raw) as { user?: { id?: string } }).user?.id : undefined;
    return id ? `u:${id}` : 'anon';
  } catch {
    return 'anon';
  }
}

export const PERSIST_MAX_AGE = 3 * 24 * 3600_000;
