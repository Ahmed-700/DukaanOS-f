import { useQueryClient } from '@tanstack/react-query';
import { Languages, Bell, BellOff, ChevronRight, Contrast, Download, KeyRound, Landmark, LogOut, Lock, Moon, Music, SlidersHorizontal, Store, Type, UserRound, Users } from 'lucide-react';
import { Link } from 'react-router';
import { useEffect, useState } from 'react';
import { useElevation } from '../components/auth/PinLockModal';
import { BottomSheet } from '../components/ui/BottomSheet';
import { sanitizeAmount } from '../components/ui/NumericKeypadInput';
import { Button, Card, Field, Input, PageHeader, SegmentedControl } from '../components/ui/primitives';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { useToast } from '../components/ui/Toast';
import { playAlertChime, unlockAudio } from '../hooks/useAlertSound';
import { useAuth } from '../hooks/useAuth';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { useMe, useShop } from '../hooks/useShopData';
import { PrinterCard } from '../components/print/PrinterCard';
import { LanguagePicker } from '../components/ui/LanguagePicker';
import { getDisplayPrefs, setDisplayPrefs, type TextSize } from '../lib/displayPrefs';
import { api, ApiError } from '../lib/apiClient';
import { reminderMessage } from '../lib/whatsapp';
import { PasswordChecklist, PasswordInput, passwordIsStrong } from '../components/auth/PasswordField';
import { bankFieldsSchema, fieldErrors, pinSchema, usernameSchema } from '../lib/validators';
import type { Shop } from '../types/database';
import { t } from '../i18n';

export default function SettingsPage() {
  const { data: me } = useMe();
  // Links like /more/settings#printer jump straight to that card.
  useEffect(() => {
    const id = location.hash.slice(1);
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 150);
  }, []);
  const shop = me?.shop;
  const isOwner = me?.membership?.role === 'owner';
  const perms = me?.membership?.permissions ?? [];
  if (!shop) return null;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={t('Settings')} />
      {perms.includes('settings.manage') && <ShopSection shop={shop} />}
      {perms.includes('settings.manage') && <FeaturesSection />}
      {perms.includes('settings.manage') && <BankSection shop={shop} />}
      {perms.includes('team.manage') && <TeamLinkCard />}
      {!isOwner && <MyAccountCard name={me?.membership?.display_name ?? null} shift={me?.membership?.shift_start && me.membership.shift_end ? `${me.membership.shift_start}–${me.membership.shift_end}` : null} />}
      <LoginDetailsCard username={me?.user.username ?? null} email={me?.user.email ?? null} isStaff={!!me?.user.is_staff_account} />
      {(isOwner || shop.features?.pin !== false) && <PinSection hasPin={!!me?.membership?.has_pin} />}
      <NotificationsSection isOwner={isOwner} />
      <DisplaySection />
      <PrinterCard />
      <DataSection isOwner={isOwner} />
      <p className="pb-4 text-center text-xs text-ink-muted">
        {t('DukaanOS · signed in as')}{' '}{me?.user.email ?? (me?.user.username ? `@${me.user.username}` : me?.user.phone)} ·{' '}
        <Link to="/privacy" className="underline">
          {t('Privacy')}
        </Link>{' '}
        ·{' '}
        <Link to="/terms" className="underline">
          {t('Terms')}
        </Link>
      </p>
    </div>
  );
}

function SectionTitle({ icon, title, sub }: { icon: React.ReactNode; title: string; sub?: string }) {
  return (
    <div className="mb-3 flex items-start gap-3">
      <span className="mt-0.5 text-primary">{icon}</span>
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {sub && <p className="text-xs text-ink-muted">{sub}</p>}
      </div>
    </div>
  );
}

