import { CircleAlert, Loader2, Store } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, Card } from '../components/ui/primitives';
import { useAuth } from '../hooks/useAuth';
import { initialAuthUrlParams } from '../lib/supabaseClient';
import { t } from '../i18n';

const MESSAGES: Record<string, string> = {
  otp_expired: t('This link has expired or was already used. Links work once and expire after 1 hour.'),
  access_denied: t('This link is no longer valid. Request a new one.'),
  email_not_confirmed: t('Your email is not confirmed yet. Open the latest email we sent you.'),
};

/**
 * Landing page for the link in the confirmation / sign-in email. Supabase reads the tokens
 * from the URL on load (detectSessionInUrl); we just wait for the session and route on:
 * new owners go to shop setup, existing ones to the dashboard (ProtectedRoute decides).
 */
export default function AuthCallbackPage() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(() => {
    const code = initialAuthUrlParams.get('error_code') ?? initialAuthUrlParams.get('error');
    if (!code) return null;
    return MESSAGES[code] ?? initialAuthUrlParams.get('error_description')?.replace(/\+/g, ' ') ?? 'We couldn’t sign you in with this link.';
  });

  useEffect(() => {
    if (session) navigate('/', { replace: true });
  }, [session, navigate]);

  useEffect(() => {
    if (error || session || loading) return;
    const timer = setTimeout(() => setError(t('We couldn’t sign you in with this link. Request a new one and open the newest email.')), 10_000);
    return () => clearTimeout(timer);
  }, [error, session, loading]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center gap-3 border-b border-line px-4">
        <div className="grid size-8 place-items-center rounded-md bg-primary text-white">
          <Store className="size-4" />
        </div>
        <p className="text-lg font-semibold">{t('DukaanOS')}</p>
      </header>
      <main className="mx-auto grid w-full max-w-md flex-1 place-items-center px-4">
        {error ? (
          <Card className="animate-rise-in w-full text-center md:p-6">
            <CircleAlert className="mx-auto mb-3 size-10 text-rose" />
            <h1 className="font-display text-2xl">{t('Link didn’t work')}</h1>
            <p className="mt-2 text-sm text-ink-muted">{error}</p>
            <Link to="/login" className="mt-5 block">
              <Button block size="lg">
                {t('Get a new link')}
              </Button>
            </Link>
          </Card>
        ) : (
          <div className="text-center" role="status">
            <Loader2 className="mx-auto mb-3 size-8 animate-spin text-primary" />
            <p className="font-semibold">{t('Verifying your email…')}</p>
          </div>
        )}
      </main>
    </div>
  );
}
