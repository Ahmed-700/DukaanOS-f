import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, KeyRound, LogIn, Store } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { PasswordChecklist, PasswordInput, passwordIsStrong } from '../components/auth/PasswordField';
import { Button, Card, Field } from '../components/ui/primitives';
import { SkeletonBlock } from '../components/ui/SkeletonList';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { api, ApiError } from '../lib/apiClient';
import { fullDate } from '../lib/dates';
import { supabase } from '../lib/supabaseClient';
import type { SetupLinkPreview } from '../types/api';
import { t } from '../i18n';

const STATUS_COPY: Record<Exclude<SetupLinkPreview['status'], 'valid'>, { title: string; body: string; signIn?: boolean }> = {
  used: { title: t('Link already used'), body: t('You’ve already set your password with this link. Sign in with your username and password.'), signIn: true },
  revoked: { title: t('A newer link was sent'), body: t('The shop owner sent you a newer link. Open the latest one, or ask them to send it again.') },
  expired: { title: t('Link expired'), body: t('This link has expired. Ask the shop owner to send you a new one.') },
  disabled: { title: t('Access turned off'), body: t('Your access to this shop is turned off. Ask the shop owner.') },
};

/**
 * /join/:token. A cashier opens the one-time link the owner sent on WhatsApp, chooses
 * their own password, and is signed straight in to their cashier dashboard.
 */
export default function JoinPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  const q = useQuery({
    queryKey: ['setup-link', token],
    retry: false,
    queryFn: () => api<SetupLinkPreview>(`/setup/${encodeURIComponent(token)}`, { auth: false }),
  });

  const submit = async () => {
    const e = {
      password: !passwordIsStrong(password) ? 'Password does not meet all the rules below' : undefined,
      confirm: !confirm ? 'Type the password again' : confirm !== password ? 'Passwords do not match' : undefined,
    };
    setErrors(e);
    if (e.password || e.confirm) return;
    setBusy(true);
    try {
      const r = await api<{ ok: true; username: string | null; session: { access_token: string; refresh_token: string } | null }>(`/setup/${encodeURIComponent(token)}`, {
        body: { password },
        auth: false,
      });
      if (r.session) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined); // drop any other account on this device
        const { error } = await supabase.auth.setSession({ access_token: r.session.access_token, refresh_token: r.session.refresh_token });
        if (error) throw error;
        qc.clear();
        navigate('/', { replace: true });
      } else {
        navigate('/login', { replace: true });
      }
    } catch (err) {
      const ae = err as ApiError;
      if (ae.code?.startsWith('LINK_')) await q.refetch();
      setErrors({ form: ae.message });
    } finally {
      setBusy(false);
    }
  };

  const link = q.data;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center gap-3 border-b border-line px-4">
        <div className="grid size-8 place-items-center rounded-md bg-primary text-white">
          <Store className="size-4" />
        </div>
        <p className="flex-1 truncate text-lg font-semibold">{link?.shop_name ?? t('DukaanOS')}</p>
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
        {q.isLoading ? (
          <SkeletonBlock className="h-80 rounded-md" />
        ) : q.isError || !link ? (
          <Card className="animate-rise-in text-center md:p-6">
            <CircleAlert className="mx-auto mb-3 size-10 text-rose" />
            <h1 className="font-display text-2xl">{t('Link not valid')}</h1>
            <p className="mt-2 text-sm text-ink-muted">{(q.error as ApiError)?.message ?? t('Check you copied the whole link, or ask the shop owner for a new one.')}</p>
          </Card>
        ) : link.status !== 'valid' ? (
          <Card className="animate-rise-in text-center md:p-6">
            <CircleAlert className="mx-auto mb-3 size-10 text-amber-accent" />
            <h1 className="font-display text-2xl">{STATUS_COPY[link.status].title}</h1>
            <p className="mt-2 text-sm text-ink-muted">{STATUS_COPY[link.status].body}</p>
            {STATUS_COPY[link.status].signIn && (
              <Link to="/login" className="mt-5 block">
                <Button block size="lg" icon={<LogIn className="size-5" />}>
                  {t('Go to sign in')}
                </Button>
              </Link>
            )}
          </Card>
        ) : (
          <Card className="animate-rise-in md:p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">{t('Welcome')}{link.display_name ? `, ${link.display_name}` : ''}</p>
            <h1 className="mt-1 font-display text-2xl leading-tight">
              {t('Join')}{' '}<span className="text-primary">{link.shop_name}</span>{' '}{t('as cashier')}
            </h1>
            <div className="mt-4 rounded-md bg-muted p-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-ink-muted">{t('Your username')}</span>
                <b className="num">{link.username}</b>
              </div>
              <p className="mt-1 text-xs text-ink-muted">{t('Remember it: you’ll sign in with this username and the password you choose now.')}</p>
            </div>
            <form
              noValidate
              className="mt-5 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <div>
                <Field label={t('Choose your password')} error={errors.password} htmlFor="join-pw">
                  <PasswordInput id="join-pw" autoFocus autoComplete="new-password" value={password} invalid={!!errors.password} onChange={(e) => setPassword(e.target.value)} />
                </Field>
                <PasswordChecklist password={password} />
              </div>
              <Field label={t('Type it again')} error={errors.confirm} htmlFor="join-pw2">
                <PasswordInput id="join-pw2" autoComplete="new-password" value={confirm} invalid={!!errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
              </Field>
              {errors.form && (
                <p role="alert" className="rounded bg-rose-tint p-3 text-sm font-semibold text-on-rose-tint">
                  {errors.form}
                </p>
              )}
              <Button type="submit" block size="lg" loading={busy} icon={<KeyRound className="size-5" />}>
                {t('Set password & start')}
              </Button>
              <p className="text-center text-xs text-ink-muted">{t('This link works once and expires on')}{' '}{fullDate(link.expires_at)}.</p>
            </form>
          </Card>
        )}
      </main>
    </div>
  );
}
