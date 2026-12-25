import { CopyCheck, ShieldAlert, Trash2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { discardOp, resolveConflict } from '../../db/syncEngine';
import { useSyncStatus } from '../../hooks/useSyncStatus';
import { formatMoney, toMinor } from '../../lib/currency';
import { relativeDay } from '../../lib/dates';
import type { OutboxRecord } from '../../types/ledger';
import { useElevation } from '../auth/PinLockModal';
import { BottomSheet } from '../ui/BottomSheet';
import { Button, EmptyState } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { t } from '../../i18n';

/**
 * Queued entries the server refused pending a human decision. Nothing is silently dropped
 * or force-posted: each needs an explicit Record anyway / Owner approve / Discard.
 */
export function SyncReviewSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { conflicts } = useSyncStatus();
  return (
    <BottomSheet open={open} onClose={onClose} title={t('Needs your review')}>
      {conflicts.length === 0 ? (
        <EmptyState icon={<CopyCheck className="size-6" />} title={t('All clear')} body={t('Every queued entry has synced.')} />
      ) : (
        <ul className="space-y-3">
          {conflicts.map((c) => (
            <ConflictRow key={c.client_tx_id} rec={c} />
          ))}
        </ul>
      )}
    </BottomSheet>
  );
}

function ConflictRow({ rec }: { rec: OutboxRecord }) {
  const { creditOverride } = useElevation();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const code = rec.error?.code;
  const d = rec.error?.details;

  const approveOverride = async () => {
    if (rec.op.type !== 'sale' && rec.op.type !== 'khata_entry') return;
    const customerId = rec.op.customer_id;
    if (!customerId) return;
    setBusy(true);
    try {
      const token = await creditOverride(customerId, toMinor(d?.over_by ?? '0'), 'this customer');
      if (token) {
        await resolveConflict(rec.client_tx_id, { credit_override_token: token });
        toast.success(t('Approved: syncing now'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-md border border-line p-3">
      <div className="flex items-start gap-3">
        {code === 'CREDIT_LIMIT_EXCEEDED' ? (
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-rose" />
        ) : (
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber-accent" />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{rec.label}</p>
          <p className="text-xs text-ink-muted">{t('Queued')}{' '}{relativeDay(rec.created_at)}</p>
          <p className="mt-1 text-sm">{rec.error?.message}</p>
          {code === 'CREDIT_LIMIT_EXCEEDED' && d && (
            <p className="num mt-1 text-xs text-ink-muted">
              {t('Balance')}{' '}{formatMoney(d.current_balance)}{' '}{t('· Limit')}{' '}{formatMoney(d.credit_limit)}{' '}{t('· Over by')}{' '}{formatMoney(d.over_by)}
            </p>
          )}
          {code === 'DUPLICATE_SUSPECTED' && d && (
            <p className="mt-1 text-xs text-ink-muted">
              {d.invoice_no ? t('Matches Bill #{a}', { a: d.invoice_no }) : t('Matches an entry')}{' '}{t('from')}{' '}{relativeDay(d.created_at)}
              {d.identical_items ? t(' with identical items') : ''}.
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {code === 'DUPLICATE_SUSPECTED' && (
          <Button size="sm" onClick={() => void resolveConflict(rec.client_tx_id, { confirm_duplicate: true })}>
            {t('Record anyway')}
          </Button>
        )}
        {code === 'CREDIT_LIMIT_EXCEEDED' && (
          <Button size="sm" loading={busy} onClick={() => void approveOverride()}>
            {t('Owner approve')}
          </Button>
        )}
        {code !== 'DUPLICATE_SUSPECTED' && code !== 'CREDIT_LIMIT_EXCEEDED' && (
          <Button size="sm" variant="secondary" onClick={() => void resolveConflict(rec.client_tx_id, {})}>
            {t('Retry')}
          </Button>
        )}
        <Button
          size="sm"
          variant="danger-soft"
          icon={<Trash2 className="size-4" />}
          onClick={() => {
            if (confirm(t('Discard this queued entry? It will not be recorded.'))) void discardOp(rec.client_tx_id);
          }}
        >
          {t('Discard')}
        </Button>
      </div>
    </li>
  );
}
