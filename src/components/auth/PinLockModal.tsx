import { useQueryClient } from '@tanstack/react-query';
import { Check, Delete, Lock, ShieldCheck } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useShop } from '../../hooks/useShopData';
import { api, ApiError, currentElevation, setElevation } from '../../lib/apiClient';
import { BottomSheet } from '../ui/BottomSheet';
import { t } from '../../i18n';

/* -------------------------------------------------------------------------------------
 * Offline verifier for the COUNTER LOCK only. After a successful server PIN check we keep
 * a PBKDF2 hash so a locked counter can be unlocked without signal. Elevation for
 * sensitive actions (cost, refunds, bank edits, exports, day close) is ALWAYS server-side.
 * ----------------------------------------------------------------------------------- */
const VERIFIER_KEY = 'dukaanos-pin-verifier';
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));
async function derive(pin: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: 150_000 }, key, 256);
}
async function saveVerifier(pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  localStorage.setItem(VERIFIER_KEY, JSON.stringify({ s: b64(salt), h: b64(await derive(pin, salt)) }));
}
async function checkVerifier(pin: string) {
  const raw = localStorage.getItem(VERIFIER_KEY);
  if (!raw) return false;
  const { s, h } = JSON.parse(raw) as { s: string; h: string };
  const salt = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  return b64(await derive(pin, salt)) === h;
}

/* ------------------------------------------------------------------------- context */
interface PinRequest {
  title: string;
  subtitle?: string;
  submit: (pin: string) => Promise<void>;
  resolve: (ok: boolean) => void;
  mode: 'verify' | 'setup';
}

interface ElevationApi {
  /** Ensure a fresh server elevation token (prompts for PIN if needed). */
  elevate: (reason: string) => Promise<boolean>;
  /** Run fn with elevation; retries once if the token expired mid-flight. */
  withElevation: <T>(reason: string, fn: () => Promise<T>) => Promise<T | null>;
  /** Owner approval for an over-limit credit sale; returns an override token or null. */
  creditOverride: (customerId: string, overByMinor: number, customerName: string) => Promise<string | null>;
  lockCounter: () => void;
  locked: boolean;
}

const Ctx = createContext<ElevationApi | null>(null);
const IDLE_ELEVATION_MS = 2 * 60_000;
const IDLE_LOCK_MS = 10 * 60_000;
const BACKGROUND_LOCK_MS = 2 * 60_000;

export function ElevationProvider({ children }: { children: ReactNode }) {
  const { hasPin: pinExists, features } = useShop();
  const pinOn = features.pin;
  // Auto-lock only applies when the owner has PIN protection switched on.
  const hasPin = pinExists && pinOn;
  const qc = useQueryClient();
  const [request, setRequest] = useState<PinRequest | null>(null);
  const [locked, setLocked] = useState(false);
  const lastActivity = useRef(Date.now());
  const hiddenAt = useRef<number | null>(null);

  // Auto-expire elevation on idle/background; auto-engage counter lock (if a PIN exists).
  useEffect(() => {
    const touch = () => (lastActivity.current = Date.now());
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        setElevation(null);
      } else if (hiddenAt.current && hasPin && Date.now() - hiddenAt.current > BACKGROUND_LOCK_MS) {
        setLocked(true);
      }
    };
    const tick = setInterval(() => {
      const idle = Date.now() - lastActivity.current;
      if (idle > IDLE_ELEVATION_MS) setElevation(null);
      if (idle > IDLE_LOCK_MS && hasPin) setLocked(true);
    }, 15_000);
    ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, touch, { passive: true }));
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(tick);
      ['pointerdown', 'keydown'].forEach((ev) => window.removeEventListener(ev, touch));
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [hasPin]);

  const ask = useCallback(
    (r: Omit<PinRequest, 'resolve'>) => new Promise<boolean>((resolve) => setRequest({ ...r, resolve })),
    [],
  );

  const verifyOwnPin = useCallback(async (pin: string) => {
    const r = await api<{ token: string; expiresAt: string }>('/pin/verify', { body: { pin } });
    setElevation(r.token, r.expiresAt);
    void saveVerifier(pin);
  }, []);

  const elevate = useCallback(
    async (reason: string) => {
      if (!pinOn) return true; // PIN protection is off (Settings → Features): the server agrees
      if (currentElevation()) return true;
      if (!pinExists) {
        return ask({
          mode: 'setup',
          title: t('Create a counter PIN'),
          subtitle: t('A PIN protects {a} and other owner actions.', { a: reason.toLowerCase() }),
          submit: async (pin) => {
            await api('/pin', { body: { pin } });
            await qc.invalidateQueries({ queryKey: ['me'] });
            await verifyOwnPin(pin);
          },
        });
      }
      return ask({ mode: 'verify', title: t('Enter PIN'), subtitle: reason, submit: verifyOwnPin });
    },
    [ask, pinOn, pinExists, qc, verifyOwnPin],
  );

  const withElevation = useCallback(
    async <T,>(reason: string, fn: () => Promise<T>) => {
      if (!(await elevate(reason))) return null;
      try {
        return await fn();
      } catch (e) {
        if (e instanceof ApiError && e.code === 'PIN_REQUIRED') {
          setElevation(null);
          if (!pinOn) {
            // Our copy of the shop settings is stale: PIN was switched on elsewhere.
            await qc.invalidateQueries({ queryKey: ['me'] });
            throw e;
          }
          if (!(await elevate(reason))) return null;
          return fn();
        }
        throw e;
      }
    },
    [elevate, pinOn, qc],
  );

  const creditOverride = useCallback(
    async (customerId: string, overByMinor: number, customerName: string) => {
      let token: string | null = null;
      const ok = await ask({
        mode: 'verify',
        title: t('Owner approval'),
        subtitle: t('Allow {a} to go over their credit limit', { a: customerName }),
        submit: async (pin) => {
          const r = await api<{ token: string }>('/pin/credit-override', {
            body: { customer_id: customerId, over_by: (overByMinor / 100).toFixed(2), owner_pin: pin },
          });
          token = r.token;
        },
      });
      return ok ? token : null;
    },
    [ask],
  );

  const lockCounter = useCallback(() => {
    setElevation(null);
    if (hasPin) setLocked(true);
  }, [hasPin]);

  const value = useMemo(
    () => ({ elevate, withElevation, creditOverride, lockCounter, locked }),
    [elevate, withElevation, creditOverride, lockCounter, locked],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {request && (
        <PinSheet
          request={request}
          onDone={(ok) => {
            request.resolve(ok);
            setRequest(null);
          }}
        />
      )}
      {locked && (
        <CounterLockOverlay
          onUnlock={async (pin) => {
            if (navigator.onLine) {
              try {
                await verifyOwnPin(pin);
              } catch (e) {
                // Network hiccup: fall back to the offline verifier.
                if (!(e instanceof ApiError && e.isNetwork) || !(await checkVerifier(pin))) throw e;
              }
            } else if (!(await checkVerifier(pin))) {
              throw new ApiError(403, 'PIN_INVALID', 'Wrong PIN');
            }
            lastActivity.current = Date.now();
            hiddenAt.current = null;
            setLocked(false);
          }}
        />
      )}
    </Ctx.Provider>
  );
}

