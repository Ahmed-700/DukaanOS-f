import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Pill as PillIcon, ShoppingBasket, Store } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { sanitizeAmount } from '../components/ui/NumericKeypadInput';
import { Button, Card, Field, Input, Pill, SegmentedControl } from '../components/ui/primitives';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../hooks/useAuth';
import { api, ApiError } from '../lib/apiClient';
import { reminderMessage } from '../lib/whatsapp';
import { bankFieldsSchema, fieldErrors, personNameSchema, pinSchema } from '../lib/validators';
import { t } from '../i18n';

const Step1 = z.object({
  name: z.string().trim().min(2, 'Shop name is too short').max(80),
  display_name: z.union([z.literal(''), personNameSchema]),
  opening_float: z.string().regex(/^(\d{1,10}(\.\d{1,2})?)?$/, 'Enter a valid amount'),
});

/** 2-step setup: shop → bank details (+ optional PIN). All four required fields per PRD. */
export default function OnboardingPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { signOut, session } = useAuth();
  const signupName = typeof session?.user.user_metadata?.full_name === 'string' ? session.user.user_metadata.full_name : '';
  const [step, setStep] = useState<1 | 2>(1);
  const [shopType, setShopType] = useState<'kirana' | 'medical' | 'general'>('kirana');
  const [s1, setS1] = useState({ name: '', display_name: signupName, opening_float: '' });
  const [bank, setBank] = useState({ bank_name: '', account_number: '', account_name: '' });
  const [pin, setPin] = useState('');
  const [errors, setErrors] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);

  const next = () => {
    const e = fieldErrors(Step1, s1);
    setErrors(e);
    if (!e) setStep(2);
  };

  const finish = async () => {
    const e = { ...(fieldErrors(bankFieldsSchema, bank) ?? {}), ...(pin && !pinSchema.safeParse(pin).success ? { pin: 'PIN must be 4–6 digits' } : {}) };
    setErrors(Object.keys(e).length ? e : null);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await api('/shops', {
        body: {
          name: s1.name.trim(),
          shop_type: shopType,
          display_name: s1.display_name.trim() || undefined,
          opening_float: s1.opening_float || '0',
          ...bankFieldsSchema.parse(bank),
        },
      });
      if (pin) await api('/pin', { body: { pin } }).catch(() => toast.warning(t('Shop created. Set your PIN in Settings')));
      await qc.invalidateQueries({ queryKey: ['me'] });
      toast.success(`${s1.name.trim()} is open!`);
      navigate('/', { replace: true });
    } catch (err) {
      const ae = err as ApiError;
      if (ae.details?.fields) setErrors(Object.fromEntries(ae.details.fields.map((f: any) => [f.path, f.message])));
      toast.error(ae.message);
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
        <p className="flex-1 text-lg font-semibold">{t('DukaanOS')}</p>
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
        <Card className="animate-rise-in md:p-6">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-2xl">{step === 1 ? t('2-Step Shop Setup') : t('Bank transfer details')}</h1>
            <Pill tone="primary">{t('Step')}{' '}{step}/2</Pill>
          </div>

          {step === 1 ? (
            <form
              className="mt-5 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                next();
              }}
            >
              <Field label={t('Shop name')} error={errors?.name} htmlFor="o-name">
                <Input id="o-name" autoFocus value={s1.name} maxLength={80} placeholder={t('e.g. Sharma Kiryana & General Store')} onChange={(e) => setS1({ ...s1, name: e.target.value })} invalid={!!errors?.name} />
              </Field>
              <SegmentedControl
                value={shopType}
                onChange={setShopType}
                options={[
                  { value: 'kirana', label: <><ShoppingBasket className="size-4" />{' '}{t('Kiryana')}</> },
                  { value: 'medical', label: <><PillIcon className="size-4" />{' '}{t('Medical')}</> },
                  { value: 'general', label: t('General') },
                ]}
              />
              <Field label={t('Your name')} hint={t('Optional')} error={errors?.display_name} htmlFor="o-owner">
                <Input id="o-owner" autoComplete="name" value={s1.display_name} maxLength={60} onChange={(e) => setS1({ ...s1, display_name: e.target.value })} invalid={!!errors?.display_name} />
              </Field>
              <Field label={t('Opening cash float')} hint={t('Cash kept in the drawer each morning')} error={errors?.opening_float} htmlFor="o-float">
                <Input id="o-float" mono inputMode="decimal" placeholder="2000" value={s1.opening_float} onChange={(e) => setS1({ ...s1, opening_float: sanitizeAmount(e.target.value) })} />
              </Field>
              <Button type="submit" block size="lg" icon={<ArrowRight className="size-5" />}>
                {t('Next')}
              </Button>
            </form>
          ) : (
            <form
              className="mt-5 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void finish();
              }}
            >
              <p className="text-sm text-ink-muted">{t('Customers see these in payment reminders so they can transfer straight to your account.')}</p>
              <Field label={t('Bank name')} error={errors?.bank_name} htmlFor="o-bank">
                <Input id="o-bank" autoFocus placeholder={t('e.g. Meezan Bank')} value={bank.bank_name} onChange={(e) => setBank({ ...bank, bank_name: e.target.value })} invalid={!!errors?.bank_name} />
              </Field>
              <Field label={t('Account number / IBAN')} error={errors?.account_number} htmlFor="o-acc">
                <Input id="o-acc" mono placeholder={t('PK36 MEZN 0000 0000 0000 0000')} value={bank.account_number} onChange={(e) => setBank({ ...bank, account_number: e.target.value.toUpperCase() })} invalid={!!errors?.account_number} />
              </Field>
              <Field label={t('Account title')} error={errors?.account_name} htmlFor="o-title">
                <Input id="o-title" placeholder={t('Name on the account')} value={bank.account_name} onChange={(e) => setBank({ ...bank, account_name: e.target.value })} invalid={!!errors?.account_name} />
              </Field>
              <Field label={t('Counter PIN')} hint={t('Recommended · 4–6 digits')} error={errors?.pin} htmlFor="o-pin">
                <Input id="o-pin" type="password" inputMode="numeric" mono autoComplete="off" className="tracking-[0.4em]" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} invalid={!!errors?.pin} />
              </Field>
              {bank.bank_name && bank.account_number && (
                <div className="rounded-md bg-[#e7ffdb] p-3 text-[0.8125rem] leading-5 text-slate-900 dark:bg-[#005c4b] dark:text-slate-50">
                  <pre className="whitespace-pre-wrap break-words font-sans">{reminderMessage({ shop: { name: s1.name || t('Your shop'), ...bank }, customerName: 'Ramesh', balance: '2450' })}</pre>
                </div>
              )}
              <div className="grid grid-cols-[auto_1fr] gap-2">
                <Button variant="secondary" size="lg" onClick={() => setStep(1)}>
                  {t('Back')}
                </Button>
                <Button type="submit" variant="cash" size="lg" loading={busy} icon={<ArrowRight className="size-5" />}>
                  {t('Finish & Open Shop')}
                </Button>
              </div>
            </form>
          )}
        </Card>
        <button type="button" onClick={() => void signOut()} className="mx-auto mt-4 block text-sm font-semibold text-ink-muted">
          {t('Use a different account')}
        </button>
      </main>
    </div>
  );
}
