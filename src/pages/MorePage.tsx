import { BarChart3, BellRing, ChevronRight, ClipboardList, Lock, LogOut, ReceiptText, Settings, Truck, Users, Wallet } from 'lucide-react';
import { useShop } from '../hooks/useShopData';
import { Link, useSearchParams } from 'react-router';
import { useElevation } from '../components/auth/PinLockModal';
import { PageHeader } from '../components/ui/primitives';
import { useAuth } from '../hooks/useAuth';
import { usePendingProofs } from '../hooks/usePendingProofs';
import { t } from '../i18n';

export default function MorePage() {
  const { lockCounter } = useElevation();
  const { signOut } = useAuth();
  const { count } = usePendingProofs();
  const { can, features, hasPin } = useShop();
  const [, setParams] = useSearchParams();
  const item = 'pressable flex h-16 w-full items-center gap-4 px-4 text-start hover:bg-muted/60';
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={t('More')} />
      <div className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
        {can('closing.manage') && (
          <Link to="/more/close-day" className={item}>
            <ClipboardList className="size-5 text-primary" />
            <span className="flex-1 font-semibold">{t('60s Day Close')}</span>
            <ChevronRight className="size-4 text-ink-muted" />
          </Link>
        )}
        {can('dashboard.full') && (
          <Link to="/more/reports" className={item}>
            <BarChart3 className="size-5 text-primary" />
            <span className="flex-1 font-semibold">{t('Reports & profit')}</span>
            <ChevronRight className="size-4 text-ink-muted" />
          </Link>
        )}
        <Link to="/more/expenses" className={item}>
          <Wallet className="size-5 text-rose" />
          <span className="flex-1 font-semibold">{can('expenses.view_all') ? t('Expenses & supplier bills') : t('My expenses')}</span>
          <ChevronRight className="size-4 text-ink-muted" />
        </Link>
        {can('purchases.manage') && (
          <Link to="/more/suppliers" className={item}>
            <Truck className="size-5 text-amber" />
            <span className="flex-1 font-semibold">{t('Suppliers & purchases')}</span>
            <ChevronRight className="size-4 text-ink-muted" />
          </Link>
        )}
        <button type="button" className={item} onClick={() => setParams({ review: 'proofs' })}>
          <BellRing className="size-5 text-cash" />
          <span className="flex-1 font-semibold">{can('proofs.review') ? t('Payment approvals') : t('Pending payments')}</span>
          {count > 0 && <span className="num rounded-full bg-rose px-2 text-xs font-bold text-white">{count}</span>}
          <ChevronRight className="size-4 text-ink-muted" />
        </button>
        <Link to="/more/activity" className={item}>
          <ReceiptText className="size-5 text-ink-muted" />
          <span className="flex-1 font-semibold">{can('activity.all') ? t('Activity & refunds') : t('My activity & refunds')}</span>
          <ChevronRight className="size-4 text-ink-muted" />
        </Link>
        {can('team.manage') && (
          <Link to="/more/team" className={item}>
            <Users className="size-5 text-primary" />
            <span className="flex-1 font-semibold">{t('Team & cashiers')}</span>
            <ChevronRight className="size-4 text-ink-muted" />
          </Link>
        )}
        <Link to="/more/settings" className={item}>
          <Settings className="size-5 text-ink-muted" />
          <span className="flex-1 font-semibold">{t('Settings')}</span>
          <ChevronRight className="size-4 text-ink-muted" />
        </Link>
      </div>
      <div className="mt-4 divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
        {features.pin && hasPin && (
          <button type="button" className={item} onClick={lockCounter}>
            <Lock className="size-5 text-ink-muted" />
            <span className="flex-1 font-semibold">{t('Lock counter')}</span>
          </button>
        )}
        <button type="button" className={item} onClick={() => confirm(t('Sign out and clear this device?')) && void signOut()}>
          <LogOut className="size-5 text-rose" />
          <span className="flex-1 font-semibold text-rose">{t('Sign out')}</span>
        </button>
      </div>
    </div>
  );
}
