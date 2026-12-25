import { Lock, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { GlobalSearch } from '../search/GlobalSearch';
import { useMe, useShop } from '../../hooks/useShopData';
import { useElevation } from '../auth/PinLockModal';
import { OfflineSyncBadge } from '../pwa/OfflineSyncBadge';
import { ThemeToggle } from '../ui/ThemeToggle';
import { NotificationBell } from './NotificationBell';
import { t } from '../../i18n';

export function TopHeader() {
  const { data: me } = useMe();
  const { lockCounter } = useElevation();
  const { features, hasPin } = useShop();
  const [searching, setSearching] = useState(false);
  // Ctrl/Cmd+K, or "/" when not typing, opens search (counter PCs and tablets with keyboards).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? '');
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 md:bg-surface">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 md:px-6">
        <p className="min-w-0 flex-1 truncate text-lg font-semibold">{me?.shop?.name ?? t('DukaanOS')}</p>
        <button
          type="button"
          onClick={() => setSearching(true)}
          aria-label={t('Search')}
          className="pressable grid size-11 place-items-center rounded text-ink hover:bg-muted md:flex md:h-10 md:w-56 md:justify-start md:gap-2 md:border md:border-line md:bg-card md:px-3 md:text-sm md:text-ink-muted"
        >
          <Search className="size-5 md:size-4" />
          <span className="hidden md:inline">{t('Search…')}</span>
          <kbd className="ms-auto hidden rounded border border-line px-1.5 text-xs md:inline">{t('Ctrl K')}</kbd>
        </button>
        <OfflineSyncBadge />
        <NotificationBell />
        {features.pin && hasPin && (
        <button
          type="button"
          onClick={lockCounter}
          aria-label={t('Lock counter')}
          className="pressable grid size-11 place-items-center rounded text-ink hover:bg-muted md:hidden"
        >
          <Lock className="size-5" />
        </button>
        )}
        <ThemeToggle />
      </div>
      <GlobalSearch open={searching} onClose={() => setSearching(false)} />
    </header>
  );
}
