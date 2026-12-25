import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSign, CheckCircle2, Clock, Copy, KeyRound, Loader2, MoreHorizontal, Phone, Send, Share2, ShieldCheck, Trash2, UserPlus, Users, Wand2, XCircle } from 'lucide-react';
import { SendLoginSheet, type SendLoginTarget } from '../components/team/SendLoginSheet';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { PasswordChecklist, PasswordInput, passwordIsStrong } from '../components/auth/PasswordField';
import { BottomSheet } from '../components/ui/BottomSheet';
import { useConfirm } from '../components/ui/ConfirmDialog';
import { Button, Card, EmptyState, Field, Input, PageHeader, Pill } from '../components/ui/primitives';
import { SkeletonList } from '../components/ui/SkeletonList';
import { useToast } from '../components/ui/Toast';
import { useShop } from '../hooks/useShopData';
import { api, ApiError } from '../lib/apiClient';
import { relativeDay, shortDate } from '../lib/dates';
import { copyText, shareText } from '../lib/share';
import { generatePassword, personNameSchema, phoneSchema, suggestUsername, usernameSchema } from '../lib/validators';
import type { TeamMember } from '../types/api';
import { t } from '../i18n';

const shiftText = (s: string | null, e: string | null) => (s && e ? `${s}–${e}` : null);

const toTarget = (m: TeamMember): SendLoginTarget => ({
  id: m.id,
  display_name: m.display_name,
  username: m.username,
  phone: m.phone,
  hasOwnPassword: !!m.password_set_by_user_at,
});