function ShopSection({ shop }: { shop: Shop }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(shop.name);
  const [type, setType] = useState(shop.shop_type);
  const [float, setFloat] = useState(String(Number(shop.default_opening_float)));
  const [windowMin, setWindowMin] = useState(String(shop.duplicate_window_minutes));
  const [saving, setSaving] = useState(false);
  const dirty =
    name !== shop.name || type !== shop.shop_type || float !== String(Number(shop.default_opening_float)) || windowMin !== String(shop.duplicate_window_minutes);

  const save = async () => {
    setSaving(true);
    try {
      await api('/shop', {
        method: 'PATCH',
        body: { name: name.trim(), shop_type: type, default_opening_float: float || '0', duplicate_window_minutes: Number(windowMin) || 120 },
      });
      await qc.invalidateQueries({ queryKey: ['me'] });
      toast.success(t('Shop updated'));
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <SectionTitle icon={<Store className="size-5" />} title={t('Shop')} />
      <div className="space-y-4">
        <Field label={t('Shop name')} htmlFor="s-name">
          <Input id="s-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </Field>
        <SegmentedControl
          value={type}
          onChange={setType}
          options={[
            { value: 'kirana', label: t('Kiryana') },
            { value: 'medical', label: t('Medical') },
            { value: 'general', label: t('General') },
          ]}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Opening cash float')} htmlFor="s-float">
            <Input id="s-float" mono inputMode="decimal" value={float} onChange={(e) => setFloat(sanitizeAmount(e.target.value))} />
          </Field>
          <Field label={t('Duplicate alert')} hint={t('min')} htmlFor="s-dup">
            <Input id="s-dup" mono inputMode="numeric" value={windowMin} onChange={(e) => setWindowMin(e.target.value.replace(/\D/g, '').slice(0, 4))} />
          </Field>
        </div>
        <Button block disabled={!dirty} loading={saving} onClick={() => void save()}>
          {t('Save shop')}
        </Button>
      </div>
    </Card>
  );
}

function BankSection({ shop }: { shop: Shop }) {
  const pinOn = useShop().features.pin;
  const qc = useQueryClient();
  const toast = useToast();
  const { withElevation } = useElevation();
  const [form, setForm] = useState({ bank_name: shop.bank_name ?? '', account_number: shop.account_number ?? '', account_name: shop.account_name ?? '' });
  const [errors, setErrors] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = form.bank_name !== (shop.bank_name ?? '') || form.account_number !== (shop.account_number ?? '') || form.account_name !== (shop.account_name ?? '');

  const save = async () => {
    const errs = fieldErrors(bankFieldsSchema, form);
    setErrors(errs);
    if (errs) return;
    setSaving(true);
    try {
      const ok = await withElevation('Edit bank details', () => api('/shop', { method: 'PATCH', body: bankFieldsSchema.parse(form) }));
      if (ok) {
        await qc.invalidateQueries({ queryKey: ['me'] });
        toast.success(t('Bank details updated'));
      }
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setSaving(false);
    }
  };

  const preview = reminderMessage({
    shop: { name: shop.name, ...form },
    customerName: 'Ramesh',
    balance: '2450',
    link: `${location.origin}/r/•••••`,
  });

  return (
    <Card>
      <SectionTitle icon={<Landmark className="size-5" />} title={t('Bank transfer details')} sub={t('Shown in WhatsApp reminders and on the customer\'s record page.{a}', { a: pinOn ? t(' Editing needs your PIN.') : '' })} />
      <div className="space-y-4">
        <Field label={t('Bank name')} error={errors?.bank_name} htmlFor="b-name">
          <Input id="b-name" placeholder={t('e.g. Meezan Bank')} value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} invalid={!!errors?.bank_name} />
        </Field>
        <Field label={t('Account number / IBAN')} error={errors?.account_number} htmlFor="b-acc">
          <Input
            id="b-acc"
            mono
            placeholder={t('PK36 MEZN 0000 0000 0000 0000')}
            value={form.account_number}
            onChange={(e) => setForm({ ...form, account_number: e.target.value.toUpperCase() })}
            invalid={!!errors?.account_number}
          />
        </Field>
        <Field label={t('Account title')} error={errors?.account_name} htmlFor="b-title">
          <Input id="b-title" value={form.account_name} onChange={(e) => setForm({ ...form, account_name: e.target.value })} invalid={!!errors?.account_name} />
        </Field>
        <div>
          <p className="mb-1.5 text-sm font-semibold">{t('Live WhatsApp preview')}</p>
          <div className="rounded-md bg-[#e7ffdb] p-3 text-[0.8125rem] leading-5 text-slate-900 dark:bg-[#005c4b] dark:text-slate-50">
            <pre className="whitespace-pre-wrap break-words font-sans">{preview}</pre>
          </div>
        </div>
        <Button block icon={pinOn ? <Lock className="size-4" /> : undefined} disabled={!dirty} loading={saving} onClick={() => void save()}>
          {t('Save bank details')}
        </Button>
      </div>
    </Card>
  );
}

