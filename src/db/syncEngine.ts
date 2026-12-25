import { api, ApiError } from '../lib/apiClient';
import type { OutboxRecord, SyncOp, SyncResult } from '../types/ledger';
import { db, type PendingUpload } from './indexedDb';

/**
 * Offline-first outbox. Every money-moving write is queued here with a client_tx_id, then
 * flushed to POST /api/sync. The server is idempotent on client_tx_id, so a flush that
 * dies half-way is simply retried. Conflicts (credit limit, suspected duplicate) are parked
 * with status 'conflict' until a person decides (see SyncReviewSheet).
 */

type Listener = () => void;
type AppliedListener = (op: SyncOp, result: any) => void;

const listeners = new Set<Listener>();
/** Last results by client_tx_id, so late subscribers (e.g. a receipt sheet) can catch up. */
const recentResults = new Map<string, any>();
const appliedListeners = new Set<AppliedListener>();
let snapshot: { pending: number; conflicts: OutboxRecord[]; syncing: boolean; lastSyncedAt: number | null } = {
  pending: 0,
  conflicts: [],
  syncing: false,
  lastSyncedAt: null,
};

export const syncStore = {
  subscribe(fn: Listener) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  get: () => snapshot,
  resultFor: (clientTxId: string) => recentResults.get(clientTxId),
  onApplied(fn: AppliedListener) {
    appliedListeners.add(fn);
    return () => void appliedListeners.delete(fn);
  },
};

async function refreshSnapshot(patch: Partial<typeof snapshot> = {}) {
  const all = await (await db()).getAll('outbox');
  snapshot = {
    ...snapshot,
    ...patch,
    pending: all.filter((r) => r.status === 'pending').length,
    conflicts: all.filter((r) => r.status === 'conflict').sort((a, b) => a.created_at - b.created_at),
  };
  listeners.forEach((l) => l());
}

export async function enqueue(op: SyncOp, label: string) {
  const rec: OutboxRecord = {
    client_tx_id: op.client_tx_id,
    op,
    status: 'pending',
    attempts: 0,
    created_at: Date.now(),
    next_attempt_at: 0,
    label,
  };
  await (await db()).put('outbox', rec);
  await refreshSnapshot();
  void flush();
  return rec;
}

/** Re-queue a conflicted op after the person resolved it (e.g. confirmed duplicate). */
export async function resolveConflict(clientTxId: string, patch: Partial<SyncOp>) {
  const d = await db();
  const rec = await d.get('outbox', clientTxId);
  if (!rec) return;
  rec.op = { ...rec.op, ...patch } as SyncOp;
  rec.status = 'pending';
  rec.error = undefined;
  rec.next_attempt_at = 0;
  await d.put('outbox', rec);
  await refreshSnapshot();
  void flush();
}

export async function discardOp(clientTxId: string) {
  const d = await db();
  await d.delete('outbox', clientTxId);
  await d.delete('pendingUploads', clientTxId);
  await refreshSnapshot();
}

let inflight: Promise<void> | null = null;

export function flush(): Promise<void> {
  inflight ??= doFlush().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function doFlush() {
  if (!navigator.onLine) return refreshSnapshot();
  const d = await db();
  const now = Date.now();
  const due = (await d.getAllFromIndex('outbox', 'by_created')).filter(
    (r) => r.status === 'pending' && r.next_attempt_at <= now,
  );
  if (!due.length) return refreshSnapshot();

  await refreshSnapshot({ syncing: true });
  try {
    for (let i = 0; i < due.length; i += 50) {
      const batch = due.slice(i, i + 50);
      let results: SyncResult[];
      try {
        ({ results } = await api<{ results: SyncResult[] }>('/sync', { body: { ops: batch.map((r) => r.op) } }));
      } catch (err) {
        // Whole request failed (offline, 5xx, auth): back off every op in the batch.
        await backoff(batch, err instanceof ApiError ? err : null);
        if (err instanceof ApiError && (err.status === 0 || err.status === 401)) break;
        continue;
      }
      for (const res of results) {
        const rec = batch.find((r) => r.client_tx_id === res.client_tx_id);
        if (!rec) continue;
        if (res.status === 'applied' || res.status === 'already_applied') {
          await d.delete('outbox', rec.client_tx_id);
          recentResults.set(rec.client_tx_id, res.result);
          if (recentResults.size > 50) recentResults.delete(recentResults.keys().next().value!);
          await afterApplied(rec.op, res.result);
          appliedListeners.forEach((l) => l(rec.op, res.result));
        } else if (res.retryable) {
          await backoff([rec], null);
        } else {
          rec.status = 'conflict';
          rec.error = { code: res.code ?? 'REJECTED', message: res.message ?? 'Needs review', details: res.details };
          await d.put('outbox', rec);
        }
      }
    }
    await refreshSnapshot({ syncing: false, lastSyncedAt: Date.now() });
  } catch (err) {
    console.error('[sync]', err);
    await refreshSnapshot({ syncing: false });
  }
}

async function backoff(recs: OutboxRecord[], err: ApiError | null) {
  const d = await db();
  for (const r of recs) {
    r.attempts += 1;
    // 5s, 10s, 20s ... capped at 5 min, with jitter.
    const delay = Math.min(300_000, 5_000 * 2 ** Math.min(r.attempts - 1, 6)) * (0.8 + Math.random() * 0.4);
    r.next_attempt_at = Date.now() + delay;
    if (err && err.status !== 0) r.error = { code: err.code, message: err.message };
    await d.put('outbox', r);
  }
}

/** Upload a supplier bill photo captured offline once its expense exists server-side. */
async function afterApplied(op: SyncOp, result: any) {
  if (op.type !== 'expense' || !result?.expense?.id) return;
  const d = await db();
  const up = await d.get('pendingUploads', op.client_tx_id);
  if (!up) return;
  up.expense_id = result.expense.id;
  await d.put('pendingUploads', up);
  await uploadBill(up);
}

async function uploadBill(up: PendingUpload) {
  if (!up.expense_id) return;
  const form = new FormData();
  form.append('expense_id', up.expense_id);
  if (up.vendor_name) form.append('vendor_name', up.vendor_name);
  if (up.bill_number) form.append('bill_number', up.bill_number);
  form.append('photo', up.blob, up.blob.type === 'image/webp' ? 'bill.webp' : 'bill.jpg');
  try {
    await api('/bills', { form });
    await (await db()).delete('pendingUploads', up.client_tx_id);
  } catch {
    /* kept with its expense_id; retried by retryPendingUploads() */
  }
}

/** Photos whose expense already synced but whose upload failed earlier. */
async function retryPendingUploads() {
  if (!navigator.onLine) return;
  const all = await (await db()).getAll('pendingUploads');
  for (const up of all) if (up.expense_id) await uploadBill(up);
}

let started = false;
export function startSyncEngine() {
  if (started) return;
  started = true;
  window.addEventListener('online', () => void flush().then(retryPendingUploads));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flush();
  });
  setInterval(() => void flush(), 20_000);
  void refreshSnapshot().then(() => flush()).then(retryPendingUploads);
}
