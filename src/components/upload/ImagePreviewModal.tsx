import { Check, RotateCcw } from 'lucide-react';
import { formatBytes, type CompressedImage } from '../../lib/imageCompressor';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/primitives';
import { t } from '../../i18n';

export function ImagePreviewModal({
  image,
  onRetake,
  onUse,
  onCancel,
  hint = t('Make sure the amount and date are readable.'),
}: {
  image: CompressedImage | null;
  onRetake: () => void;
  onUse: () => void;
  onCancel: () => void;
  hint?: string;
}) {
  return (
    <BottomSheet
      open={!!image}
      onClose={onCancel}
      title={t('Check the photo')}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={onRetake}>
            {t('Retake')}
          </Button>
          <Button icon={<Check className="size-4" />} onClick={onUse}>
            {t('Use photo')}
          </Button>
        </div>
      }
    >
      {image && (
        <>
          <div className="overflow-hidden rounded-md border border-line bg-muted">
            <img src={image.url} alt={t('Selected photo preview')} className="mx-auto max-h-[55dvh] w-auto object-contain" />
          </div>
          <p className="num mt-2 text-center text-xs text-ink-muted">
            {image.width}×{image.height} · {formatBytes(image.size)}{' '}{t('(from')}{' '}{formatBytes(image.originalSize)}) ·{' '}
            {image.type === 'image/webp' ? t('WEBP') : t('JPEG')}
          </p>
          <p className="mt-1 text-center text-xs text-ink-muted">{hint}</p>
        </>
      )}
    </BottomSheet>
  );
}
