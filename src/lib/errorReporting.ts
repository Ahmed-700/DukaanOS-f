/**
 * Lightweight crash reporting: errors are sent to our own API (/api/client-errors), which
 * writes them to the server logs (Vercel → Logs). No third-party tracker, no personal data:
 * only the message, a trimmed stack, the page path and the app version.
 */
const BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '');
const RELEASE = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? 'dev';
const seen = new Set<string>();
let sentThisSession = 0;

export function reportError(err: unknown, context?: string) {
  try {
    const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : JSON.stringify(err));
    const key = `${e.message}|${(e.stack ?? '').split('\n')[1] ?? ''}`;
    if (seen.has(key) || sentThisSession >= 10) return; // dedupe + cap per session
    seen.add(key);
    sentThisSession++;
    if (import.meta.env.DEV) console.error('[reported]', context ?? '', e);
    const body = JSON.stringify({
      message: e.message.slice(0, 500),
      stack: (e.stack ?? '').split('\n').slice(0, 15).join('\n').slice(0, 4000),
      // Path only: query strings and /r/<token> and /join/<token> links are stripped.
      path: location.pathname.replace(/^\/(r|join)\/[^/]+/, '/$1/:token').slice(0, 200),
      context: context?.slice(0, 100) ?? null,
      release: RELEASE,
    });
    const url = `${BASE}/api/client-errors`;
    // text/plain keeps this a "simple" cross-origin request (no CORS preflight), which is
    // what sendBeacon requires; the server parses the JSON itself.
    if (navigator.sendBeacon?.(url, new Blob([body], { type: 'text/plain;charset=UTF-8' }))) return;
    void fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body, keepalive: true }).catch(() => undefined);
  } catch {
    /* never let reporting itself crash the app */
  }
}

const RELOAD_KEY = 'dukaanos-chunk-reload';

/**
 * After a new deploy, an open tab may ask for a page file that no longer exists
 * ("Failed to fetch dynamically imported module"). Reload once to pick up the new version
 * instead of showing an error.
 */
export function isChunkLoadError(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  return /dynamically imported module|Importing a module script failed|Loading chunk .* failed|error loading dynamically/i.test(msg);
}

export function reloadOnceForNewVersion(): boolean {
  const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
  if (Date.now() - last < 30_000) return false; // already tried: show the error screen instead
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  location.reload();
  return true;
}

export function installGlobalErrorHandlers() {
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadOnceForNewVersion()) event.preventDefault();
  });
  window.addEventListener('error', (e) => {
    if (e.error) reportError(e.error, 'window.onerror');
  });
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason;
    // Network/offline failures are expected in a shop app; don't report them.
    if (reason && typeof reason === 'object' && 'status' in reason && (reason as { status: number }).status === 0) return;
    if (isChunkLoadError(reason) && reloadOnceForNewVersion()) return;
    reportError(reason, 'unhandledrejection');
  });
}