/** "Login link sent today · expires 29 Dec" / "Joined with link" / … */
function loginStatus(m: TeamMember): string | null {
  const l = m.setup_link;
  if (l && !l.used_at && !l.revoked_at && Date.parse(l.expires_at) > Date.now()) {
    return t('Login link sent {a} · expires {b}', { a: relativeDay(l.created_at).split(',')[0]!.toLowerCase(), b: shortDate(l.expires_at) });
  }
  if (l?.used_at && !m.last_seen_at) return 'Set their password with the link';
  if (l && !l.used_at && !l.revoked_at) return 'Login link expired · send a new one';
  if (m.must_change_password) return 'Will set own password at sign-in';
  return null;
}
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export default function TeamPage() {
  const { shop, features } = useShop();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [sending, setSending] = useState<SendLoginTarget | null>(null);
  const q = useQuery({ queryKey: ['team'], queryFn: () => api<{ members: TeamMember[] }>('/team') });

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t('Team')}
        subtitle={t('People who can use {a}', { a: shop?.name ?? t('your shop') })}
        action={
          <Button icon={<UserPlus className="size-5" />} aria-label={t('Add cashier')} onClick={() => setAdding(true)}>
            <span className="hidden sm:inline">{t('Add cashier')}</span>
          </Button>
        }
      />

      {q.isLoading ? (
        <SkeletonList rows={3} />
      ) : q.isError || !q.data ? (
        <Card className="text-sm text-rose">{(q.error as Error)?.message ?? t('Could not load team')}</Card>
      ) : (
        <div className="space-y-6">
          {!features.pin && q.data.members.some((m) => m.role === 'cashier') && (
            <div className="flex items-start gap-3 rounded-md bg-amber-tint p-3 text-sm text-on-amber-tint">
              <ShieldCheck className="mt-0.5 size-5 shrink-0" />
              <p className="flex-1">
                {t('You have a cashier now. Turn on')}{' '}<b>{t('Counter PIN')}</b>{' '}{t('so refunds, cost prices and bank details need your PIN.')}
              </p>
              <Link to="/more/settings" className="pressable shrink-0 font-semibold underline">
                {t('Turn on')}
              </Link>
            </div>
          )}
          <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
            {q.data.members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                <div className={`grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold ${m.role === 'owner' ? 'bg-primary text-white' : 'bg-primary-tint text-on-primary-tint'}`}>
                  {(m.display_name ?? m.username ?? '?').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate font-semibold">
                    {m.display_name ?? m.username ?? m.email}
                    {m.status === 'disabled' && <Pill tone="rose">{t('Access off')}</Pill>}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {m.username ? <span className="num">@{m.username}</span> : m.email}
                    {m.title && <> · {m.title}</>}
                    {shiftText(m.shift_start, m.shift_end) && (
                      <>
                        {' '}
                        · <span className="num">{shiftText(m.shift_start, m.shift_end)}</span>
                      </>
                    )}
                  </p>
                  <p className="text-[0.6875rem] text-ink-muted">
                    {m.last_seen_at ? t('Last active {a}', { a: relativeDay(m.last_seen_at) }) : t('Hasn’t signed in yet')}
                    {loginStatus(m) && ` · ${loginStatus(m)}`}
                    {!m.has_pin && m.last_seen_at && t(' · no PIN yet')}
                  </p>
                </div>
                <span className={m.role === 'cashier' ? 'hidden sm:block' : ''}>
                  <Pill tone={m.role === 'owner' ? 'primary' : 'muted'}>{m.role === 'owner' ? t('Owner') : t('Cashier')}</Pill>
                </span>
                {m.role === 'cashier' && m.is_staff_account && m.status === 'active' && (
                  <button
                    type="button"
                    aria-label={t('Send login to {a} on WhatsApp', { a: m.display_name })}
                    title={t('Send login on WhatsApp')}
                    onClick={() => setSending(toTarget(m))}
                    className="pressable grid size-10 place-items-center rounded-full text-cash hover:bg-cash-tint dark:text-cash-accent"
                  >
                    <Send className="size-5" />
                  </button>
                )}
                {m.role === 'cashier' && (
                  <button type="button" aria-label={`Manage ${m.display_name}`} onClick={() => setEditing(m)} className="pressable grid size-10 place-items-center rounded-full hover:bg-muted">
                    <MoreHorizontal className="size-5" />
                  </button>
                )}
              </li>
            ))}
          </ul>

          {q.data.members.length === 1 && (
            <Card>
              <EmptyState
                icon={<Users className="size-6" />}
                title={t('No cashiers yet')}
                body={t('Create a username and password for each person who works your counter. They sign in with it. No email needed.')}
                action={<Button onClick={() => setAdding(true)}>{t('Add cashier')}</Button>}
              />
            </Card>
          )}

          <Card className="text-sm">
            <h2 className="mb-2 flex items-center gap-2 font-semibold">
              <ShieldCheck className="size-4 text-primary" />{' '}{t('What cashiers can do')}
            </h2>
            <ul className="grid gap-1 text-ink-muted sm:grid-cols-2">
              <li>{t('✅ Make sales (cash, bank, khata, split)')}</li>
              <li>{t('✅ Khata: You Gave / You Got')}</li>
              <li>{t('✅ Add customers, send reminders & statements')}</li>
              <li>{t('✅ Refunds')}{' '}{features.pin ? t('with their PIN and a reason') : t('with a reason you can see')}</li>
              <li>{t('✅ Add cash expenses (see only their own)')}</li>
              {features.shifts && <li>{t('✅ Start / end their shift')}</li>}
              <li>{t('❌ Prices, stock changes, cost prices')}</li>
              <li>{t('❌ Approve payments, day close, settings, team')}</li>
            </ul>
          </Card>
        </div>
      )}

      <AddCashierSheet open={adding} onClose={() => setAdding(false)} onSendLink={(t) => { setAdding(false); setSending(t); }} />
      <MemberSheet member={editing} onClose={() => setEditing(null)} onSendLogin={(t) => { setEditing(null); setSending(t); }} />
      <SendLoginSheet open={!!sending} onClose={() => setSending(null)} member={sending} shopName={shop?.name ?? 'our shop'} />
    </div>
  );
}

