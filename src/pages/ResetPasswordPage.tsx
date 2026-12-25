import { CircleAlert, KeyRound, Loader2, Store } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PasswordChecklist, PasswordInput, passwordIsStrong } from '../components/auth/PasswordField';
import { Button, Card, Field } from '../components/ui/primitives';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../hooks/useAuth';
import { initialAuthUrlParams, supabase } from '../lib/supabaseClient';
import { t } from '../i18n';

/**
 * Opened from the "Reset password" email. Supabase signs the user in with a short-lived
 * recovery session from the link; they then choose a new password here.
 */
export default function ResetPasswordPage() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(() =>
    initialAuthUrlParams.get('error_code') || initialAuthUrlParams.get('error')
      ? 'This reset link has expired or was already used. Request a new one.'
      : null,
  );

  useEffect(() => {
    if (linkError || session || loading) return;
    const t = setTimeout(() => setLinkError('This reset link is invalid or has expired. Request a new one.'), 10_000);
    return () => clearTimeout(t);
  }, [linkError, session, loading]);

  const save = async () => {
    const errs = {
      password: !passwordIsStrong(password) ? 'Password does not meet all the rules below' : undefined,
      confirm: !confirm ? 'Re-enter your new password' : confirm !== password ? 'Passwords do not match' : undefined,
    };
    setErrors(errs);
    if (errs.password || errs.confirm) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        if (error.code === 'same_password') return setErrors({ password: 'Your new password must be different from the old one.' });
        if (error.code === 'weak_password') return setErrors({ password: 'Password is too weak. Follow all the rules below.' });
        throw error;
      }
      toast.success(t('Password updated. You’re signed in'));
      navigate('/', { replace: true });
    } catch (e) {
      setErrors({ form: (e as Error).message || 'Could not update password. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center gap-3 border-b border-line px-4">
        <div className="grid size-8 place-items-center rounded-md bg-primary text-white">
          <Store className="size-4" />
        </div>
        <p className="text-lg font-semibold">{t('DukaanOS')}</p>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
        {linkError ? (
          <Card className="animate-rise-in text-center md:p-6">
            <CircleAlert className="mx-auto mb-3 size-10 text-rose" />
            <h1 className="font-display text-2xl">{t('Link didn’t work')}</h1>
            <p className="mt-2 text-sm text-ink-muted">{linkError}</p>
            <Link to="/login" className="mt-5 block">
              <Button block size="lg">
                {t('Back to sign in')}
              </Button>
            </Link>
          </Card>
        ) : !session ? (
          <div className="mt-24 text-center" role="status">
            <Loader2 className="mx-auto mb-3 size-8 animate-spin text-primary" />
            <p className="font-semibold">{t('Checking your reset link…')}</p>
          </div>
        ) : (
          <Card className="animate-rise-in md:p-6">
            <h1 className="font-display text-2xl">{t('Choose a new password')}</h1>
            <p className="mt-1 text-sm text-ink-muted">{t('For')}{' '}{session.user.email}</p>
            <form
              noValidate
              className="mt-5 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <div>
                <Field label={t('New password')} error={errors.password} htmlFor="np">
                  <PasswordInput id="np" autoFocus autoComplete="new-password" value={password} invalid={!!errors.password} onChange={(e) => setPassword(e.target.value)} />
                </Field>
                <PasswordChecklist password={password} />
              </div>
              <Field label={t('Confirm new password')} error={errors.confirm} htmlFor="np2">
                <PasswordInput id="np2" autoComplete="new-password" value={confirm} invalid={!!errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
              </Field>
              {errors.form && <p className="rounded bg-rose-tint p-3 text-sm font-semibold text-on-rose-tint">{errors.form}</p>}
              <Button type="submit" block size="lg" loading={busy} icon={<KeyRound className="size-5" />}>
                {t('Update password')}
              </Button>
            </form>
          </Card>
        )}
      </main>
    </div>
  );
}
