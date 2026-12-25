import { Lock } from 'lucide-react';
import { useMe, useShop } from '../../hooks/useShopData';
import { useElevation } from '../auth/PinLockModal';
import { OfflineSyncBadge } from '../pwa/OfflineSyncBadge';
import { ThemeToggle } from '../ui/ThemeToggle';
import { NotificationBell } from './NotificationBell';

export function TopHeader() {
  const { data: me } = useMe();
  const { lockCounter } = useElevation();
  const { features, hasPin } = useShop();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 md:bg-surface">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 md:px-6">
        <p className="min-w-0 flex-1 truncate text-lg font-semibold">{me?.shop?.name ?? 'DukaanOS'}</p>
        <OfflineSyncBadge />
        <NotificationBell />
        {features.pin && hasPin && (
        <button
          type="button"
          onClick={lockCounter}
          aria-label="Lock counter"
          className="pressable grid size-11 place-items-center rounded text-ink hover:bg-muted md:hidden"
        >
          <Lock className="size-5" />
        </button>
        )}
        <ThemeToggle />
      </div>
    </header>
  );
}
