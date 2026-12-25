import { useQueryClient } from '@tanstack/react-query';
import { KeyRound, LogOut, Store } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { PasswordChecklist, PasswordInput, passwordIsStrong } from '../components/auth/PasswordField';
import { Button, Card, Field } from '../components/ui/primitives';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../hooks/useAuth';
import { useMe } from '../hooks/useShopData';
import { api, ApiError } from '../lib/apiClient';
import { t } from '../i18n';

/**
 * First sign-in for an owner-created account: the owner knows (and may have shared) the
 * starting password, so the cashier must pick their own before anything else opens.
 */
export default function SetPasswordPage() {
  const { data: me } = useMe();
  const { signOut } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const e = {
      password: !passwordIsStrong(password) ? 'Password does not meet all the rules below' : undefined,
      confirm: !confirm ? 'Type the password again' : confirm !== password ? 'Passwords do not match' : undefined,
    };
    setErrors(e);
    if (e.password || e.confirm) return;
    setBusy(true);
    try {
      await api('/me/password', { body: { password } });
      await qc.invalidateQueries({ queryKey: ['me'] });
      toast.success(t('Password saved. Welcome!'));
      navigate('/', { replace: true });
    } catch (err) {
      setErrors({ form: (err as ApiError).message });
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
        <p className="flex-1 truncate text-lg font-semibold">{me?.shop?.name ?? t('DukaanOS')}</p>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
        <Card className="animate-rise-in md:p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">{t('Welcome')}{me?.membership?.display_name ? `, ${me.membership.display_name}` : ''}</p>
          <h1 className="mt-1 font-display text-2xl">{t('Set your own password')}</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {t('Your shop owner created your account')}
            {me?.user.username ? (
              <>
                {' '}
                (<b className="num">@{me.user.username}</b>)
              </>
            ) : null}
            {t('. Choose a password only you know. You’ll use it to sign in from now on.')}
          </p>
          <form
            noValidate
            className="mt-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div>
              <Field label={t('New password')} error={errors.password} htmlFor="sp-new">
                <PasswordInput id="sp-new" autoFocus autoComplete="new-password" value={password} invalid={!!errors.password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
              <PasswordChecklist password={password} />
            </div>
            <Field label={t('Confirm new password')} error={errors.confirm} htmlFor="sp-confirm">
              <PasswordInput id="sp-confirm" autoComplete="new-password" value={confirm} invalid={!!errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
            </Field>
            {errors.form && <p className="rounded bg-rose-tint p-3 text-sm font-semibold text-on-rose-tint">{errors.form}</p>}
            <Button type="submit" block size="lg" loading={busy} icon={<KeyRound className="size-5" />}>
              {t('Save password & continue')}
            </Button>
          </form>
        </Card>
        <button type="button" onClick={() => void signOut()} className="mx-auto mt-4 flex items-center gap-1.5 text-sm font-semibold text-ink-muted">
          <LogOut className="size-4" />{' '}{t('Sign out')}
        </button>
      </main>
    </div>
  );
}
