import { t } from '../i18n';
/**
 * Canvas compressor shared by payment proofs, supplier bills and share-target staging.
 * Guarantees output <= 300 KB (JPEG or WEBP) by stepping quality down, then dimensions.
 * Re-encoding through canvas also strips EXIF (GPS etc.) before anything is uploaded.
 */
export const MAX_BYTES = 300 * 1024;
const MAX_INPUT_BYTES = 25 * 1024 * 1024;

export interface CompressedImage {
  blob: Blob;
  type: 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
  size: number;
  originalSize: number;
  url: string; // object URL for preview; call revoke() when done
  revoke: () => void;
}

let webpSupport: boolean | null = null;
async function supportsWebp(): Promise<boolean> {
  if (webpSupport !== null) return webpSupport;
  const c = document.createElement('canvas');
  c.width = c.height = 2;
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', 0.8));
  webpSupport = b?.type === 'image/webp';
  return webpSupport;
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* HEIC on some browsers etc.: fall back to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error(t('This file is not a photo we can read. Try a JPG or PNG'));
  }
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(t('Could not process photo')))), type, quality),
  );
}

export async function compressImage(
  file: Blob,
  opts: { maxDimension?: number; maxBytes?: number; qualities?: number[] } = {},
): Promise<CompressedImage> {
  const maxBytes = opts.maxBytes ?? MAX_BYTES;
  if (!file.type.startsWith('image/')) throw new Error(t('Pick a photo (JPG, PNG or WEBP)'));
  if (file.size > MAX_INPUT_BYTES) throw new Error(t('That photo is too large (max 25 MB)'));

  const img = await decode(file);
  const type: 'image/webp' | 'image/jpeg' = (await supportsWebp()) ? 'image/webp' : 'image/jpeg';
  let maxDim = opts.maxDimension ?? 1600;
  let best: { blob: Blob; w: number; h: number } | null = null;

  try {
    for (let pass = 0; pass < 6 && !best; pass++) {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error(t('Could not process photo'));
      ctx.fillStyle = '#ffffff'; // flatten transparent PNGs for JPEG
      ctx.fillRect(0, 0, w, h);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img.source, 0, 0, w, h);

      for (const q of opts.qualities ?? [0.82, 0.72, 0.62, 0.52, 0.42]) {
        const blob = await encode(canvas, type, q);
        if (blob.size <= maxBytes) {
          best = { blob, w, h };
          break;
        }
      }
      maxDim = Math.round(maxDim * 0.75);
    }
  } finally {
    img.close();
  }
  if (!best) throw new Error(t('Could not shrink this photo enough. Try a clearer crop'));

  const url = URL.createObjectURL(best.blob);
  return {
    blob: best.blob,
    type,
    width: best.w,
    height: best.h,
    size: best.blob.size,
    originalSize: file.size,
    url,
    revoke: () => URL.revokeObjectURL(url),
  };
}

/**
 * Product photos: up to 800 px on the long side (sharp on any phone screen, tiny on disk),
 * high quality first; if it's still over the cap, the picture gets smaller rather than
 * blurrier (quality never drops below 0.7). Typical result: 40–90 KB WEBP, never over 150 KB.
 */
export const PRODUCT_PHOTO_MAX_BYTES = 150 * 1024;
export const compressProductPhoto = (file: Blob) =>
  compressImage(file, { maxDimension: 800, maxBytes: PRODUCT_PHOTO_MAX_BYTES, qualities: [0.85, 0.8, 0.75, 0.7] });

export const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
