import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorScreen';
import { installGlobalErrorHandlers } from './lib/errorReporting';
import { ConfirmProvider } from './components/ui/ConfirmDialog';
import { ToastProvider } from './components/ui/Toast';
import { startSyncEngine } from './db/syncEngine';
import { AuthProvider } from './hooks/useAuth';
import { ApiError } from './lib/apiClient';
import { supabase } from './lib/supabaseClient';
import { cacheBuster, PERSIST_MAX_AGE, queryPersister, shouldPersistQuery } from './lib/queryPersist';
import { applyDisplayPrefs } from './lib/displayPrefs';
import { applyLocale } from './i18n';
import { prefetchRoutesWhenIdle } from './lib/routePrefetch';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: PERSIST_MAX_AGE, // must be >= persister maxAge or restored data is dropped
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      refetchOnWindowFocus: true,
      networkMode: 'always', // our queryFns fall back to IndexedDB when offline
    },
    mutations: { networkMode: 'always' },
  },
});

// Start flushing the offline outbox once there's a session.
void supabase.auth.getSession().then(({ data }) => {
  if (data.session) startSyncEngine();
});
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_IN') startSyncEngine();
});

installGlobalErrorHandlers();
applyDisplayPrefs();
applyLocale();
prefetchRoutesWhenIdle();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: queryPersister,
        maxAge: PERSIST_MAX_AGE,
        buster: cacheBuster(),
        dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
      }}
    >
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </PersistQueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);
