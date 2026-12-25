import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Copy, Hourglass, Landmark, Store, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { PhotoSourcePicker } from '../components/upload/PhotoSourcePicker';
import { BottomSheet } from '../components/ui/BottomSheet';
import { NumericKeypadInput } from '../components/ui/NumericKeypadInput';
import { Button, Card, Input, Pill } from '../components/ui/primitives';
import { SkeletonBlock } from '../components/ui/SkeletonList';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { api, ApiError } from '../lib/apiClient';
import { formatMinor, formatMoney, setCurrency, toMinor } from '../lib/currency';
import { formatDue } from '../lib/dueDates';
import { fullDate, relativeDay, shortDate, dateLocale } from '../lib/dates';
import type { CompressedImage } from '../lib/imageCompressor';
import { copyText } from '../lib/share';
import type { PublicRecordResponse } from '../types/api';
import { LanguagePicker } from '../components/ui/LanguagePicker';
import { ps, t } from '../i18n';

const LABEL: Record<string, string> = { credit: t('Purchase on credit'), payment: t('Payment'), refund: t('Credit note'), reversal: t('Reversal'), adjustment: t('Adjustment') };

/** "2d 23h left" / "5 hours left" / "12 min left" */
function timeLeft(ms: number) {
  const h = ms / 3_600_000;
  if (h >= 24) return `${Math.floor(h / 24)}d ${Math.floor(h % 24)}h left`;
  if (h >= 1) return `${Math.floor(h)} hour${Math.floor(h) === 1 ? '' : ps()} left`;
  return t('{a} min left', { a: Math.max(1, Math.ceil(ms / 60_000)) });
}

/**
 * Customer-facing, read-only, no login. Valid for the 1–7 days the shop chose when sending
 * it; the server enforces expiry by the database clock, this page only displays it.
 */
export default function PublicRecordPage() {
  const { token = '' } = useParams();
  const qc = useQueryClient();
  const [now, setNow] = useState(Date.now());
  const [payOpen, setPayOpen] = useState(false);
  const q = useQuery({
    queryKey: ['public-record', token],
    retry: false,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const r = await api<PublicRecordResponse>(`/public/records/${encodeURIComponent(token)}`, { auth: false });
      setCurrency(r.currency_code);
      return r;
    },
  });

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  const expired = (q.error instanceof ApiError && q.error.status === 410) || (q.data && Date.parse(q.data.expires_at) <= now);
  const remaining = q.data ? Math.max(0, Date.parse(q.data.expires_at) - now) : 0;
  const canPay = !!q.data && !expired && toMinor(q.data.current_balance) > 0;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center gap-3 border-b border-line px-4">
        <div className="grid size-8 place-items-center rounded-md bg-primary text-white">
          <Store className="size-4" />
        </div>
        <p className="flex-1 truncate text-lg font-semibold">{q.data?.shop_name ?? t('DukaanOS')}</p>
        {q.data && !expired && (
          <Pill tone={remaining < 12 * 3_600_000 ? 'amber' : 'muted'}>
            <Clock className="size-3" /> {timeLeft(remaining)}
          </Pill>
        )}
        <LanguagePicker compact />
        <ThemeToggle />
      </header>

      <main className={`mx-auto w-full max-w-md flex-1 space-y-4 px-4 py-5 ${canPay ? 'pb-28' : ''}`}>
        {q.isLoading ? (
          <>
            <SkeletonBlock className="h-48 rounded-md" />
            <SkeletonBlock className="h-40 rounded-md" />
          </>
        ) : expired ? (
          <Card className="animate-rise-in py-10 text-center">
            <Hourglass className="mx-auto mb-3 size-10 text-ink-muted" />
            <h1 className="font-display text-2xl">{t('This link has expired')}</h1>
            <p className="mx-auto mt-2 max-w-xs text-sm text-ink-muted">{t('For your privacy, record links only work for a few days. Ask the shop to send you a new one.')}</p>
          </Card>
        ) : q.isError || !q.data ? (
          <Card className="text-center text-sm text-rose">{(q.error as Error)?.message ?? t('Could not open this record')}</Card>
        ) : (
          <RecordBody data={q.data} onPay={() => setPayOpen(true)} canPay={canPay} />
        )}
      </main>

      {canPay && (
        <div className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card px-4 py-3">
          <div className="mx-auto max-w-md">
            <Button block size="lg" variant="cash" icon={<Wallet className="size-5" />} onClick={() => setPayOpen(true)}>
              {t('Pay Now ·')}{' '}{formatMoney(q.data!.current_balance)}
            </Button>
          </div>
        </div>
      )}

      {q.data && (
        <PaySheet
          open={payOpen}
          onClose={() => setPayOpen(false)}
          data={q.data}
          token={token}
          onUploaded={() => void qc.invalidateQueries({ queryKey: ['public-record', token] })}
        />
      )}

      <footer className={`py-4 text-center text-xs text-ink-muted ${canPay ? 'pb-28' : ''}`}>
        {t('Read-only record · powered by DukaanOS ·')}{' '}
        <Link to="/privacy" className="underline">
          {t('Privacy')}
        </Link>
      </footer>
    </div>
  );
}