// ======================================================================= username field
function useUsernameCheck(value: string, currentUsername?: string | null) {
  const [state, setState] = useState<{ status: 'idle' | 'checking' | 'ok' | 'taken' | 'invalid'; message?: string; suggestions?: string[] }>({ status: 'idle' });
  useEffect(() => {
    const v = value.trim().toLowerCase();
    if (!v) return setState({ status: 'idle' });
    const local = usernameSchema.safeParse(v);
    if (!local.success) return setState({ status: 'invalid', message: local.error.issues[0]!.message });
    if (currentUsername && v === currentUsername) return setState({ status: 'ok', message: 'Current username' });
    setState({ status: 'checking' });
    const t = setTimeout(async () => {
      try {
        const r = await api<{ available: boolean; reason: string | null; suggestions: string[] }>(`/team/username-available?u=${encodeURIComponent(v)}`);
        setState(r.available ? { status: 'ok', message: 'Available' } : { status: 'taken', message: r.reason ?? 'That username is taken', suggestions: r.suggestions });
      } catch {
        setState({ status: 'idle' });
      }
    }, 350);
    return () => clearTimeout(t);
  }, [value, currentUsername]);
  return state;
}

function UsernameField({ value, onChange, check, id }: { value: string; onChange: (v: string) => void; check: ReturnType<typeof useUsernameCheck>; id: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between text-sm font-semibold">
        <span>{t('Username')}</span>
        <span className="text-xs font-medium text-ink-muted">{t('They sign in with this')}</span>
      </label>
      <div className="relative">
        <AtSign className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
        <Input
          id={id}
          mono
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          placeholder={t('ali.raza')}
          maxLength={24}
          className="ps-9 pe-10"
          value={value}
          invalid={check.status === 'invalid' || check.status === 'taken'}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
        />
        <span className="absolute end-3 top-1/2 -translate-y-1/2">
          {check.status === 'checking' && <Loader2 className="size-4 animate-spin text-ink-muted" />}
          {check.status === 'ok' && <CheckCircle2 className="size-4 text-cash-accent" />}
          {(check.status === 'taken' || check.status === 'invalid') && <XCircle className="size-4 text-rose" />}
        </span>
      </div>
      {check.message && (
        <p className={`mt-1 text-xs font-semibold ${check.status === 'ok' ? 'text-cash dark:text-cash-accent' : 'text-rose'}`} role={check.status === 'ok' ? undefined : 'alert'}>
          {check.message}
        </p>
      )}
      {check.status === 'taken' && !!check.suggestions?.length && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-ink-muted">{t('Try:')}</span>
          {check.suggestions.map((s) => (
            <button key={s} type="button" onClick={() => onChange(s)} className="pressable num rounded-full border border-line px-2.5 py-1 font-semibold hover:bg-muted">
              {s}
            </button>
          ))}
        </div>
      )}
      {check.status === 'idle' && <p className="mt-1 text-xs text-ink-muted">{t('3–24 characters: letters, numbers, dot (.) and underscore (_)')}</p>}
    </div>
  );
}

function PhoneField({ id, value, onChange, error }: { id: string; value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <Field label={t('WhatsApp number')} hint={t('Optional')} error={error} htmlFor={id}>
      <div className="relative">
        <Phone className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
        <Input id={id} mono inputMode="tel" autoComplete="off" placeholder={t('03XX XXXXXXX')} className="ps-9" value={value} invalid={!!error} onChange={(e) => onChange(e.target.value)} />
      </div>
    </Field>
  );
}

function credentialsMessage(shopName: string, name: string, username: string, password: string, mustChange: boolean) {
  return [
    t('Assalam o Alaikum {name},', { name }),
    '',
    t('Your DukaanOS cashier login for *{a}*:', { a: shopName }),
    '',
    `Open: ${window.location.origin}/login`,
    `Username: ${username}`,
    `Password: ${password}`,
    '',
    mustChange ? 'You’ll be asked to set your own password the first time you sign in.' : 'Please keep this password private.',
  ].join('\n');
}