function PinSection({ hasPin }: { hasPin: boolean }) {
  const [open, setOpen] = useState(false);
  const pinOn = useShop().features.pin;
  return (
    <Card>
      <SectionTitle
        icon={<KeyRound className="size-5" />}
        title={t('Counter PIN')}
        sub={
          pinOn
            ? t('Protects cost prices, refunds, bank edits, exports and day-close lock. Auto-locks when idle or in the background.')
            : t('PIN protection is off. Switch on “Counter PIN” under Features to use it.')
        }
      />
      <Button block variant="secondary" onClick={() => setOpen(true)}>
        {hasPin ? t('Change PIN') : t('Create PIN')}
      </Button>
      <ChangePinSheet open={open} onClose={() => setOpen(false)} hasPin={hasPin} />
    </Card>
  );
}

function ChangePinSheet({ open, onClose, hasPin, onSaved }: { open: boolean; onClose: () => void; hasPin: boolean; onSaved?: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setCurrent('');
      setPin('');
      setConfirmPin('');
      setError(null);
    }
  }, [open]);
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

  const save = async () => {
    const p = pinSchema.safeParse(pin);
    if (!p.success) return setError(p.error.issues[0]!.message);
    if (pin !== confirmPin) return setError(t('PINs don\'t match'));
    if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin)) return setError(t('Pick a less obvious PIN'));
    setBusy(true);
    try {
      await api('/pin', { body: { pin, ...(hasPin ? { current_pin: current } : {}) } });
      await qc.invalidateQueries({ queryKey: ['me'] });
      toast.success(hasPin ? 'PIN changed' : 'PIN created');
      onClose();
      onSaved?.();
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const pinInput = (id: string, label: string, v: string, set: (s: string) => void) => (
    <Field label={label} htmlFor={id}>
      <Input id={id} type="password" inputMode="numeric" autoComplete="off" mono value={v} onChange={(e) => set(digits(e.target.value))} className="tracking-[0.4em]" />
    </Field>
  );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      size="sm"
      title={hasPin ? t('Change PIN') : t('Create PIN')}
      footer={
        <Button block size="lg" loading={busy} onClick={() => void save()}>
          {t('Save PIN')}
        </Button>
      }
    >
      <div className="space-y-4">
        {hasPin && pinInput('pin-cur', 'Current PIN', current, setCurrent)}
        {pinInput('pin-new', 'New PIN (4–6 digits)', pin, setPin)}
        {pinInput('pin-conf', 'Confirm new PIN', confirmPin, setConfirmPin)}
        {error && <p className="text-sm font-semibold text-rose">{error}</p>}
      </div>
    </BottomSheet>
  );
}

/** A labelled on/off switch row. */
function SwitchRow({ id, title, sub, checked, busy, onChange }: { id: string; title: string; sub: string; checked: boolean; busy?: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-sm font-semibold">
          {title}
        </label>
        <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={busy}
        onClick={() => onChange(!checked)}
        className={`pressable relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-line'}`}
      >
        <span className={`absolute top-0.5 start-0.5 size-6 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5 rtl:-translate-x-5' : ''}`} />
      </button>
    </div>
  );
}

