import { useQueryClient } from '@tanstack/react-query';
import { BarChart3, BookOpen, ClipboardList, Home, Lock, Users, Package, ReceiptText, Settings, ShoppingCart, Store, Truck, Wallet } from 'lucide-react';
import { Suspense, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { syncStore } from '../../db/syncEngine';
import { playAlertChime, unlockAudio } from '../../hooks/useAlertSound';
import { useInvalidateShopData, useMe, useShop } from '../../hooks/useShopData';
import { prefetchRoute } from '../../lib/routePrefetch';
import { t } from '../../i18n';
import { useElevation } from '../auth/PinLockModal';
import { InstallPromptBanner } from '../pwa/InstallPromptBanner';
import { ReloadPrompt } from '../pwa/ReloadPrompt';
import { SkeletonList } from '../ui/SkeletonList';
import { useToast } from '../ui/Toast';
import { BottomNav } from './BottomNav';
import { TopHeader } from './TopHeader';

const NAV: Array<{ to: string; label: string; icon: typeof Home; end?: boolean; perm?: 'closing.manage' | 'team.manage' | 'purchases.manage' | 'dashboard.full' }> = [
  { to: '/', label: 'nav.dashboard', icon: Home, end: true },
  { to: '/sale', label: 'nav.pos', icon: ShoppingCart },
  { to: '/khata', label: t('nav.khataLedger'), icon: BookOpen },
  { to: '/stock', label: 'nav.stock', icon: Package },
  { to: '/more/expenses', label: 'nav.expenses', icon: Wallet },
  { to: '/more/suppliers', label: 'nav.suppliers', icon: Truck, perm: 'purchases.manage' },
  { to: '/more/close-day', label: t('nav.closeDay'), icon: ClipboardList, perm: 'closing.manage' },
  { to: '/more/reports', label: 'nav.reports', icon: BarChart3, perm: 'dashboard.full' },
  { to: '/more/activity', label: 'nav.activity', icon: ReceiptText },
  { to: '/more/team', label: 'nav.team', icon: Users, perm: 'team.manage' },
  { to: '/more/settings', label: 'nav.settings', icon: Settings },
];

export function AppShell() {
  const { data: me } = useMe();
  const perms = me?.membership?.permissions ?? [];
  const { lockCounter } = useElevation();
  const { features } = useShop();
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
        label: t('Review'),
        onClick: () => navigate(e.data.payload?.url ?? '/?review=proofs'),
      });
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [qc, toast, navigate]);

  // Start loading a page the moment a finger (or mouse) lands on a link to it.
  useEffect(() => {
    const warm = (e: Event) => {
      const a = (e.target as Element | null)?.closest?.('a[href]');
      const href = a?.getAttribute('href');
      if (href?.startsWith('/')) prefetchRoute(href.split(/[?#]/)[0]!);
    };
    document.addEventListener('pointerdown', warm, { passive: true });
    document.addEventListener('mouseover', warm, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', warm);
      document.removeEventListener('mouseover', warm);
    };
  }, []);

  // Keep focus/scroll sane on route changes.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="min-h-dvh md:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-e border-line bg-card px-4 py-5 md:flex">
        <div className="mb-6 flex items-center gap-3 px-2">
          <div className="grid size-9 place-items-center rounded-md bg-primary text-white">
            <Store className="size-5" />
          </div>
          <div>
            <p className="text-base font-semibold leading-tight">{t('DukaanOS')}</p>
            <p className="text-xs text-ink-muted">{me?.membership?.role === 'owner' ? t('role.owner') : `${t('role.cashier')}${me?.membership?.display_name ? ` · ${me.membership.display_name}` : ''}`}</p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1" aria-label={t('Main')}>
          {NAV.filter((n) => !n.perm || perms.includes(n.perm)).map(({ to, label, icon: Icon, end }) => (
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
              {t(label)}
            </NavLink>
          ))}
        </nav>
        {features.pin && (
          <button
            type="button"
            onClick={lockCounter}
            className="pressable mb-3 flex h-11 items-center gap-3 rounded px-3 text-sm font-semibold text-ink-muted hover:bg-muted hover:text-ink"
          >
            <Lock className="size-[18px]" /> {t('nav.lock')}
          </button>
        )}
        <div className="rounded-md bg-muted px-3 py-2.5">
          <p className="text-xs text-ink-muted">{t('common.signedInAs')}</p>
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

