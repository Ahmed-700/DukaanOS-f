import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, ClipboardList, Home, Lock, Users, Package, ReceiptText, Settings, ShoppingCart, Store, Wallet } from 'lucide-react';
import { Suspense, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { syncStore } from '../../db/syncEngine';
import { playAlertChime, unlockAudio } from '../../hooks/useAlertSound';
import { useInvalidateShopData, useMe } from '../../hooks/useShopData';
import { useElevation } from '../auth/PinLockModal';
import { InstallPromptBanner } from '../pwa/InstallPromptBanner';
import { ReloadPrompt } from '../pwa/ReloadPrompt';
import { SkeletonList } from '../ui/SkeletonList';
import { useToast } from '../ui/Toast';
import { BottomNav } from './BottomNav';
import { TopHeader } from './TopHeader';

const NAV = [
  { to: '/', label: 'Dashboard', icon: Home, end: true },
  { to: '/sale', label: 'Fast Counter POS', icon: ShoppingCart },
  { to: '/khata', label: 'Khata Ledger', icon: BookOpen },
  { to: '/stock', label: 'Stock', icon: Package },
  { to: '/more/expenses', label: 'Expenses & Bills', icon: Wallet },
  { to: '/more/close-day', label: '60s Day Close', icon: ClipboardList, perm: 'closing.manage' as const },
  { to: '/more/activity', label: 'Activity', icon: ReceiptText },
  { to: '/more/team', label: 'Team', icon: Users, perm: 'team.manage' as const },
  { to: '/more/settings', label: 'Settings', icon: Settings },
];

export function AppShell() {
  const { data: me } = useMe();
  const perms = me?.membership?.permissions ?? [];
  const { lockCounter } = useElevation();
  const qc = useQueryClient();
  const invalidate = useInvalidateShopData();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  // First tap anywhere unlocks audio so later alerts can chime.
  useEffect(() => {
    const once = () => unlockAudio();
    window.addEventListener('pointerdown', once, { once: true });
    return () => window.removeEventListener('pointerdown', once);
  }, []);

  // Refresh server-backed views whenever a queued op lands.
  useEffect(() => syncStore.onApplied(() => invalidate()), [invalidate]);

  // Push messages relayed by the service worker while the app is open → foreground chime.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== 'PUSH_ALERT') return;
      void playAlertChime();
      void qc.invalidateQueries({ queryKey: ['proofs'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.info(e.data.payload?.body ?? 'New alert', {
        label: 'Review',
        onClick: () => navigate(e.data.payload?.url ?? '/?review=proofs'),
      });
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [qc, toast, navigate]);

  // Keep focus/scroll sane on route changes.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="min-h-dvh md:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-card px-4 py-5 md:flex">
        <div className="mb-6 flex items-center gap-3 px-2">
          <div className="grid size-9 place-items-center rounded-md bg-primary text-white">
            <Store className="size-5" />
          </div>
          <div>
            <p className="text-base font-semibold leading-tight">DukaanOS</p>
            <p className="text-xs text-ink-muted">{me?.membership?.role === 'owner' ? 'Owner' : `Cashier${me?.membership?.display_name ? ` · ${me.membership.display_name}` : ''}`}</p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
          {NAV.filter((n) => !('perm' in n) || !n.perm || perms.includes(n.perm)).map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `pressable flex h-11 items-center gap-3 rounded px-3 text-sm font-semibold ${
                  isActive ? 'bg-primary-tint text-on-primary-tint' : 'text-ink-muted hover:bg-muted hover:text-ink'
                }`
              }
            >
              <Icon className="size-[18px]" />
              {label}
            </NavLink>
          ))}
        </nav>
        <button
          type="button"
          onClick={lockCounter}
          className="pressable mb-3 flex h-11 items-center gap-3 rounded px-3 text-sm font-semibold text-ink-muted hover:bg-muted hover:text-ink"
        >
          <Lock className="size-[18px]" /> Lock counter
        </button>
        <div className="rounded-md bg-muted px-3 py-2.5">
          <p className="text-xs text-ink-muted">Signed in as</p>
          <p className="num truncate text-xs">{me?.membership?.display_name || me?.user.email || me?.user.phone}</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopHeader />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-4 md:px-6 md:pb-10 md:pt-6">
          <InstallPromptBanner />
          <Suspense fallback={<SkeletonList rows={6} />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <BottomNav />
      <ReloadPrompt />
    </div>
  );
}

