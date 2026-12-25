import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { Button } from '../ui/primitives';

export function InstallPromptBanner() {
  const { canInstall, needsIosHint, install, dismiss } = usePWAInstall();
  if (!canInstall) return null;
  return (
    <div className="animate-rise-in mb-4 flex items-center gap-3 rounded-md border border-primary/30 bg-primary-tint p-3 text-on-primary-tint">
      <Download className="size-5 shrink-0" />
      <p className="flex-1 text-sm font-semibold">
        {needsIosHint ? (
          <>
            Install DukaanOS: tap <Share className="inline size-4 align-text-bottom" /> then “Add to Home Screen” for alerts and
            offline use.
          </>
        ) : (
          'Install DukaanOS for one-tap launch, offline billing and payment alerts.'
        )}
      </p>
      {!needsIosHint && (
        <Button size="sm" onClick={() => void install()}>
          Install
        </Button>
      )}
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="pressable grid size-9 place-items-center rounded-full">
        <X className="size-4" />
      </button>
    </div>
  );
}