// ======================================================================= add cashier
function AddCashierSheet({ open, onClose, onSendLink }: { open: boolean; onClose: () => void; onSendLink: (t: SendLoginTarget) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { shop } = useShop();
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [mustChange, setMustChange] = useState(true);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [phoneNo, setPhoneNo] = useState('');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ id: string; name: string; username: string; password: string; mustChange: boolean; phone: string | null } | null>(null);
  const check = useUsernameCheck(username);

  useEffect(() => {
    if (open) {
      setName('');
      setTitle('');
      setUsername('');
      setUsernameTouched(false);
      setPassword('');
      setMustChange(true);
      setStart('');
      setEnd('');
      setPhoneNo('');
      setErrors({});
      setCreated(null);
    }
  }, [open]);

  // Suggest a username from the name until the owner types their own.
  useEffect(() => {
    if (!usernameTouched) setUsername(suggestUsername(name));
  }, [name, usernameTouched]);

  const create = async () => {
    const e: Record<string, string | undefined> = {
      name: personNameSchema.safeParse(name).error?.issues[0]?.message,
      username: check.status === 'invalid' || check.status === 'taken' ? check.message : usernameSchema.safeParse(username).error?.issues[0]?.message,
      password: !password ? 'Enter a password (or tap Generate)' : !passwordIsStrong(password) ? 'Password does not meet all the rules below' : undefined,
      shift: (start && !TIME.test(start)) || (end && !TIME.test(end)) ? 'Use HH:MM' : !start !== !end ? 'Give both start and end, or leave both empty' : undefined,
      phone: phoneNo.trim() ? phoneSchema.safeParse(phoneNo).error?.issues[0]?.message : undefined,
    };
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    setBusy(true);
    try {
      const cleanName = personNameSchema.parse(name);
      const cleanUser = usernameSchema.parse(username);
      const cleanPhone = phoneNo.trim() ? phoneSchema.parse(phoneNo) : null;
      const made = await api<{ id: string }>('/team/members', {
        body: {
          phone: cleanPhone,
          display_name: cleanName,
          title: title.trim() || null,
          username: cleanUser,
          password,
          shift_start: start || null,
          shift_end: end || null,
          must_change_password: mustChange,
        },
      });
      setCreated({ id: made.id, name: cleanName, username: cleanUser, password, mustChange, phone: cleanPhone });
      await qc.invalidateQueries({ queryKey: ['team'] });
    } catch (err) {
      const ae = err as ApiError;
      if (ae.code === 'USERNAME_TAKEN') setErrors({ username: ae.message });
      else if (ae.details?.fields?.[0]) setErrors({ [ae.details.fields[0].path === 'display_name' ? 'name' : ae.details.fields[0].path]: ae.message });
      else toast.error(ae.message);
    } finally {
      setBusy(false);
    }
  };

  const message = created ? credentialsMessage(shop?.name ?? 'our shop', created.name, created.username, created.password, created.mustChange) : '';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      title={created ? t('Cashier account ready') : t('Add cashier')}
      footer={
        created ? (
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <Button variant="secondary" icon={<Copy className="size-4" />} onClick={async () => (await copyText(message)) && toast.success(t('Login details copied'))}>
              {t('Copy')}
            </Button>
            <Button variant="cash" icon={<Share2 className="size-4" />} onClick={() => void shareText(message, { title: t('DukaanOS login') })}>
              {t('Share on WhatsApp')}
            </Button>
          </div>
        ) : (
          <Button block size="lg" loading={busy} icon={<UserPlus className="size-5" />} onClick={() => void create()}>
            {t('Create cashier account')}
          </Button>
        )
      }
    >
      {created ? (
        <div className="space-y-3">
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-ink-muted">{t('Name')}</span>
              <b>{created.name}</b>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-ink-muted">{t('Username')}</span>
              <b className="num">{created.username}</b>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-ink-muted">{t('Password')}</span>
              <b className="num break-all">{created.password}</b>
            </div>
          </div>
          <p className="text-sm text-ink-muted">
            {t('Send these to')}{' '}{created.name}{t('. They open DukaanOS, choose')}{' '}<b>{t('Sign in')}</b>{t(', and type the username and password.')}
            {created.mustChange && t(' They’ll set their own password the first time.')}
          </p>
          <p className="rounded bg-amber-tint p-3 text-xs text-on-amber-tint">{t('Copy or share now: for security the password can’t be shown again. You can always send a login link later from Team.')}</p>
          <Button
            block
            variant="tint"
            icon={<Send className="size-4" />}
            onClick={() => onSendLink({ id: created.id, display_name: created.name, username: created.username, phone: created.phone, hasOwnPassword: false })}
          >
            {t('Send a setup link instead (no password on WhatsApp)')}
          </Button>
        </div>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <Field label={t('Cashier’s name')} error={errors.name} htmlFor="ac-name">
            <Input id="ac-name" data-autofocus autoComplete="off" value={name} maxLength={60} placeholder={t('e.g. Ali Raza')} onChange={(e) => setName(e.target.value)} invalid={!!errors.name} />
          </Field>
          <div className="grid grid-cols-[auto_1fr] items-end gap-2">
            <Field label={t('Role')}>
              <div className="flex h-12 items-center rounded border border-line bg-muted px-3 text-sm font-semibold">{t('Cashier')}</div>
            </Field>
            <Field label={t('Title')} hint={t('Optional')} htmlFor="ac-title">
              <Input id="ac-title" value={title} maxLength={40} placeholder={t('e.g. Morning cashier')} onChange={(e) => setTitle(e.target.value)} />
            </Field>
          </div>
          <div>
            <UsernameField
              id="ac-username"
              value={username}
              check={check}
              onChange={(v) => {
                setUsernameTouched(true);
                setUsername(v);
                setErrors((x) => ({ ...x, username: undefined }));
              }}
            />
            {errors.username && check.status !== 'invalid' && check.status !== 'taken' && <p className="mt-1 text-xs font-semibold text-rose">{errors.username}</p>}
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="ac-password" className="text-sm font-semibold">
                {t('Password')}
              </label>
              <button type="button" onClick={() => setPassword(generatePassword())} className="pressable flex items-center gap-1 text-xs font-semibold text-primary">
                <Wand2 className="size-3.5" />{' '}{t('Generate')}
              </button>
            </div>
            <PasswordInput id="ac-password" autoComplete="new-password" value={password} invalid={!!errors.password} onChange={(e) => setPassword(e.target.value)} />
            {errors.password && <p className="mt-1 text-xs font-semibold text-rose">{errors.password}</p>}
            {(password || errors.password) && <PasswordChecklist password={password} />}
          </div>
          <PhoneField id="ac-phone" value={phoneNo} onChange={setPhoneNo} error={errors.phone} />
          <label className="flex items-start gap-3 rounded bg-muted p-3">
            <input type="checkbox" checked={mustChange} onChange={(e) => setMustChange(e.target.checked)} className="mt-0.5 size-5 accent-[var(--color-primary)]" />
            <span>
              <span className="block text-sm font-semibold">{t('Ask them to set their own password on first sign-in')}</span>
              <span className="text-xs text-ink-muted">{t('Recommended: you won’t know their password after that.')}</span>
            </span>
          </label>
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold">
              <Clock className="size-4 text-primary" />{' '}{t('Shift')}{' '}<span className="font-medium text-ink-muted">{t('(optional, label only)')}</span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Input type="time" aria-label={t('Shift starts')} value={start} onChange={(e) => setStart(e.target.value)} invalid={!!errors.shift} />
              <Input type="time" aria-label={t('Shift ends')} value={end} onChange={(e) => setEnd(e.target.value)} invalid={!!errors.shift} />
            </div>
            {errors.shift && <p className="mt-1 text-xs font-semibold text-rose">{errors.shift}</p>}
          </div>
          <button type="submit" className="hidden" />
        </form>
      )}
    </BottomSheet>
  );
}

