import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Customer, Product } from '../types/database';
import type { OutboxRecord } from '../types/ledger';

export interface RecentSale {
  client_tx_id: string;
  customer_id: string | null;
  total: string;
  signature: string;
  at: number;
}

export interface PendingUpload {
  client_tx_id: string; // the expense op this bill belongs to
  blob: Blob;
  vendor_name: string | null;
  bill_number: string | null;
  /** set once the expense has synced but the photo upload still failed */
  expense_id?: string;
}

interface DukaanDB extends DBSchema {
  kv: { key: string; value: unknown };
  products: { key: string; value: Product };
  customers: { key: string; value: Customer };
  outbox: { key: string; value: OutboxRecord; indexes: { by_created: number } };
  recentSales: { key: string; value: RecentSale; indexes: { by_at: number } };
  pendingUploads: { key: string; value: PendingUpload };
}

const DB_NAME = 'dukaanos';
let dbPromise: Promise<IDBPDatabase<DukaanDB>> | null = null;

export function db() {
  dbPromise ??= openDB<DukaanDB>(DB_NAME, 1, {
    upgrade(d) {
      d.createObjectStore('kv');
      d.createObjectStore('products', { keyPath: 'id' });
      d.createObjectStore('customers', { keyPath: 'id' });
      d.createObjectStore('outbox', { keyPath: 'client_tx_id' }).createIndex('by_created', 'created_at');
      d.createObjectStore('recentSales', { keyPath: 'client_tx_id' }).createIndex('by_at', 'at');
      d.createObjectStore('pendingUploads', { keyPath: 'client_tx_id' });
    },
    blocking() {
      // Another tab upgraded the schema; release our handle.
      void dbPromise?.then((x) => x.close());
      dbPromise = null;
    },
  });
  return dbPromise;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get('kv', key)) as T | undefined;
}
export async function kvSet(key: string, value: unknown) {
  await (await db()).put('kv', value, key);
}

/** Replace a cached collection atomically (server snapshot wins). */
export async function replaceAll<S extends 'products' | 'customers'>(store: S, rows: DukaanDB[S]['value'][]) {
  const tx = (await db()).transaction(store, 'readwrite');
  await tx.store.clear();
  await Promise.all(rows.map((r) => tx.store.put(r as never)));
  await tx.done;
}

export async function getAll<S extends 'products' | 'customers'>(store: S): Promise<DukaanDB[S]['value'][]> {
  return (await db()).getAll(store) as Promise<DukaanDB[S]['value'][]>;
}

export async function putOne<S extends 'products' | 'customers'>(store: S, row: DukaanDB[S]['value']) {
  await (await db()).put(store, row as never);
}

// ------------------------------------------------------------------ recent sales (dup check)
export async function rememberSale(s: RecentSale) {
  const d = await db();
  await d.put('recentSales', s);
  // prune > 24h
  const cutoff = Date.now() - 24 * 3600_000;
  const tx = d.transaction('recentSales', 'readwrite');
  let cursor = await tx.store.index('by_at').openCursor(IDBKeyRange.upperBound(cutoff));
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  await tx.done;
}

export async function recentSalesFor(customerId: string, sinceMs: number) {
  const all = await (await db()).getAllFromIndex('recentSales', 'by_at', IDBKeyRange.lowerBound(sinceMs));
  return all.filter((s) => s.customer_id === customerId);
}

// ------------------------------------------------------------------ share-target inbox
// Separate DB: the service worker writes here, so it must not depend on the app schema.
export const SHARE_DB = 'dukaanos-share';
export interface SharedFile {
  id: string;
  blob: Blob;
  name: string;
  type: string;
  text: string | null;
  at: number;
}
export function shareDb() {
  return openDB(SHARE_DB, 1, {
    upgrade(d) {
      d.createObjectStore('inbox', { keyPath: 'id' });
    },
  });
}
export async function takeSharedFiles(): Promise<SharedFile[]> {
  const d = await shareDb();
  const files = (await d.getAll('inbox')) as SharedFile[];
  return files.sort((a, b) => b.at - a.at);
}
export async function clearSharedFile(id: string) {
  await (await shareDb()).delete('inbox', id);
}

/** Sign-out hygiene: wipe every local copy of shop data, queued ops and caches. */
export async function wipeLocalData() {
  try {
    (await dbPromise)?.close();
  } catch {
    /* ignore */
  }
  dbPromise = null;
  await Promise.allSettled([deleteDB(DB_NAME), deleteDB(SHARE_DB)]);
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith('workbox-precache') && k !== 'urdu-font').map((k) => caches.delete(k)));
  }
}
