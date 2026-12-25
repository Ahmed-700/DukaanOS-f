import { Camera, ImagePlus, Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { compressImage, type CompressedImage } from '../../lib/imageCompressor';
import { ImagePreviewModal } from './ImagePreviewModal';
import { t } from '../../i18n';

interface Props {
  /** Called with a <= 300 KB compressed image after the user confirms the preview. */
  onConfirm: (img: CompressedImage) => void;
  label?: string;
  disabled?: boolean;
}

/**
 * "Take a Photo" (rear camera) or "Media Picker" (gallery) → canvas compression to
 * <= 300 KB → preview with Retake / Use photo. Shared by proofs, supplier bills and the
 * public record page.
 */
export function PhotoSourcePicker({ onConfirm, label = 'Payment screenshot', disabled }: Props) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<CompressedImage | null>(null);
  const lastSource = useRef<'camera' | 'gallery'>('gallery');

  const handle = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      setPreview(await compressImage(file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const open = (src: 'camera' | 'gallery') => {
    lastSource.current = src;
    (src === 'camera' ? cameraRef : galleryRef).current?.click();
  };

  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => open('camera')}
          className="pressable flex h-14 items-center justify-center gap-2 rounded border border-line bg-card font-semibold hover:bg-muted"
        >
          <Camera className="size-5 text-primary" />{' '}{t('Take a Photo')}
        </button>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => open('gallery')}
          className="pressable flex h-14 items-center justify-center gap-2 rounded border border-line bg-card font-semibold hover:bg-muted"
        >
          {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5 text-primary" />}{' '}{t('Media Picker')}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs font-semibold text-rose">
          {error}
        </p>
      )}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handle(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/*"
        className="hidden"
        onChange={(e) => {
          void handle(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <ImagePreviewModal
        image={preview}
        onRetake={() => {
          preview?.revoke();
          setPreview(null);
          setTimeout(() => open(lastSource.current), 50);
        }}
        onCancel={() => {
          preview?.revoke();
          setPreview(null);
        }}
        onUse={() => {
          if (preview) onConfirm(preview);
          setPreview(null);
        }}
      />
    </div>
  );
}
