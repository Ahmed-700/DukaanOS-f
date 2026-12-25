import { CheckCircle2, Info, TriangleAlert, XCircle } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

type Tone = 'success' | 'error' | 'info' | 'warning';
interface Toast {
  id: number;
  tone: Tone;
  message: string;
  action?: { label: string; onClick: () => void };
}

const Ctx = createContext<((t: Omit<Toast, 'id'>) => void) | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++seq.current;
    setToasts((all) => [...all.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), t.action ? 6000 : 3500);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6 md:items-end md:pe-6"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className="animate-rise-in pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-md border border-line bg-card px-4 py-3 shadow-[0_8px_24px_rgba(15,23,42,0.16)]"
          >
            {t.tone === 'success' && <CheckCircle2 className="size-5 shrink-0 text-cash-accent" />}
            {t.tone === 'error' && <XCircle className="size-5 shrink-0 text-rose" />}
            {t.tone === 'warning' && <TriangleAlert className="size-5 shrink-0 text-amber-accent" />}
            {t.tone === 'info' && <Info className="size-5 shrink-0 text-primary" />}
            <p className="flex-1 text-sm font-semibold">{t.message}</p>
            {t.action && (
              <button type="button" onClick={t.action.onClick} className="text-sm font-semibold text-primary">
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  const push = useContext(Ctx);
  if (!push) throw new Error('useToast outside ToastProvider');
  return useMemo(
    () => ({
      success: (message: string, action?: Toast['action']) => push({ tone: 'success', message, action }),
      error: (message: string) => push({ tone: 'error', message }),
      info: (message: string, action?: Toast['action']) => push({ tone: 'info', message, action }),
      warning: (message: string) => push({ tone: 'warning', message }),
    }),
    [push],
  );
}