function RecordBody({ data, onPay, canPay }: { data: PublicRecordResponse; onPay: () => void; canPay: boolean }) {
  const bal = toMinor(data.current_balance);
  const pending = toMinor(data.summary.pending);
  const paid = toMinor(data.summary.paid) + toMinor(data.summary.credit_notes);
  return (
    <>
      {/* Summary */}
      <Card className="animate-rise-in">
        <p className="text-xs font-semibold text-ink-muted">{t('Account of')}</p>
        <h1 className="font-display text-2xl">{data.customer_name}</h1>

        <div className={`mt-4 rounded-md p-4 ${bal > 0 ? 'bg-rose-tint text-on-rose-tint' : 'bg-cash-tint text-on-cash-tint'}`}>
          <p className="text-sm font-semibold">{bal > 0 ? t('Balance due') : bal < 0 ? t('Advance with shop') : t('All settled')}</p>
          <p className="num text-4xl font-bold tracking-[-0.5px]">{formatMinor(Math.abs(bal))}</p>
          {bal > 0 && data.due_date && <p className="mt-1 text-sm font-semibold">{t('Please pay by')}{' '}{formatDue(data.due_date)}</p>}
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded bg-muted p-3">
            <dt className="text-xs text-ink-muted">{t('Total amount')}</dt>
            <dd className="num font-semibold">{formatMoney(data.summary.billed)}</dd>
          </div>
          <div className="rounded bg-muted p-3">
            <dt className="text-xs text-ink-muted">{t('Amount paid')}</dt>
            <dd className="num font-semibold text-cash dark:text-cash-accent">{formatMinor(paid)}</dd>
          </div>
        </dl>
        {pending > 0 && (
          <p className="mt-2 rounded bg-amber-tint p-2.5 text-sm text-on-amber-tint">
            <b className="num">{formatMinor(pending)}</b>{' '}{t('sent by you is waiting for the shop to confirm.')}
          </p>
        )}

        {canPay && (
          <Button block size="lg" variant="cash" className="mt-4" icon={<Wallet className="size-5" />} onClick={onPay}>
            {t('Pay Now')}
          </Button>
        )}
      </Card>

      {/* Uploads via this link */}
      {data.proofs.length > 0 && (
        <Card>
          <h2 className="mb-2 text-base font-semibold">{t('Your payment receipts')}</h2>
          <ul className="space-y-2 text-sm">
            {data.proofs.map((p, i) => (
              <li key={i} className="flex items-center justify-between">
                <span className="text-ink-muted">{relativeDay(p.created_at)}</span>
                <span className="flex items-center gap-2">
                  <span className="num font-semibold">{p.claimed_amount ? formatMoney(p.claimed_amount) : '—'}</span>
                  <Pill tone={p.status === 'approved' ? 'cash' : p.status === 'rejected' ? 'rose' : 'amber'}>
                    {p.status === 'pending' ? t('Waiting for shop') : p.status === 'approved' ? t('Confirmed') : t('Not accepted')}
                  </Pill>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Statement period or recent history */}
      <Card>
        <h2 className="text-base font-semibold">{data.period ? t('Statement') : t('Recent history')}</h2>
        {data.period && (
          <>
            <p className="text-xs text-ink-muted">
              {data.period.from ? shortDate(data.period.from) : t('Start')} – {data.period.to ? fullDate(data.period.to) : 'today'}
            </p>
            <div className="mt-2 flex justify-between rounded bg-muted px-3 py-2 text-sm">
              <span>{t('Opening balance')}</span>
              <span className="num font-semibold">{formatMoney(data.period.opening_balance)}</span>
            </div>
          </>
        )}
        {data.entries.length ? (
          <ul className="mt-1 divide-y divide-line">
            {data.entries.map((e, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-semibold">
                    {LABEL[e.entry_type]}
                    {e.invoice_no ? ` · Bill #${e.invoice_no}` : ''}
                  </p>
                  <p className="text-xs text-ink-muted">{relativeDay(e.created_at)}</p>
                </div>
                <p className={`num font-semibold ${e.entry_type === 'credit' ? 'text-rose dark:text-rose-accent' : 'text-cash dark:text-cash-accent'}`}>
                  {e.entry_type === 'credit' ? '+' : '−'}
                  {formatMoney(e.amount)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-ink-muted">{t('No entries')}{' '}{data.period ? t('in this period') : 'yet'}.</p>
        )}
        {data.period && (
          <div className="mt-1 flex justify-between rounded bg-muted px-3 py-2 text-sm font-semibold">
            <span>{t('Closing balance')}</span>
            <span className="num">{formatMoney(data.period.closing_balance)}</span>
          </div>
        )}
      </Card>
      <p className="text-center text-xs text-ink-muted">{t('Link valid until')}{' '}{new Date(data.expires_at).toLocaleString(dateLocale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
    </>
  );
}

/** Pay Now: bank details → photo of the receipt (camera or gallery) → amount → send for approval. */
function PaySheet({
  open,
  onClose,
  data,
  token,
  onUploaded,
}: {
  open: boolean;
  onClose: () => void;
  data: PublicRecordResponse;
  token: string;
  onUploaded: () => void;
}) {
  const bal = toMinor(data.current_balance);
  const [img, setImg] = useState<CompressedImage | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDone(false);
      setError(null);
      setNote('');
      setAmount(bal > 0 ? (bal / 100).toFixed(2).replace(/\.00$/, '') : '');
    }
  }, [open, bal]);

  const copy = async (k: string, v: string) => {
    if (await copyText(v)) {
      setCopied(k);
      setTimeout(() => setCopied(null), 1500);
    }
  };

  const submit = async () => {
    if (!img) return setError(t('Add a photo of your payment receipt'));
    if (!(toMinor(amount || '0') > 0)) return setError(t('Enter the amount you paid'));
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('claimed_amount', amount);
      if (note.trim()) form.append('note', note.trim());
      form.append('photo', img.blob, img.type === 'image/webp' ? 'receipt.webp' : 'receipt.jpg');
      await api(`/public/records/${encodeURIComponent(token)}/proofs`, { form, auth: false });
      img.revoke();
      setImg(null);
      setDone(true);
      onUploaded();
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
      title={done ? undefined : t('Pay Now')}
      footer={
        done ? (
          <Button block size="lg" onClick={onClose}>
            {t('Done')}
          </Button>
        ) : (
          <Button block size="lg" variant="cash" loading={busy} onClick={() => void submit()}>
            {t('Send receipt to shop')}
          </Button>
        )
      }
    >
      {done ? (
        <div className="py-6 text-center">
          <CheckCircle2 className="mx-auto mb-3 size-12 text-cash-accent" />
          <p className="text-lg font-semibold">{t('Receipt sent')}</p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-ink-muted">
            {data.shop_name}{' '}{t('will check it and update your balance. You can see the status on this page.')}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Step 1 */}
          <section>
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <span className="grid size-6 place-items-center rounded-full bg-primary text-xs text-white">1</span>
              {t('Transfer')}{' '}{bal > 0 ? <span className="num">{formatMinor(bal)}</span> : t('the amount')}{' '}{t('to')}
            </p>
            {data.bank_name && data.account_number ? (
              <dl className="space-y-2 text-sm">
                {[
                  ['Bank', data.bank_name],
                  ['Account title', data.account_name ?? ''],
                  ['Account no.', data.account_number],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center gap-3 rounded bg-muted px-3 py-2">
                    <Landmark className="size-4 shrink-0 text-ink-muted" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs text-ink-muted">{k}</dt>
                      <dd className={`break-all font-semibold ${k === 'Account no.' ? 'num' : ''}`}>{v}</dd>
                    </div>
                    <button type="button" aria-label={`Copy ${k}`} onClick={() => void copy(k!, v!)} className="pressable grid size-10 shrink-0 place-items-center rounded-full hover:bg-line">
                      {copied === k ? <CheckCircle2 className="size-4 text-cash-accent" /> : <Copy className="size-4" />}
                    </button>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="rounded bg-muted p-3 text-sm text-ink-muted">{t('Ask the shop for their bank details.')}</p>
            )}
          </section>

          {/* Step 2 */}
          <section>
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <span className="grid size-6 place-items-center rounded-full bg-primary text-xs text-white">2</span>
              {t('Add a photo of your payment receipt')}
            </p>
            {img ? (
              <div className="relative overflow-hidden rounded-md border border-line bg-muted">
                <img src={img.url} alt={t('Your payment receipt')} className="mx-auto max-h-60 w-auto object-contain" />
                <button
                  type="button"
                  onClick={() => {
                    img.revoke();
                    setImg(null);
                  }}
                  className="absolute end-2 top-2 rounded-full bg-card px-3 py-1 text-xs font-semibold shadow"
                >
                  {t('Change photo')}
                </button>
              </div>
            ) : (
              <PhotoSourcePicker label={t('Take a photo of the receipt, or pick it from your gallery')} onConfirm={setImg} />
            )}
          </section>

          {/* Step 3 */}
          <section className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className="grid size-6 place-items-center rounded-full bg-primary text-xs text-white">3</span>
              {t('Confirm the amount you paid')}
            </p>
            <NumericKeypadInput tone="cash" value={amount} onChange={setAmount} />
            <Input placeholder={t('Note (optional), e.g. transaction ID')} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </section>

          {error && (
            <p role="alert" className="rounded bg-rose-tint p-3 text-sm font-semibold text-on-rose-tint">
              {error}
            </p>
          )}
          <p className="text-xs text-ink-muted">{t('Your balance changes only after the shop confirms the payment.')}</p>
        </div>
      )}
    </BottomSheet>
  );
}
