import { ArrowLeft, KeyRound, LogIn, Mail, MailCheck, RefreshCw, Store, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { PasswordChecklist, PasswordInput, passwordIsStrong } from '../components/auth/PasswordField';
import { Button, Card, Field, Input } from '../components/ui/primitives';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { useAuth } from '../hooks/useAuth';
import { api, ApiError } from '../lib/apiClient';
import { authRedirectUrl, supabase, supabaseConfigured } from '../lib/supabaseClient';
import { emailSchema, personNameSchema, suggestEmail, usernameSchema } from '../lib/validators';
import { LanguagePicker } from '../components/ui/LanguagePicker';
import { t } from '../i18n';

type Tab = 'signin' | 'signup';
type View = 'form' | 'forgot' | 'verify' | 'sent';
type SentKind = 'signup' | 'verify' | 'reset';
interface Errors {
  name?: string;
  email?: string;
  password?: string;
  form?: string;
}
type Hint = { text: string; label: string; onClick: () => void } | null;

const resetRedirectUrl = () => `${window.location.origin}/auth/reset`;

/** Supabase / network failures → plain, actionable messages. */
function friendly(err: unknown): string {
  if (err instanceof ApiError) return err.isNetwork ? "Can't reach the server. Check your internet connection and try again." : err.message;
  const e = err as { status?: number; code?: string; message?: string };
  const msg = (e.message ?? '').toLowerCase();
  if (e.status === 429 || msg.includes('rate limit') || e.code?.includes('rate_limit')) return 'Too many attempts. Please wait a minute, then try again.';
  if (e.code === 'weak_password' || msg.includes('password should')) return 'Password is too weak. Follow all the rules below the password box.';
  if (e.code === 'email_address_invalid' || (msg.includes('invalid') && msg.includes('email'))) return 'This email address is not accepted. Please check it.';
  if (msg.includes('fetch') || msg.includes('network')) return "Can't reach the server. Check your internet connection and try again.";
  return e.message || 'Something went wrong. Please try again.';
}

async function emailStatus(email: string): Promise<{ exists: boolean; confirmed: boolean } | null> {
  try {
    return await api('/auth/email-status', { body: { email }, auth: false });
  } catch (e) {
    if (e instanceof ApiError && e.code === 'RATE_LIMITED') throw e;
    return null; // server unreachable: fall back to Supabase's own errors
  }
}

export default function LoginPage() {
  const { session } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const [tab, setTab] = useState<Tab>(params.get('mode') === 'signup' ? 'signup' : 'signin');
  const [view, setView] = useState<View>('form');
  const [sent, setSent] = useState<{ kind: SentKind; email: string } | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<Hint>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (session) return <Navigate to={from} replace />;

  const nameError = (v: string) => personNameSchema.safeParse(v).error?.issues[0]?.message;
  const emailError = (v: string) => emailSchema.safeParse(v).error?.issues[0]?.message;
  /** Sign-in accepts an email (has "@") or a username (cashier accounts, optional for owners). */
  const isUsername = (v: string) => !v.includes('@');
  const identifierError = (v: string) => {
    if (!v.trim()) return 'Enter your email or username';
    return isUsername(v) ? usernameSchema.safeParse(v).error?.issues[0]?.message : emailError(v);
  };
  const passwordError = (v: string, strict: boolean) =>
    !v ? 'Enter your password' : strict && !passwordIsStrong(v) ? 'Password does not meet all the rules below' : undefined;

  const reset = (next: Partial<{ tab: Tab; view: View }>) => {
    if (next.tab) setTab(next.tab);
    setView(next.view ?? 'form');
    setErrors({});
    setHint(null);
    setTouched({});
    setPassword('');
  };

  const showSent = (kind: SentKind, to: string) => {
    setSent({ kind, email: to });
    setView('sent');
    setCooldown(60);
  };

  const resendVerification = async (to: string) => {
    const { error } = await supabase.auth.resend({ type: 'signup', email: to, options: { emailRedirectTo: authRedirectUrl() } });
    if (error) throw error;
    showSent('verify', to);
  };

  // ---------------------------------------------------------------- create account
  const signUp = async () => {
    const errs: Errors = { name: nameError(name), email: emailError(email), password: passwordError(password, true) };
    setTouched({ name: true, email: true, password: true });
    setErrors(errs);
    if (errs.name || errs.email || errs.password) return;
    const cleanEmail = emailSchema.parse(email);
    setBusy(true);
    try {
      const status = await emailStatus(cleanEmail);
      if (status?.exists && status.confirmed) {
        setErrors({ email: 'An account with this email already exists.' });
        setHint({ text: t('Sign in with your password instead.'), label: t('Sign in'), onClick: () => reset({ tab: 'signin' }) });
        return;
      }
      if (status?.exists && !status.confirmed) {
        setErrors({ email: 'This email is registered but not verified yet.' });
        setHint({ text: t('We can send the verification email again.'), label: t('Resend email'), onClick: () => void resendVerification(cleanEmail).catch((e) => setErrors({ form: friendly(e) })) });
        return;
      }
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: { emailRedirectTo: authRedirectUrl(), data: { full_name: personNameSchema.parse(name) } },
      });
      if (error) throw error;
      // Supabase returns a user with no identities for an already-registered email.
      if (data.user && data.user.identities?.length === 0) {
        setErrors({ email: 'An account with this email already exists.' });
        setHint({ text: t('Sign in with your password instead.'), label: t('Sign in'), onClick: () => reset({ tab: 'signin' }) });
        return;
      }
      if (data.session) return; // email confirmation disabled in Supabase → already signed in
      showSent('signup', cleanEmail);
    } catch (e) {
      setErrors({ form: friendly(e) });
    } finally {
      setBusy(false);
    }
  };

  // ---------------------------------------------------------------- sign in
  const signIn = async () => {
    const errs: Errors = { email: identifierError(email), password: passwordError(password, false) };
    setTouched({ email: true, password: true });
    setErrors(errs);
    if (errs.email || errs.password) return;
    if (isUsername(email)) return signInWithUsername(usernameSchema.parse(email));
    const cleanEmail = emailSchema.parse(email);
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      if (!error) return; // AuthProvider picks up the session → redirect
      if (error.code === 'email_not_confirmed') {
        setErrors({ form: 'Please verify your email first. Open the link we emailed you.' });
        setHint({ text: t('Can’t find it?'), label: t('Resend email'), onClick: () => void resendVerification(cleanEmail).catch((e) => setErrors({ form: friendly(e) })) });
        return;
      }
      if (error.code === 'invalid_credentials' || error.message.toLowerCase().includes('invalid login')) {
        const status = await emailStatus(cleanEmail);
        if (status && !status.exists) {
          setErrors({ email: 'No account found with this email.' });
          setHint({ text: t('New to DukaanOS?'), label: t('Create account'), onClick: () => reset({ tab: 'signup' }) });
        } else {
          setErrors({ password: 'Incorrect password. Try again or reset it.' });
          setHint({ text: t('Forgot your password?'), label: t('Reset password'), onClick: () => reset({ view: 'forgot' }) });
        }
        return;
      }
      throw error;
    } catch (e) {
      setErrors({ form: friendly(e) });
    } finally {
      setBusy(false);
    }
  };

  /** Username accounts sign in through our API, which returns a normal Supabase session. */
  const signInWithUsername = async (name: string) => {
    setBusy(true);
    try {
      const s = await api<{ access_token: string; refresh_token: string }>('/auth/username-login', { body: { username: name, password }, auth: false });
      const { error } = await supabase.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token });
      if (error) throw error; // AuthProvider picks up the session and redirects
    } catch (e) {
      const ae = e as ApiError;
      if (ae.code === 'USERNAME_NOT_FOUND') {
        setErrors({ email: 'No account with this username. Check the spelling, or ask your shop owner.' });
      } else if (ae.code === 'INVALID_PASSWORD') {
        setErrors({ password: 'Incorrect password. Try again.' });
        setHint({ text: t('Forgot it? Your shop owner can set a new password for you from Team.'), label: t('OK'), onClick: () => setHint(null) });
      } else if (ae.code === 'MEMBER_DISABLED') {
        setErrors({ form: 'This account was turned off by the shop owner. Ask them to turn it back on.' });
      } else {
        setErrors({ form: friendly(e) });
      }
    } finally {
      setBusy(false);
    }
  };

  // ---------------------------------------------------------------- forgot / verify
  const sendReset = async () => {
    const err = emailError(email);
    setTouched({ email: true });
    setErrors({ email: err });
    if (err) return;
    const cleanEmail = emailSchema.parse(email);
    setBusy(true);
    try {
      const status = await emailStatus(cleanEmail);
      if (status && !status.exists) {
        setErrors({ email: 'No account found with this email.' });
        setHint({ text: t('New to DukaanOS?'), label: t('Create account'), onClick: () => reset({ tab: 'signup' }) });
        return;
      }
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo: resetRedirectUrl() });
      if (error) throw error;
      showSent('reset', cleanEmail);
    } catch (e) {
      setErrors({ form: friendly(e) });
    } finally {
      setBusy(false);
    }
  };

  const sendVerify = async () => {
    const err = emailError(email);
    setTouched({ email: true });
    setErrors({ email: err });
    if (err) return;
    const cleanEmail = emailSchema.parse(email);
    setBusy(true);
    try {
      const status = await emailStatus(cleanEmail);
      if (status && !status.exists) {
        setErrors({ email: 'No account found with this email.' });
        setHint({ text: t('New to DukaanOS?'), label: t('Create account'), onClick: () => reset({ tab: 'signup' }) });
        return;
      }
      if (status?.confirmed) {
        setErrors({ email: 'This email is already verified.' });
        setHint({ text: t('You can sign in now.'), label: t('Sign in'), onClick: () => reset({ tab: 'signin' }) });
        return;
      }
      await resendVerification(cleanEmail);
    } catch (e) {
      setErrors({ form: friendly(e) });
    } finally {
      setBusy(false);
    }
  };

  const resendSent = async () => {
    if (!sent || cooldown > 0) return;
    setBusy(true);
    setErrors({});
    try {
      if (sent.kind === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(sent.email, { redirectTo: resetRedirectUrl() });
        if (error) throw error;
        setCooldown(60);
      } else await resendVerification(sent.email);
    } catch (e) {
      setErrors({ form: friendly(e) });
    } finally {
      setBusy(false);
    }
  };

  // ---------------------------------------------------------------- shared fields
  const typo = touched.email && !errors.email ? suggestEmail(email) : null;
  const emailField = (autoFocus: boolean, allowUsername = false) => {
    const validateField = allowUsername ? identifierError : emailError;
    return (
    <>
      <Field label={allowUsername ? t('Email or username') : t('Email')} error={touched.email ? errors.email : undefined} htmlFor="auth-email">
        <div className="relative">
          <Mail className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
          <Input
            id="auth-email"
            autoFocus={autoFocus}
            type={allowUsername ? 'text' : 'email'}
            inputMode="email"
            autoComplete={allowUsername ? 'username' : 'email'}
            autoCapitalize="none"
            spellCheck={false}
            placeholder={allowUsername ? t('name@gmail.com or ali.raza') : t('name@gmail.com')}
            className="ps-10"
            value={email}
            invalid={!!(touched.email && errors.email)}
            onChange={(e) => {
              setEmail(e.target.value);
              setHint(null);
              if (touched.email) setErrors((x) => ({ ...x, email: validateField(e.target.value) }));
            }}
            onBlur={() => {
              setTouched((t) => ({ ...t, email: true }));
              setErrors((x) => ({ ...x, email: validateField(email) }));
            }}
          />
        </div>
      </Field>
      {typo && !isUsername(email) && (
        <button type="button" onClick={() => setEmail(typo)} className="-mt-2 text-start text-sm text-ink-muted">
          {t('Did you mean')}{' '}<span className="font-semibold text-primary underline">{typo}</span>?
        </button>
      )}
    </>
    );
  };

  const hintBox = hint && (
    <div className="flex items-center gap-3 rounded bg-primary-tint p-3 text-sm text-on-primary-tint">
      <p className="flex-1">{hint.text}</p>
      <Button size="sm" onClick={hint.onClick}>
        {hint.label}
      </Button>
    </div>
  );
  const formError = errors.form && (
    <p role="alert" className="rounded bg-rose-tint p-3 text-sm font-semibold text-on-rose-tint">
      {errors.form}
    </p>
  );

  // ---------------------------------------------------------------- views
  let body: React.ReactNode;
  if (view === 'sent' && sent) {
    const copy = {
      signup: { title: t('Verify your email'), line: 'We sent a verification link to', step: 'Verify email' },
      verify: { title: t('Verification email sent'), line: 'We sent a new verification link to', step: 'Verify email' },
      reset: { title: t('Reset your password'), line: 'We sent a password reset link to', step: 'Reset password' },
    }[sent.kind];
    body = (
      <div className="text-center">
        <div className="mx-auto mb-3 grid size-14 place-items-center rounded-full bg-cash-tint text-on-cash-tint">
          <MailCheck className="size-7" />
        </div>
        <h1 className="font-display text-2xl">{copy.title}</h1>
        <p className="mt-2 text-sm text-ink-muted">
          {copy.line}
          <br />
          <span className="font-semibold text-ink">{sent.email}</span>
        </p>
        <p className="mt-3 text-sm">
          {t('Open the email and tap')}{' '}<b>{copy.step}</b>.{' '}
          {sent.kind === 'reset' ? t('You’ll then choose a new password.') : t('You’ll be signed in automatically.')}
        </p>
        <p className="mt-2 text-xs text-ink-muted">{t('Not there? Check Spam or Promotions.')}</p>
        {errors.form && <div className="mt-3">{formError}</div>}
        <div className="mt-5 grid gap-2">
          <Button variant="secondary" block loading={busy} disabled={cooldown > 0} icon={<RefreshCw className="size-4" />} onClick={() => void resendSent()}>
            {cooldown > 0 ? t('Resend in {a}s', { a: cooldown }) : t('Resend email')}
          </Button>
          <Button variant="ghost" block icon={<ArrowLeft className="size-4" />} onClick={() => reset({ tab: 'signin' })}>
            {t('Back to sign in')}
          </Button>
        </div>
      </div>
    );
  } else if (view === 'forgot' || view === 'verify') {
    const forgot = view === 'forgot';
    body = (
      <>
        <button type="button" onClick={() => reset({ tab: 'signin' })} className="mb-3 flex items-center gap-1 text-sm font-semibold text-ink-muted">
          <ArrowLeft className="size-4" />{' '}{t('Back to sign in')}
        </button>
        <h1 className="font-display text-2xl">{forgot ? t('Forgot password?') : t('Resend verification email')}</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {forgot ? t('Enter your account email and we’ll send you a link to set a new password.') : t('Enter the email you signed up with and we’ll send a new verification link.')}
        </p>
        {forgot && (
          <p className="mt-2 rounded bg-muted p-3 text-sm text-ink-muted">
            {t('Sign in with a')}{' '}<b>{t('username')}</b>{' '}{t('(cashier account)? Your shop owner can set a new password for you from')}{' '}<b>{t('Team')}</b>.
          </p>
        )}
        <form
          noValidate
          className="mt-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void (forgot ? sendReset() : sendVerify());
          }}
        >
          {emailField(true)}
          {hintBox}
          {formError}
          <Button type="submit" block size="lg" loading={busy} icon={forgot ? <KeyRound className="size-5" /> : <Mail className="size-5" />}>
            {forgot ? t('Send reset link') : t('Send verification email')}
          </Button>
        </form>
      </>
    );
  } else {
    const isUp = tab === 'signup';
    body = (
      <>
        <div role="tablist" aria-label={t('Sign in or create account')} className="mb-5 grid grid-cols-2 rounded bg-muted p-1">
          {(['signin', 'signup'] as const).map((tb) => (
            <button
              key={tb}
              type="button"
              role="tab"
              aria-selected={tab === tb}
              onClick={() => reset({ tab: tb })}
              className={`pressable h-10 rounded-sm text-sm font-semibold ${tab === tb ? 'bg-card text-ink shadow-sm' : 'text-ink-muted'}`}
            >
              {tb === 'signin' ? t('Sign in') : t('Create account')}
            </button>
          ))}
        </div>
        <h1 className="font-display text-2xl">{isUp ? t('Create your account') : t('Open your counter')}</h1>
        <p className="mt-1 text-sm text-ink-muted">{t('Your khata, stock and sales are saved to your account and sync across devices.')}</p>

        <form
          noValidate
          className="mt-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void (isUp ? signUp() : signIn());
          }}
        >
          {isUp && (
            <Field label={t('Full name')} error={touched.name ? errors.name : undefined} htmlFor="auth-name">
              <Input
                id="auth-name"
                autoFocus
                autoComplete="name"
                placeholder={t('e.g. Rajesh Sharma')}
                maxLength={60}
                value={name}
                invalid={!!(touched.name && errors.name)}
                onChange={(e) => {
                  setName(e.target.value);
                  if (touched.name) setErrors((x) => ({ ...x, name: nameError(e.target.value) }));
                }}
                onBlur={() => {
                  setTouched((t) => ({ ...t, name: true }));
                  setErrors((x) => ({ ...x, name: nameError(name) }));
                }}
              />
            </Field>
          )}
          {emailField(!isUp, !isUp)}
          <div>
            <Field label={t('Password')} error={touched.password ? errors.password : undefined} htmlFor="auth-password">
              <PasswordInput
                id="auth-password"
                autoComplete={isUp ? 'new-password' : 'current-password'}
                value={password}
                invalid={!!(touched.password && errors.password)}
                aria-describedby={isUp ? 'pw-rules' : undefined}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (touched.password) setErrors((x) => ({ ...x, password: passwordError(e.target.value, isUp) }));
                }}
                onBlur={() => setTouched((t) => ({ ...t, password: true }))}
              />
            </Field>
            {isUp && (password || touched.password) && <PasswordChecklist id="pw-rules" password={password} />}
            {!isUp && (
              <button type="button" onClick={() => reset({ view: 'forgot' })} className="mt-2 text-sm font-semibold text-primary underline">
                {t('Forgot password?')}
              </button>
            )}
          </div>
          {hintBox}
          {formError}
          <Button type="submit" block size="lg" loading={busy} icon={isUp ? <UserPlus className="size-5" /> : <LogIn className="size-5" />}>
            {isUp ? t('Create account') : t('Sign in')}
          </Button>
        </form>

        <p className="mt-4 text-center text-sm text-ink-muted">
          {isUp ? (
            <>
              {t('Already have an account?')}{' '}
              <button type="button" className="font-semibold text-primary underline" onClick={() => reset({ tab: 'signin' })}>
                {t('Sign in')}
              </button>
            </>
          ) : (
            <>
              {t('Didn’t get the verification email?')}{' '}
              <button type="button" className="font-semibold text-primary underline" onClick={() => reset({ view: 'verify' })}>
                {t('Verify now')}
              </button>
            </>
          )}
        </p>
      </>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center gap-3 border-b border-line px-4">
        <div className="grid size-8 place-items-center rounded-md bg-primary text-white">
          <Store className="size-4" />
        </div>
        <p className="flex-1 text-lg font-semibold">{t('DukaanOS')}</p>
        <LanguagePicker compact />
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
        {!supabaseConfigured && (
          <Card className="mb-4 border-amber/40 bg-amber-tint text-sm text-on-amber-tint">
            {t('Supabase isn\'t configured. Copy')}{' '}<code>client/.env.example</code>{' '}{t('to')}{' '}<code>client/.env</code>{' '}{t('and fill in your project URL and publishable key.')}
          </Card>
        )}
        <Card className="animate-rise-in md:p-6">{body}</Card>
        <p className="mt-4 text-center text-xs text-ink-muted">
          {t('By continuing you agree to the')}{' '}
          <Link to="/terms" className="underline">
            {t('Terms of use')}
          </Link>{' '}
          {t('and')}{' '}
          <Link to="/privacy" className="underline">
            {t('Privacy policy')}
          </Link>
          .
        </p>
      </main>
    </div>
  );
}