// ======================================================================= manage cashier
function MemberSheet({ member, onClose, onSendLogin }: { member: TeamMember | null; onClose: () => void; onSendLogin: (t: SendLoginTarget) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { shop } = useShop();
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [phoneNo, setPhoneNo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const check = useUsernameCheck(username, member?.username);

  useEffect(() => {
    if (member) {
      setName(member.display_name ?? '');
      setTitle(member.title ?? '');
      setUsername(member.username ?? '');
      setStart(member.shift_start ?? '');
      setEnd(member.shift_end ?? '');
      setPhoneNo(member.phone ?? '');
      setError(null);
      setResetting(false);
    }
  }, [member]);

  const done = async (msg: string) => {
    await qc.invalidateQueries({ queryKey: ['team'] });
    toast.success(msg);
    onClose();
  };

  const save = async () => {
    const nameErr = personNameSchema.safeParse(name).error?.issues[0]?.message;
    if (nameErr) return setError(nameErr);
    if (check.status === 'invalid' || check.status === 'taken') return setError(check.message ?? 'Check the username');
    if (!start !== !end) return setError(t('Give both shift start and end, or leave both empty'));
    const phoneErr = phoneNo.trim() ? phoneSchema.safeParse(phoneNo).error?.issues[0]?.message : undefined;
    if (phoneErr) return setError(phoneErr);
    setBusy(true);
    try {
      await api(`/team/members/${member!.id}`, {
        method: 'PATCH',
        body: {
          phone: phoneNo.trim() ? phoneSchema.parse(phoneNo) : null,
          display_name: personNameSchema.parse(name),
          title: title.trim() || null,
          ...(username && username !== member!.username ? { username: usernameSchema.parse(username) } : {}),
          shift_start: start || null,
          shift_end: end || null,
        },
      });
      await done('Saved');
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async () => {
    const off = member!.status === 'active';
    if (off && !(await confirm({ title: t('Turn off {a}\'s access?', { a: member!.display_name }), body: t('They can’t sign in or use the shop until you turn it back on.'), confirmLabel: t('Turn off'), tone: 'rose' }))) return;
    setBusy(true);
    try {
      await api(`/team/members/${member!.id}`, { method: 'PATCH', body: { status: off ? 'disabled' : 'active' } });
      await done(off ? 'Access turned off' : 'Access turned on');
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!(await confirm({ title: `Remove ${member!.display_name}?`, body: t('Their login stops working and the username is freed. Their past sales stay in your records.'), confirmLabel: t('Remove'), tone: 'rose' }))) return;
    setBusy(true);
    try {
      await api(`/team/members/${member!.id}`, { method: 'DELETE' });
      await done('Removed from team');
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <BottomSheet
        open={!!member && !resetting}
        onClose={onClose}
        dismissible={!busy}
        title={member?.display_name ?? t('Cashier')}
        footer={
          <Button block size="lg" loading={busy} onClick={() => void save()}>
            {t('Save changes')}
          </Button>
        }
      >
        {member && (
          <div className="space-y-4">
            <Field label={t('Name')} htmlFor="m-name">
              <Input id="m-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label={t('Title')} hint={t('Optional')} htmlFor="m-title">
              <Input id="m-title" value={title} maxLength={40} placeholder={t('e.g. Evening cashier')} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <UsernameField id="m-username" value={username} check={check} onChange={setUsername} />
            <PhoneField id="m-phone" value={phoneNo} onChange={setPhoneNo} />
            <div>
              <p className="mb-1.5 text-sm font-semibold">{t('Shift (label only)')}</p>
              <div className="grid grid-cols-2 gap-2">
                <Input type="time" aria-label={t('Shift starts')} value={start} onChange={(e) => setStart(e.target.value)} />
                <Input type="time" aria-label={t('Shift ends')} value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
            </div>
            {error && <p className="rounded bg-rose-tint p-3 text-sm font-semibold text-on-rose-tint">{error}</p>}
            <div className="grid gap-2 border-t border-line pt-4">
              {member.is_staff_account && member.status === 'active' && (
                <Button variant="outline-cash" icon={<Send className="size-4" />} disabled={busy} onClick={() => onSendLogin(toTarget(member))}>
                  {t('Send login on WhatsApp')}
                </Button>
              )}
              {member.is_staff_account && (
                <Button variant="secondary" icon={<KeyRound className="size-4" />} disabled={busy} onClick={() => setResetting(true)}>
                  {t('Set a new password')}
                </Button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Button variant={member.status === 'active' ? 'secondary' : 'cash'} disabled={busy} onClick={() => void toggle()}>
                  {member.status === 'active' ? t('Turn off access') : t('Turn access on')}
                </Button>
                <Button variant="danger-soft" icon={<Trash2 className="size-4" />} disabled={busy} onClick={() => void remove()}>
                  {t('Remove')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </BottomSheet>
      {member && <ResetPasswordSheet open={resetting} onClose={() => setResetting(false)} member={member} shopName={shop?.name ?? 'our shop'} />}
    </>
  );
}

function ResetPasswordSheet({ open, onClose, member, shopName }: { open: boolean; onClose: () => void; member: TeamMember; shopName: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [mustChange, setMustChange] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (open) {
      setPassword(generatePassword());
      setMustChange(true);
      setError(null);
      setDone(false);
    }
  }, [open]);

  const save = async () => {
    if (!passwordIsStrong(password)) return setError(t('Password does not meet all the rules below'));
    setBusy(true);
    try {
      await api(`/team/members/${member.id}/password`, { body: { password, must_change_password: mustChange } });
      await qc.invalidateQueries({ queryKey: ['team'] });
      setDone(true);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const message = credentialsMessage(shopName, member.display_name ?? '', member.username ?? '', password, mustChange);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      size="sm"
      title={done ? t('New password set') : t('New password for {a}', { a: member.display_name })}
      footer={
        done ? (
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <Button variant="secondary" icon={<Copy className="size-4" />} onClick={async () => (await copyText(message)) && toast.success(t('Login details copied'))}>
              {t('Copy')}
            </Button>
            <Button variant="cash" icon={<Share2 className="size-4" />} onClick={() => void shareText(message, { title: t('DukaanOS login') })}>
              {t('Share on WhatsApp')}
            </Button>
          </div>
        ) : (
          <Button block size="lg" loading={busy} icon={<KeyRound className="size-5" />} onClick={() => void save()}>
            {t('Set password')}
          </Button>
        )
      }
    >
      {done ? (
        <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-ink-muted">{t('Username')}</span>
            <b className="num">{member.username}</b>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-ink-muted">{t('New password')}</span>
            <b className="num break-all">{password}</b>
          </div>
          <p className="pt-1 text-xs text-ink-muted">{t('Their old password no longer works.')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="rp-password" className="text-sm font-semibold">
                {t('New password')}
              </label>
              <button type="button" onClick={() => setPassword(generatePassword())} className="pressable flex items-center gap-1 text-xs font-semibold text-primary">
                <Wand2 className="size-3.5" />{' '}{t('Generate')}
              </button>
            </div>
            <PasswordInput id="rp-password" autoComplete="new-password" value={password} invalid={!!error} onChange={(e) => setPassword(e.target.value)} />
            <PasswordChecklist password={password} />
          </div>
          <label className="flex items-start gap-3 rounded bg-muted p-3">
            <input type="checkbox" checked={mustChange} onChange={(e) => setMustChange(e.target.checked)} className="mt-0.5 size-5 accent-[var(--color-primary)]" />
            <span className="text-sm font-semibold">{t('Ask them to set their own password at next sign-in')}</span>
          </label>
          {error && <p className="rounded bg-rose-tint p-3 text-sm font-semibold text-on-rose-tint">{error}</p>}
        </div>
      )}
    </BottomSheet>
  );
}
