import { BookOpen, Home, MoreHorizontal, Package, Plus } from 'lucide-react';
import { NavLink } from 'react-router';
import { t } from '../../i18n';

const tab = ({ isActive }: { isActive: boolean }) =>
  `pressable flex h-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${isActive ? 'text-primary' : 'text-ink-muted'}`;

/** 5-tab thumb-zone nav with the elevated centre + Sale button (mobile only). */
export function BottomNav() {
  return (
    <nav aria-label={t('Main')} className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card md:hidden">
      <div className="mx-auto flex max-w-md items-end px-2">
        <NavLink to="/" end className={tab}>
          <Home className="size-5" /> {t('nav.home')}
        </NavLink>
        <NavLink to="/khata" className={tab}>
          <BookOpen className="size-5" /> {t('nav.khata')}
        </NavLink>
        <NavLink to="/sale" className="pressable relative flex h-16 flex-1 flex-col items-center justify-end pb-1.5 text-xs font-semibold text-primary">
          <span className="absolute -top-6 grid size-14 place-items-center rounded-full bg-primary text-white shadow-[0_6px_16px_rgba(79,70,229,0.45)]">
            <Plus className="size-6" />
          </span>
          {t('nav.sale')}
        </NavLink>
        <NavLink to="/stock" className={tab}>
          <Package className="size-5" /> {t('nav.stock')}
        </NavLink>
        <NavLink to="/more" className={tab}>
          <MoreHorizontal className="size-5" /> {t('nav.more')}
        </NavLink>
      </div>
    </nav>
  );
}
