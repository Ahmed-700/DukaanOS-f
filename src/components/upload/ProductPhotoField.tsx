import { Camera, ImagePlus, Loader2, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import { compressProductPhoto, formatBytes, type CompressedImage } from '../../lib/imageCompressor';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/primitives';
import { ImagePreviewModal } from './ImagePreviewModal';

/** What the item form should do with the photo when it saves. */
export type PhotoChange = { kind: 'keep' } | { kind: 'new'; image: CompressedImage } | { kind: 'remove' };

/**
 * Optional item photo: take one or pick from the gallery, check it, then view it full size,
 * change it or remove it. Nothing uploads until the item is saved.
 */
export function ProductPhotoField({
  currentUrl,
  change,
  onChange,
  name,
}: {
  currentUrl: string | null | undefined;
  change: PhotoChange;
  onChange: (c: PhotoChange) => void;
  name: string;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const lastSource = useRef<'camera' | 'gallery'>('gallery');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState<CompressedImage | null>(null);
  const [viewing, setViewing] = useState(false);
  const [choosing, setChoosing] = useState(false);

  // Free the preview object URL when a new photo replaces it or the form closes.
  const newImage = change.kind === 'new' ? change.image : null;
  useEffect(() => () => newImage?.revoke(), [newImage]);

  const shown = change.kind === 'new' ? change.image.url : change.kind === 'remove' ? null : (currentUrl ?? null);

  const handle = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      setChecking(await compressProductPhoto(file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const open = (src: 'camera' | 'gallery') => {
    lastSource.current = src;
    setChoosing(false);
    (src === 'camera' ? cameraRef : galleryRef).current?.click();
  };

  return (
    <div>
      <p className="mb-1.5 flex items-center justify-between text-sm font-semibold">
        <span>{t('Item photo')}</span>
        <span className="text-xs font-normal text-ink-muted">{t('Optional')}</span>
      </p>
      {shown ? (
        <div className="flex items-center gap-3 rounded-md border border-line p-2">
          <button type="button" onClick={() => setViewing(true)} className="pressable shrink-0" aria-label={t('View photo')}>
            <img src={shown} alt={name || t('Item photo')} className="size-20 rounded object-cover" />
          </button>
          <div className="min-w-0 flex-1 space-y-1.5">
            {change.kind === 'new' && (
              <p className="num text-xs text-ink-muted">
                {change.image.width}×{change.image.height} · {formatBytes(change.image.size)} · {t('not saved yet')}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setChoosing(true)} disabled={busy}>
                {t('Change')}
              </Button>
              <Button size="sm" variant="danger-soft" icon={<Trash2 className="size-3.5" />} onClick={() => onChange(currentUrl ? { kind: 'remove' } : { kind: 'keep' })}>
                {t('Remove')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => open('camera')}
            className="pressable flex h-12 items-center justify-center gap-2 rounded border border-dashed border-line bg-card text-sm font-semibold hover:bg-muted"
          >
            <Camera className="size-5 text-primary" /> {t('Take a Photo')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => open('gallery')}
            className="pressable flex h-12 items-center justify-center gap-2 rounded border border-dashed border-line bg-card text-sm font-semibold hover:bg-muted"
          >
            {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5 text-primary" />} {t('Media Picker')}
          </button>
        </div>
      )}
      {change.kind === 'remove' && <p className="mt-1.5 text-xs text-ink-muted">{t('The photo will be removed when you save.')}</p>}
      {error && (
        <p role="alert" className="mt-2 text-xs font-semibold text-rose">
          {error}
        </p>
      )}

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void handle(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={galleryRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/*" className="hidden" onChange={(e) => { void handle(e.target.files?.[0]); e.target.value = ''; }} />

      {/* Check the compressed photo before using it */}
      <ImagePreviewModal
        image={checking}
        hint={t('Make sure the item is clear and fills most of the photo.')}
        onRetake={() => {
          checking?.revoke();
          setChecking(null);
          setTimeout(() => open(lastSource.current), 50);
        }}
        onCancel={() => {
          checking?.revoke();
          setChecking(null);
        }}
        onUse={() => {
          if (checking) onChange({ kind: 'new', image: checking });
          setChecking(null);
        }}
      />

      {/* Full-size view */}
      <BottomSheet open={viewing && !!shown} onClose={() => setViewing(false)} title={name || t('Item photo')} size="lg">
        {shown && (
          <div className="grid place-items-center overflow-hidden rounded-md border border-line bg-muted">
            <img src={shown} alt={name || t('Item photo')} className="max-h-[65dvh] w-auto object-contain" />
          </div>
        )}
      </BottomSheet>

      {/* Camera or gallery for "Change" */}
      <BottomSheet open={choosing} onClose={() => setChoosing(false)} title={t('Change photo')} size="sm">
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" icon={<Camera className="size-5" />} onClick={() => open('camera')}>
            {t('Take a Photo')}
          </Button>
          <Button variant="secondary" icon={<ImagePlus className="size-5" />} onClick={() => open('gallery')}>
            {t('Media Picker')}
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
}
