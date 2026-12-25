import { RefreshCw } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '../ui/primitives';
import { t } from '../../i18n';

/** "New version ready" prompt (registerType: 'prompt'); never reloads mid-sale on its own. */
export function ReloadPrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (reg) setInterval(() => void reg.update(), 60 * 60_000);
    },
  });
  // The dev service worker is regenerated on every request, so it always looks "updated".
  if (!needRefresh || import.meta.env.DEV) return null;
  return (
    <div className="animate-rise-in fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-md items-center gap-3 rounded-md border border-line bg-card p-3 shadow-[0_8px_24px_rgba(15,23,42,0.16)] md:bottom-6 md:end-6 md:start-auto">
      <RefreshCw className="size-5 shrink-0 text-amber-accent" />
      <p className="flex-1 text-sm font-semibold">{t('A new version of DukaanOS is ready')}</p>
      <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
        {t('Later')}
      </Button>
      <Button size="sm" onClick={() => void updateServiceWorker(true)}>
        {t('Update')}
      </Button>
    </div>
  );
}
