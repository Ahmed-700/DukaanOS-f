import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

export const supabaseConfigured = Boolean(url && key);

/**
 * Snapshot of the URL's auth params (#access_token… or #error_code=otp_expired…) taken
 * before supabase-js consumes and clears them, so /auth/callback can explain failures.
 */
export const initialAuthUrlParams = new URLSearchParams(
  typeof window === 'undefined' ? '' : `${window.location.search.slice(1)}&${window.location.hash.slice(1)}`,
);

/**
 * Used for Auth only. All data goes through our API; the `app` schema isn't exposed to the
 * Data API, so this publishable key can't read tenant tables directly.
 */
export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'missing-key', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'dukaanos-auth',
    // Implicit flow: the email link works even if it opens in a different browser than the
    // one that requested it (e.g. Gmail's in-app browser), which PKCE links can't do.
    flowType: 'implicit',
  },
});

export async function accessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Where Supabase sends people after they click the link in their email. */
export const authRedirectUrl = () => `${window.location.origin}/auth/callback`;
