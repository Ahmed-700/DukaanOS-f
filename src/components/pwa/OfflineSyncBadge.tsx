import { CloudOff, CloudUpload, RefreshCw, TriangleAlert, Wifi } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { flush } from '../../db/syncEngine';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useSyncStatus } from '../../hooks/useSyncStatus';
import { SyncReviewSheet } from './SyncReviewSheet';
import { t } from '../../i18n';

/** Amber = queued offline, rose = needs review, nothing when fully synced and online. */
export function OfflineSyncBadge() {
  const online = useOnlineStatus();
  const { pending, conflicts, syncing } = useSyncStatus();
  const [open, setOpen] = useState(false);
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    if (params.get('review') === 'sync') {
      setOpen(true);
      params.delete('review');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  let content: React.ReactNode = null;
  let tone = '';
  if (conflicts.length) {
    tone = 'bg-rose-tint text-on-rose-tint';
    content = (
      <>
        <TriangleAlert className="size-3.5" /> {conflicts.length}{' '}{t('to review')}
      </>
    );
  } else if (!online) {
    tone = 'bg-amber-tint text-on-amber-tint';
    content = (
      <>
        <CloudOff className="size-3.5" /> {pending ? `${pending} queued` : t('Offline')}
      </>
    );
  } else if (pending) {
    tone = 'bg-amber-tint text-on-amber-tint';
    content = (
      <>
        {syncing ? <RefreshCw className="size-3.5 animate-spin" /> : <CloudUpload className="size-3.5" />} {pending}{' '}{t('queued')}
      </>
    );
  }
  if (!content) {
    return (
      <span className="hidden h-7 items-center gap-1 rounded-full bg-cash-tint px-2.5 text-xs font-semibold text-on-cash-tint sm:inline-flex">
        <Wifi className="size-3.5" />{' '}{t('Synced')}
      </span>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => (conflicts.length ? setOpen(true) : void flush())}
        className={`pressable inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-semibold ${tone}`}
      >
        {content}
      </button>
      <SyncReviewSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
