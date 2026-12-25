import { LogOut, RefreshCw, ServerCrash, UserX } from 'lucide-react';
import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../hooks/useAuth';
import { useMe } from '../../hooks/useShopData';
import { ApiError } from '../../lib/apiClient';
import type { Permission } from '../../lib/permissions';
import { supabase } from '../../lib/supabaseClient';
import type { Role } from '../../types/database';
import { Button, Card } from '../ui/primitives';
import { t } from '../../i18n';

function FullScreenLoader() {
  return (
    <div className="grid min-h-dvh place-items-center" aria-busy="true">
      <div className="size-10 animate-spin rounded-full border-4 border-line border-t-primary" />
    </div>
  );
}

/** Shown when the API can't be reached. Never bounce to /login for this (that loops). */
function ServerUnreachable({ error, onRetry, retrying }: { error: unknown; onRetry: () => void; retrying: boolean }) {
  const network = error instanceof ApiError && (error.isNetwork || error.status === 502 || error.status === 504);
  const dbDown = error instanceof ApiError && error.code === 'DB_UNAVAILABLE';
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <Card className="animate-rise-in w-full max-w-md text-center md:p-6">
        <ServerCrash className="mx-auto mb-3 size-10 text-amber-accent" />
        <h1 className="font-display text-2xl">{network ? t('Can\'t reach DukaanOS server') : dbDown ? t('Database not connected') : t('Something went wrong')}</h1>
        <p className="mt-2 text-sm text-ink-muted">
          {network
            ? t('Check your internet connection. If you are running DukaanOS locally, make sure the API server is started (npm run dev in the server folder).')
            : (error as Error)?.message ?? t('Please try again.')}
        </p>
        <Button className="mt-5" block size="lg" loading={retrying} icon={<RefreshCw className="size-4" />} onClick={onRetry}>
          {t('Try again')}
        </Button>
      </Card>
    </div>
  );
}

/** A cashier whose access the owner turned off. */
function AccessDisabled() {
  const { signOut } = useAuth();
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <Card className="animate-rise-in w-full max-w-md text-center md:p-6">
        <UserX className="mx-auto mb-3 size-10 text-rose" />
        <h1 className="font-display text-2xl">{t('Access turned off')}</h1>
        <p className="mt-2 text-sm text-ink-muted">{t('The shop owner has turned off your access. Ask them to turn it back on.')}</p>
        <Button className="mt-5" block size="lg" variant="secondary" icon={<LogOut className="size-4" />} onClick={() => void signOut()}>
          {t('Sign out')}
        </Button>
      </Card>
    </div>
  );
}

/**
 * Route guard: signed in → has a shop → (optionally) has the role. Purely UX: the API
 * re-checks everything server-side on every request.
 */
export function ProtectedRoute({ requireShop = true, roles, perm }: { requireShop?: boolean; roles?: Role[]; perm?: Permission }) {
  const { session, loading } = useAuth();
  const location = useLocation();
  const me = useMe(!!session);
  const unauthorized = me.error instanceof ApiError && me.error.status === 401;

  // Token rejected by the API (expired/revoked/wrong project): end the local session once,
  // so /login doesn't immediately bounce us back here.
  useEffect(() => {
    if (unauthorized) void supabase.auth.signOut({ scope: 'local' });
  }, [unauthorized]);

  if (loading) return <FullScreenLoader />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (me.isLoading || unauthorized) return <FullScreenLoader />;
  if (me.isError || !me.data) return <ServerUnreachable error={me.error} retrying={me.isFetching} onRetry={() => void me.refetch()} />;

  if (me.data.membership?.status === 'disabled') return <AccessDisabled />;
  // Owner-created accounts must set their own password before anything else.
  if (me.data.user.must_change_password && location.pathname !== '/set-password') return <Navigate to="/set-password" replace />;
  if (requireShop && !me.data.shop) return <Navigate to="/onboarding" replace />;
  if (!requireShop && me.data.shop) return <Navigate to="/" replace />;
  if (roles && me.data.membership && !roles.includes(me.data.membership.role)) return <Navigate to="/" replace />;
  if (perm && !me.data.membership?.permissions?.includes(perm)) return <Navigate to="/" replace />;
  return <Outlet />;
}

export { FullScreenLoader };
