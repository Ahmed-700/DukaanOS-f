import { Home, RefreshCw, TriangleAlert } from 'lucide-react';
import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { isChunkLoadError, reloadOnceForNewVersion, reportError } from '../lib/errorReporting';
import { t } from '../i18n';

/**
 * Friendly replacement for a blank white page. Plain markup only (no context hooks), so it
 * still renders when the providers above it are what crashed.
 */
export function ErrorScreen({ title, message }: { title?: string; message?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-surface px-4 text-ink">
      <div className="w-full max-w-md rounded-md border border-line bg-card p-6 text-center">
        <TriangleAlert className="mx-auto mb-3 size-10 text-amber-accent" />
        <h1 className="font-display text-2xl">{title ?? t('Something went wrong')}</h1>
        <p className="mt-2 text-sm text-ink-muted">
          {message ?? t('This screen hit an unexpected problem. Your sales and khata are safe: anything not yet synced is still saved on this phone.')}
        </p>
        <div className="mt-5 grid gap-2">
          <button
            type="button"
            onClick={() => location.reload()}
            className="pressable flex h-12 items-center justify-center gap-2 rounded bg-primary font-semibold text-white"
          >
            <RefreshCw className="size-4" />{' '}{t('Reload')}
          </button>
          <button
            type="button"
            onClick={() => location.assign('/')}
            className="pressable flex h-12 items-center justify-center gap-2 rounded bg-muted font-semibold"
          >
            <Home className="size-4" />{' '}{t('Go to home')}
          </button>
        </div>
        <p className="mt-4 text-xs text-ink-muted">{t('The problem was reported automatically.')}</p>
      </div>
    </div>
  );
}

/** Catches render errors anywhere below it (outermost safety net). */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    if (isChunkLoadError(error) && reloadOnceForNewVersion()) return;
    reportError(error, `boundary${info.componentStack ? `:${info.componentStack.split('\n')[1]?.trim() ?? ''}` : ''}`);
  }
  render() {
    return this.state.failed ? <ErrorScreen /> : this.props.children;
  }
}

/** Router-level error element: crashes inside a page, loader errors, unknown routes. */
export function RouteErrorScreen() {
  const error = useRouteError();
  useEffect(() => {
    if (isRouteErrorResponse(error) && error.status === 404) return;
    if (isChunkLoadError(error) && reloadOnceForNewVersion()) return;
    reportError(error, 'route');
  }, [error]);
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <ErrorScreen title={t('Page not found')} message="This page doesn’t exist. It may have moved." />;
  }
  if (isChunkLoadError(error)) {
    return <ErrorScreen title={t('DukaanOS was updated')} message="A new version is available. Reload to continue." />;
  }
  return <ErrorScreen />;
}