/**
 * Owner switches. New shops start simple (all off); each one adds a layer only when the shop
 * needs it. The server enforces the same switches, so turning one off really turns it off.
 */
function FeaturesSection() {
  const { features, hasPin } = useShop();
  const { withElevation } = useElevation();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [pinSheet, setPinSheet] = useState(false);

  const patch = async (key: 'feature_pin' | 'feature_shifts' | 'feature_credit_limits', value: boolean, done: string) => {
    setBusy(key);
    try {
      const send = () => api('/shop', { method: 'PATCH', body: { [key]: value } });
      // Switching PIN protection off is itself protected by the PIN.
      const ok = key === 'feature_pin' && !value ? await withElevation('Turn off PIN protection', send) : await send();
      if (ok === null) return;
      await qc.invalidateQueries({ queryKey: ['me'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(done);
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(null);
    }
  };

  const togglePin = (on: boolean) => {
    if (on && !hasPin) return setPinSheet(true); // create the PIN first, then switch on
    void patch('feature_pin', on, on ? 'PIN protection is on' : 'PIN protection is off');
  };

  return (
    <Card>
      <SectionTitle icon={<SlidersHorizontal className="size-5" />} title={t('Features')} sub={t('Keep it simple, or switch on extra controls as your shop grows.')} />
      <div className="divide-y divide-line">
        <SwitchRow
          id="f-pin"
          title={t('Counter PIN')}
          sub={t('Asks for your PIN before refunds, cost prices, bank edits, exports and day close. Locks the counter when idle.')}
          checked={features.pin}
          busy={busy === 'feature_pin'}
          onChange={togglePin}
        />
        <SwitchRow
          id="f-shifts"
          title={t('Cashier shifts')}
          sub={t('Cashiers start and end a shift with a cash count, so you see each handover.')}
          checked={features.shifts}
          busy={busy === 'feature_shifts'}
          onChange={(v) => void patch('feature_shifts', v, v ? 'Shifts are on' : 'Shifts are off')}
        />
        <SwitchRow
          id="f-limits"
          title={t('Credit limits')}
          sub={t('Set a maximum udhaar per customer. Going over needs your approval.')}
          checked={features.creditLimits}
          busy={busy === 'feature_credit_limits'}
          onChange={(v) => void patch('feature_credit_limits', v, v ? 'Credit limits are on' : 'Credit limits are off')}
        />
      </div>
      <ChangePinSheet
        open={pinSheet}
        onClose={() => setPinSheet(false)}
        hasPin={false}
        onSaved={() => void patch('feature_pin', true, 'PIN created and protection is on')}
      />
    </Card>
  );
}

/** Per-device: text size, contrast and light/dark. */
function DisplaySection() {
  const [prefs, setPrefs] = useState(getDisplayPrefs);
  const update = (p: typeof prefs) => {
    setPrefs(p);
    setDisplayPrefs(p);
  };
  return (
    <Card>
      <SectionTitle icon={<Moon className="size-5" />} title={t('Display')} sub={t('Saved on this phone only.')} />
      <div className="space-y-4">
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Languages className="size-4 text-ink-muted" /> {t('Language')}
          </p>
          <LanguagePicker />
        </div>
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Type className="size-4 text-ink-muted" />{' '}{t('Text size')}
          </p>
          <SegmentedControl<TextSize>
            value={prefs.size}
            onChange={(size) => update({ ...prefs, size })}
            options={[
              { value: 'normal', label: <span className="text-sm">{t('Normal')}</span> },
              { value: 'large', label: <span className="text-base">{t('Large')}</span> },
              { value: 'xl', label: <span className="text-lg">{t('Extra large')}</span> },
            ]}
          />
        </div>
        <SwitchRow
          id="d-contrast"
          title={t('High contrast')}
          sub={t('Darker text and stronger borders, easier to read in bright light.')}
          checked={prefs.contrast}
          onChange={(contrast) => update({ ...prefs, contrast })}
        />
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Contrast className="size-4 text-ink-muted" />{' '}{t('Light / dark mode')}
          </p>
          <ThemeToggle className="border-line" />
        </div>
      </div>
    </Card>
  );
}

function NotificationsSection({ isOwner }: { isOwner: boolean }) {
  const toast = useToast();
  const { state, subscribed, busy, enable, disable } = usePushNotifications();
  const message: Record<string, string> = {
    unsupported: t('This browser does not support push notifications.'),
    'needs-install': t('On iPhone, add DukaanOS to your Home Screen first (Share → Add to Home Screen), then turn on alerts.'),
    denied: t('Notifications are blocked. Allow them in your browser/site settings.'),
    'server-disabled': t('Push is not configured on the server yet (VAPID keys).'),
  };
  return (
    <Card>
      <SectionTitle
        icon={<Bell className="size-5" />}
        title={t('Payment alerts')}
        sub={isOwner ? t('Get a push + the DukaanOS chime when a customer uploads a payment screenshot or a sync needs review.') : t('Alerts go to the owner’s devices.')}
      />
      {message[state] && <p className="mb-3 rounded bg-muted p-3 text-sm text-ink-muted">{message[state]}</p>}
      <div className="grid grid-cols-2 gap-2">
        {subscribed ? (
          <Button variant="secondary" icon={<BellOff className="size-4" />} loading={busy} onClick={() => void disable()}>
            {t('Turn off')}
          </Button>
        ) : (
          <Button
            icon={<Bell className="size-4" />}
            loading={busy}
            disabled={!isOwner || ['unsupported', 'needs-install', 'denied'].includes(state)}
            onClick={async () => {
              try {
                if (await enable()) toast.success(t('Alerts on for this device'));
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
          >
            {t('Turn on alerts')}
          </Button>
        )}
        <Button
          variant="secondary"
          icon={<Music className="size-4" />}
          onClick={() => {
            unlockAudio();
            void playAlertChime();
          }}
        >
          {t('Test chime')}
        </Button>
      </div>
    </Card>
  );
}

function DataSection({ isOwner }: { isOwner: boolean }) {
  const { signOut } = useAuth();
  const { withElevation } = useElevation();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const exportCsv = async () => {
    setBusy(true);
    try {
      const res = await withElevation('Export khata CSV', () => api<Response>('/export/khata.csv', { raw: true }));
      if (!res) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `khata-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <SectionTitle icon={<Download className="size-5" />} title={t('Data')} />
      <div className="grid gap-2">
        {isOwner && (
          <Button variant="secondary" icon={<Download className="size-4" />} loading={busy} onClick={() => void exportCsv()}>
            {t('Export khata (CSV)')}
          </Button>
        )}
        <Button
          variant="danger-soft"
          icon={<LogOut className="size-4" />}
          onClick={() => {
            if (confirm(t('Sign out? Anything still queued on this device will be lost.'))) void signOut();
          }}
        >
          {t('Sign out & clear this device')}
        </Button>
      </div>
    </Card>
  );
}

function TeamLinkCard() {
  return (
    <Link to="/more/team" className="pressable flex items-center gap-3 rounded-md border border-line bg-card p-4">
      <Users className="size-5 text-primary" />
      <div className="flex-1">
        <p className="text-lg font-semibold">{t('Team & cashiers')}</p>
        <p className="text-xs text-ink-muted">{t('Invite cashiers, set shifts, turn access on or off')}</p>
      </div>
      <ChevronRight className="size-5 text-ink-muted" />
    </Link>
  );
}

function MyAccountCard({ name, shift }: { name: string | null; shift: string | null }) {
  return (
    <Card>
      <SectionTitle icon={<UserRound className="size-5" />} title={t('My account')} sub={t('Cashier access. Ask the owner to change your name or shift.')} />
      <div className="space-y-1 text-sm">
        <p>
          <span className="text-ink-muted">{t('Name:')}{' '}</span>
          <b>{name ?? '—'}</b>
        </p>
        <p>
          <span className="text-ink-muted">{t('Shift:')}{' '}</span>
          <b className="num">{shift ?? t('Not set')}</b>
        </p>
      </div>
    </Card>
  );
}

/** Sign-in details: optional username (anyone) and change password. */
function LoginDetailsCard({ username, email, isStaff }: { username: string | null; email: string | null; isStaff: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [value, setValue] = useState(username ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  useEffect(() => setValue(username ?? ''), [username]);
  const dirty = value.trim().toLowerCase() !== (username ?? '');

  const save = async () => {
    const v = value.trim().toLowerCase();
    if (v) {
      const r = usernameSchema.safeParse(v);
      if (!r.success) return setError(r.error.issues[0]!.message);
    } else if (isStaff) {
      return setError(t('Your account signs in with a username, so it can’t be empty'));
    }
    setBusy(true);
    setError(null);
    try {
      await api('/me/username', { method: 'PUT', body: { username: v || null } });
      await qc.invalidateQueries({ queryKey: ['me'] });
      toast.success(v ? t('You can now sign in as {a}', { a: v }) : 'Username removed');
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <SectionTitle
        icon={<KeyRound className="size-5" />}
        title={t('Sign-in details')}
        sub={isStaff ? t('You sign in with your username and password.') : t('Your email is your main login. A username is optional: you can sign in with either.')}
      />
      <div className="space-y-4">
        {email && (
          <p className="text-sm">
            <span className="text-ink-muted">{t('Email:')}{' '}</span>
            <b>{email}</b>
          </p>
        )}
        <Field label={t('Username')} hint={isStaff ? t('Required for your account') : t('Optional')} error={error} htmlFor="my-username">
          <div className="flex gap-2">
            <Input
              id="my-username"
              mono
              autoCapitalize="none"
              spellCheck={false}
              placeholder={t('e.g. sharma.store')}
              maxLength={24}
              value={value}
              invalid={!!error}
              onChange={(e) => {
                setValue(e.target.value.toLowerCase());
                setError(null);
              }}
            />
            <Button variant="secondary" disabled={!dirty} loading={busy} onClick={() => void save()}>
              {t('Save')}
            </Button>
          </div>
        </Field>
        <p className="-mt-2 text-xs text-ink-muted">{t('3–24 characters: letters, numbers, dot (.) and underscore (_)')}</p>
        <Button block variant="secondary" icon={<Lock className="size-4" />} onClick={() => setPwOpen(true)}>
          {t('Change password')}
        </Button>
      </div>
      <ChangePasswordSheet open={pwOpen} onClose={() => setPwOpen(false)} />
    </Card>
  );
}

function ChangePasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setPassword('');
      setConfirm('');
      setError(null);
    }
  }, [open]);

  const save = async () => {
    if (!passwordIsStrong(password)) return setError(t('Password does not meet all the rules below'));
    if (password !== confirm) return setError(t('Passwords do not match'));
    setBusy(true);
    try {
      await api('/me/password', { body: { password } });
      toast.success(t('Password changed'));
      onClose();
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      size="sm"
      title={t('Change password')}
      footer={
        <Button block size="lg" loading={busy} onClick={() => void save()}>
          {t('Save new password')}
        </Button>
      }
    >
      <div className="space-y-4">
        <div>
          <Field label={t('New password')} htmlFor="cp-new">
            <PasswordInput id="cp-new" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <PasswordChecklist password={password} />
        </div>
        <Field label={t('Confirm new password')} htmlFor="cp-confirm">
          <PasswordInput id="cp-confirm" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        {error && <p className="rounded bg-rose-tint p-3 text-sm font-semibold text-on-rose-tint">{error}</p>}
      </div>
    </BottomSheet>
  );
}
