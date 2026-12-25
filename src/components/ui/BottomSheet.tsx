import { X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../../i18n';

interface Props {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** md+ screens: centered dialog width */
  size?: 'sm' | 'md' | 'lg';
  /** Block swipe/backdrop dismissal (e.g. while saving). */
  dismissible?: boolean;
}

const ENTER_MS = 220;
const EXIT_MS = 150;

/**
 * Slide-up sheet on mobile, centred dialog on md+. Only transform/opacity animate (GPU);
 * dragging the handle follows the finger 1:1 and dismisses on distance OR flick velocity.
 */
export function BottomSheet({ open, onClose, title, children, footer, size = 'md', dismissible = true }: Props) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y0: number; t0: number; lastY: number; lastT: number; v: number } | null>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const titleId = useId();

  // mount -> next frame "shown" (enter); close -> "hidden" then unmount (exit)
  useLayoutEffect(() => {
    if (open) {
      restoreFocus.current = document.activeElement as HTMLElement;
      setMounted(true);
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(r);
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), EXIT_MS);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!mounted) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) onClose();
      if (e.key === 'Tab' && panel.current) trapFocus(e, panel.current);
    };
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => {
      const el = panel.current?.querySelector<HTMLElement>('[data-autofocus], input, textarea, select, button:not([data-sheet-close])');
      el?.focus({ preventScroll: true });
    }, 60);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
      restoreFocus.current?.focus?.({ preventScroll: true });
    };
  }, [mounted, dismissible, onClose]);

  if (!mounted) return null;

  const onPointerDown = (e: React.PointerEvent) => {
    if (!dismissible || window.matchMedia('(min-width: 768px)').matches) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const now = performance.now();
    drag.current = { y0: e.clientY, t0: now, lastY: e.clientY, lastT: now, v: 0 };
    if (panel.current) panel.current.style.transition = 'none';
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !panel.current) return;
    const now = performance.now();
    d.v = (e.clientY - d.lastY) / Math.max(1, now - d.lastT); // px/ms
    d.lastY = e.clientY;
    d.lastT = now;
    const dy = Math.max(0, e.clientY - d.y0);
    panel.current.style.transform = `translate3d(0, ${dy}px, 0)`;
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !panel.current) return;
    const dy = Math.max(0, d.lastY - d.y0);
    const h = panel.current.offsetHeight;
    panel.current.style.transition = '';
    panel.current.style.transform = '';
    if (dy > h * 0.3 || (d.v > 0.6 && dy > 24)) onClose();
  };

  const width = size === 'sm' ? 'md:max-w-sm' : size === 'lg' ? 'md:max-w-2xl' : 'md:max-w-lg';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6" role="presentation">
      <div
        className="absolute inset-0 bg-slate-950/50"
        style={{
          opacity: shown ? 1 : 0,
          transition: `opacity ${shown ? ENTER_MS : EXIT_MS}ms ${shown ? 'var(--ease-out-soft)' : 'var(--ease-in-soft)'}`,
        }}
        onClick={() => dismissible && onClose()}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={`relative flex max-h-[92dvh] w-full flex-col rounded-t-xl border border-line bg-card shadow-[0_-8px_30px_rgba(15,23,42,0.18)] md:rounded-lg ${width}`}
        style={{
          transform: shown ? 'translate3d(0,0,0)' : 'translate3d(0,100%,0)',
          opacity: shown ? 1 : 0.6,
          transition: `transform ${shown ? ENTER_MS : EXIT_MS}ms ${shown ? 'var(--ease-out-soft)' : 'var(--ease-in-soft)'}, opacity ${shown ? ENTER_MS : EXIT_MS}ms linear`,
          willChange: 'transform',
        }}
      >
        <div
          className="flex shrink-0 touch-none items-center gap-3 px-4 pb-2 pt-3 md:px-6 md:pt-5"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-line md:hidden" aria-hidden />
          {title && (
            <h2 id={titleId} className="mt-2 flex-1 font-display text-xl leading-[26px] md:mt-0">
              {title}
            </h2>
          )}
          {dismissible && (
            <button
              type="button"
              data-sheet-close
              onClick={onClose}
              className="pressable ms-auto mt-2 grid size-10 place-items-center rounded-full text-ink-muted hover:bg-muted md:mt-0"
              aria-label={t('Close')}
            >
              <X className="size-5" />
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 md:px-6">{children}</div>
        {footer && <div className="safe-bottom shrink-0 border-t border-line px-4 py-3 md:px-6">{footer}</div>}
        {!footer && <div className="safe-bottom" />}
      </div>
    </div>,
    document.body,
  );
}

function trapFocus(e: KeyboardEvent, root: HTMLElement) {
  const nodes = root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
  const list = Array.from(nodes).filter((n) => !n.hasAttribute('disabled') && n.offsetParent !== null);
  if (!list.length) return;
  const first = list[0]!;
  const last = list[list.length - 1]!;
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}
