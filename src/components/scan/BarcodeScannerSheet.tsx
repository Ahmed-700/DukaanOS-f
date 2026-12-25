import { Flashlight, FlashlightOff, Keyboard, ScanLine } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getDetector, isValidBarcode } from '../../lib/barcode';
import { BottomSheet } from '../ui/BottomSheet';
import { Button, Input } from '../ui/primitives';
import { t } from '../../i18n';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Return true to keep scanning (counter mode), false/void to close after one code. */
  onDetect: (code: string) => boolean | void;
  title?: string;
  hint?: string;
}

/**
 * Point the back camera at a barcode. Works with the phone's built-in reader or the bundled
 * one; typing the number is always available (worn labels, camera refused, desktops).
 * The same code is ignored for 1.5 s so one scan adds one item.
 */
export function BarcodeScannerSheet({ open, onClose, onDetect, title = 'Scan barcode', hint }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onDetectRef = useRef(onDetect);
  onDetectRef.current = onDetect;
  const [status, setStatus] = useState<'starting' | 'scanning' | 'denied' | 'unavailable'>('starting');
  const [torch, setTorch] = useState<boolean | null>(null); // null = not supported
  const [manual, setManual] = useState(false);
  const [typed, setTyped] = useState('');
  const [last, setLast] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let stopped = false;
    let timer = 0;
    const recent = new Map<string, number>();
    setStatus('starting');
    setLast(null);
    setManual(false);
    setTyped('');

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setStatus('unavailable');
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (e) {
        return setStatus((e as DOMException).name === 'NotAllowedError' ? 'denied' : 'unavailable');
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
      setTorch(caps.torch ? false : null);
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play().catch(() => {});
      let detector;
      try {
        detector = await getDetector();
      } catch {
        return setStatus('unavailable');
      }
      if (stopped) return;
      setStatus('scanning');

      const tick = async () => {
        if (stopped) return;
        if (video.readyState >= 2) {
          try {
            const found = await detector.detect(video);
            const code = found.map((f) => f.rawValue.trim()).find(isValidBarcode);
            const now = Date.now();
            if (code && now - (recent.get(code) ?? 0) > 1500) {
              recent.set(code, now);
              navigator.vibrate?.(40);
              setLast(code);
              if (!onDetectRef.current(code)) {
                stopped = true;
                onClose();
                return;
              }
            }
          } catch {
            /* a bad frame; keep going */
          }
        }
        timer = window.setTimeout(() => void tick(), 120);
      };
      void tick();
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open, onClose]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  };

  const submitTyped = () => {
    const code = typed.trim();
    if (!isValidBarcode(code)) return;
    setTyped('');
    setLast(code);
    if (!onDetect(code)) onClose();
  };

  const showManual = manual || status === 'denied' || status === 'unavailable';

  return (
    <BottomSheet open={open} onClose={onClose} title={title} size="md">
      <div className="space-y-3">
        {!showManual || status === 'scanning' || status === 'starting' ? (
          <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-black">
            <video ref={videoRef} className="size-full object-cover" playsInline muted />
            <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-md border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]">
              {status === 'scanning' && <ScanLine className="absolute inset-x-0 top-1/2 mx-auto size-8 -translate-y-1/2 text-white/80" />}
            </div>
            {status === 'starting' && <p className="absolute inset-x-0 bottom-3 text-center text-sm font-semibold text-white">{t('Starting camera…')}</p>}
            {torch !== null && (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                aria-label={torch ? t('Turn light off') : t('Turn light on')}
                className="pressable absolute end-3 top-3 grid size-11 place-items-center rounded-full bg-black/50 text-white"
              >
                {torch ? <FlashlightOff className="size-5" /> : <Flashlight className="size-5" />}
              </button>
            )}
          </div>
        ) : null}

        {status === 'denied' && (
          <p className="rounded bg-amber-tint p-3 text-sm text-on-amber-tint">
            {t('Camera access is blocked. Allow the camera for this site in your browser settings, or type the barcode number below.')}
          </p>
        )}
        {status === 'unavailable' && (
          <p className="rounded bg-muted p-3 text-sm text-ink-muted">{t('This device can’t scan with its camera. Type the barcode number below.')}</p>
        )}
        {hint && status === 'scanning' && <p className="text-center text-sm text-ink-muted">{hint}</p>}
        {last && (
          <p className="text-center text-sm">
            {t('Last scanned:')}{' '}<b className="num">{last}</b>
          </p>
        )}

        {showManual ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submitTyped();
            }}
          >
            <Input mono inputMode="numeric" autoFocus placeholder={t('Barcode number')} value={typed} onChange={(e) => setTyped(e.target.value.replace(/\s/g, ''))} aria-label={t('Barcode number')} />
            <Button type="submit" disabled={!isValidBarcode(typed.trim())}>
              {t('Use')}
            </Button>
          </form>
        ) : (
          <Button block variant="ghost" icon={<Keyboard className="size-4" />} onClick={() => setManual(true)}>
            {t('Type the number instead')}
          </Button>
        )}
      </div>
    </BottomSheet>
  );
}