export function useElevation() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useElevation outside ElevationProvider');
  return ctx;
}

/* ------------------------------------------------------------------------- keypad */
function PinPad({
  onSubmit,
  busy,
  error,
  confirmLabel = 'Confirm',
}: {
  onSubmit: (pin: string) => void;
  busy: boolean;
  error: string | null;
  confirmLabel?: string;
}) {
  const [pin, setPin] = useState('');
  useEffect(() => {
    if (error) setPin('');
  }, [error]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < 6 ? p + e.key : p));
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
      else if (e.key === 'Enter' && pin.length >= 4) onSubmit(pin);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pin, onSubmit]);

  const press = (d: string) => setPin((p) => (p.length < 6 ? p + d : p));
  return (
    <div className="mx-auto w-full max-w-xs">
      <div className="mb-2 flex h-6 justify-center gap-3" aria-label={t('{a} digits entered', { a: pin.length })} role="status">
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
          <span key={i} className={`size-3.5 rounded-full border-2 ${i < pin.length ? 'border-primary bg-primary' : 'border-outline'}`} />
        ))}
      </div>
      <p role="alert" className="mb-3 min-h-5 text-center text-sm font-semibold text-rose">
        {error}
      </p>
      <div className="grid grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => press(d)}
            className="pressable num h-16 rounded-md border border-line bg-card text-2xl font-semibold hover:bg-muted"
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          aria-label={t('Delete digit')}
          onClick={() => setPin((p) => p.slice(0, -1))}
          className="pressable grid h-16 place-items-center rounded-md text-ink-muted hover:bg-muted"
        >
          <Delete className="size-6" />
        </button>
        <button
          type="button"
          onClick={() => press('0')}
          className="pressable num h-16 rounded-md border border-line bg-card text-2xl font-semibold hover:bg-muted"
        >
          0
        </button>
        <button
          type="button"
          aria-label={confirmLabel}
          disabled={pin.length < 4 || busy}
          onClick={() => onSubmit(pin)}
          className="pressable grid h-16 place-items-center rounded-md bg-primary text-white"
        >
          <Check className="size-7" />
        </button>
      </div>
    </div>
  );
}

function PinSheet({ request, onDone }: { request: PinRequest; onDone: (ok: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [firstPin, setFirstPin] = useState<string | null>(null);

  const submit = async (pin: string) => {
    if (request.mode === 'setup' && !firstPin) {
      setFirstPin(pin);
      setError(null);
      return;
    }
    if (request.mode === 'setup' && firstPin !== pin) {
      setFirstPin(null);
      setError(t('PINs didn\'t match. Start again'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await request.submit(pin);
      onDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not verify PIN');
      if (request.mode === 'setup') setFirstPin(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open
      onClose={() => onDone(false)}
      size="sm"
      title={
        <span className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-primary" /> {request.title}
        </span>
      }
    >
      <p className="mb-4 text-center text-sm text-ink-muted">
        {request.mode === 'setup' ? (firstPin ? t('Enter the same PIN again to confirm') : request.subtitle) : request.subtitle}
      </p>
      <PinPad key={firstPin ? 'confirm' : 'first'} onSubmit={submit} busy={busy} error={error} />
    </BottomSheet>
  );
}

function CounterLockOverlay({ onUnlock }: { onUnlock: (pin: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return createPortal(
    <div className="animate-fade-in fixed inset-0 z-[70] flex flex-col items-center justify-center bg-surface px-6" role="dialog" aria-modal="true" aria-label={t('Counter locked')}>
      <div className="mb-6 grid size-14 place-items-center rounded-full bg-primary-tint text-on-primary-tint">
        <Lock className="size-7" />
      </div>
      <h1 className="font-display text-2xl">{t('Counter locked')}</h1>
      <p className="mb-6 mt-1 text-sm text-ink-muted">{t('Enter your PIN to continue')}</p>
      <PinPad
        busy={busy}
        error={error}
        confirmLabel={t('Unlock')}
        onSubmit={async (pin) => {
          setBusy(true);
          setError(null);
          try {
            await onUnlock(pin);
          } catch (e) {
            setError(e instanceof ApiError ? e.message : 'Wrong PIN');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>,
    document.body,
  );
}
