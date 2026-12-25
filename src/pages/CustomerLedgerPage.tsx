import { ArrowLeft, CalendarClock, CloudUpload, FileText, ImagePlus, Pencil, Phone, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { CustomerFormSheet } from '../components/khata/CustomerFormSheet';
import { DueDateSheet } from '../components/khata/DueDateSheet';
import { daysLate, formatDue } from '../lib/dueDates';
import { AgingChip, CreditMeter } from '../components/khata/CustomerRow';
import { KhataEntryModal } from '../components/khata/KhataEntryModal';
import { StatementShareSheet } from '../components/khata/StatementShareSheet';
import { WhatsAppReminderBtn } from '../components/khata/WhatsAppReminderBtn';
import { StaffProofSheet } from '../components/khata/StaffProofSheet';
import { RefundModal } from '../components/pos/RefundModal';
import { FilterPills } from '../components/ui/FilterPills';
import { Button, Card, Pill } from '../components/ui/primitives';
import { SkeletonBlock, SkeletonList } from '../components/ui/SkeletonList';
import { useCustomerDetail, useCustomers, useShop } from '../hooks/useShopData';
import { ApiError } from '../lib/apiClient';
import { formatMinor, formatMoney, toMinor } from '../lib/currency';
import { relativeDay } from '../lib/dates';
import type { Customer, KhataEntry } from '../types/database';
import { ps, t } from '../i18n';

const ENTRY_LABEL: Record<string, string> = {
  credit: t('You gave'),
  payment: t('You got'),
  refund: t('Credit note'),
  reversal: t('Reversal'),
  adjustment: t('Adjustment'),
};

export default function CustomerLedgerPage() {
  const { id } = useParams();
  const creditLimitsOn = useShop().features.creditLimits;
  const navigate = useNavigate();
  const detail = useCustomerDetail(id);
  const local = useCustomers('all', '').data?.find((c) => c.id === id);
  const [entry, setEntry] = useState<'credit' | 'payment' | null>(null);
  const [tab, setTab] = useState<'entries' | 'bills' | 'proofs'>('entries');
  const [statementOpen, setStatementOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [proofOpen, setProofOpen] = useState(false);
  const [dueOpen, setDueOpen] = useState(false);
  const [refundId, setRefundId] = useState<string | null>(null);

  // Offline-created customers aren't on the server yet: fall back to the local copy.
  const notSynced = detail.error instanceof ApiError && detail.error.status === 404 && local?.pending;
  const customer: (Customer & { cnic?: string | null; notes?: string | null }) | undefined = detail.data?.customer ?? (notSynced || detail.isError ? local : undefined);

  if (detail.isLoading && !local) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-32 rounded-md" />
        <SkeletonList rows={4} />
      </div>
    );
  }
  if (!customer) {
    return (
      <Card className="text-center">
        <p className="font-semibold">{t('Customer not found')}</p>
        <Link to="/khata" className="mt-2 inline-block text-sm font-semibold text-primary">
          {t('Back to Khata')}
        </Link>
      </Card>
    );
  }

  const bal = toMinor(customer.current_balance);
  const entries: KhataEntry[] = detail.data?.entries ?? [];
  const pendingProofs = detail.data?.proofs.filter((p) => p.status === 'pending').length ?? 0;

  return (
    <div className="mx-auto max-w-3xl">
      <button type="button" onClick={() => navigate(-1)} className="pressable mb-3 flex items-center gap-1 text-sm font-semibold text-ink-muted">
        <ArrowLeft className="size-4" />{' '}{t('Back')}
      </button>

      {/* Passbook header */}
      <Card className="animate-rise-in">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink-muted">{t('Customer passbook')}</p>
            <h1 className="truncate font-display text-2xl leading-[30px]">{customer.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {customer.phone && (
                <a href={`tel:${customer.phone}`} className="num flex items-center gap-1 text-sm text-ink-muted">
                  <Phone className="size-3.5" /> {customer.phone}
                </a>
              )}
              <AgingChip aging={customer.aging} days={customer.aging_days} />
              {notSynced && (
                <Pill tone="amber">
                  <CloudUpload className="size-3" />{' '}{t('Not synced')}
                </Pill>
              )}
            </div>
          </div>
          <div className="text-end">
            <p className={`text-xs font-semibold ${bal > 0 ? 'text-rose dark:text-rose-accent' : bal < 0 ? 'text-cash dark:text-cash-accent' : 'text-ink-muted'}`}>
              {bal > 0 ? t('Due') : bal < 0 ? t('Advance') : t('Settled')}
            </p>
            <p className={`num whitespace-nowrap text-[1.75rem] font-bold leading-[34px] ${bal > 0 ? 'text-rose dark:text-rose-accent' : bal < 0 ? 'text-cash dark:text-cash-accent' : ''}`}>
              {formatMinor(Math.abs(bal))}
            </p>
          </div>
        </div>
        {creditLimitsOn && toMinor(customer.credit_limit) > 0 && (
          <div className="mt-3 space-y-1">
            <CreditMeter balance={customer.current_balance} limit={customer.credit_limit} />
            <p className="num text-xs text-ink-muted">{t('Credit limit')}{' '}{formatMoney(customer.credit_limit)}</p>
          </div>
        )}
        {bal > 0 && (
          <button
            type="button"
            disabled={!!notSynced}
            onClick={() => setDueOpen(true)}
            className={`pressable mt-3 flex w-full items-center gap-2 rounded px-3 py-2 text-start text-sm ${
              customer.due_date && daysLate(customer.due_date) > 0 ? 'bg-rose-tint text-on-rose-tint' : 'bg-muted'
            }`}
          >
            <CalendarClock className="size-4 shrink-0" />
            <span className="flex-1">
              {!customer.due_date ? (
                t('Set a pay-by date')
              ) : daysLate(customer.due_date) > 0 ? (
                <>
                  <b>{t('Pay-by date passed')}</b> ({formatDue(customer.due_date)}, {daysLate(customer.due_date)}{' '}{t('day')}{daysLate(customer.due_date) === 1 ? '' : ps()}{' '}{t('ago). Send a reminder below.')}
                </>
              ) : (
                <>
                  {t('Will pay by')}{' '}<b>{formatDue(customer.due_date)}</b>
                </>
              )}
            </span>
            <Pencil className="size-3.5 shrink-0 opacity-70" />
          </button>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setEditOpen(true)} disabled={!!notSynced}>
            {t('Edit')}
          </Button>
          <Button size="sm" variant="secondary" icon={<FileText className="size-3.5" />} onClick={() => setStatementOpen(true)} disabled={!!notSynced}>
            {t('Share statement')}
          </Button>
          <Button size="sm" variant="secondary" icon={<ImagePlus className="size-3.5" />} onClick={() => setProofOpen(true)} disabled={!!notSynced}>
            {t('Add payment proof')}
          </Button>
        </div>
      </Card>

      {/* Actions */}
      <Card className="mt-4">
        <div className="grid grid-cols-2 gap-3">
          <Button variant="rose" size="lg" onClick={() => setEntry('credit')}>
            {t('You Gave')}
          </Button>
          <Button variant="cash" size="lg" onClick={() => setEntry('payment')}>
            {t('You Got')}
          </Button>
        </div>
        <div className="mt-3">
          <WhatsAppReminderBtn customer={customer} />
        </div>
      </Card>

      {/* History */}
      <div className="mt-4">
        <FilterPills
          label={t('Ledger view')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'entries', label: t('Entries') },
            { value: 'bills', label: t('Bills'), count: detail.data?.invoices.length },
            { value: 'proofs', label: t('Proofs'), count: pendingProofs },
          ]}
        />
      </div>
      <div className="mt-3">
        {tab === 'entries' &&
          (entries.length ? (
            <ul className="divide-y divide-line rounded-md border border-line bg-card">
              {entries.map((e) => {
                const plus = e.entry_type === 'credit';
                return (
                  <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{e.note || (e.invoice_no ? `Bill #${e.invoice_no}` : ENTRY_LABEL[e.entry_type])}</p>
                      <p className="text-xs text-ink-muted">
                        {relativeDay(e.created_at)} · {ENTRY_LABEL[e.entry_type]}
                        {e.method === 'bank' ? t(' · Bank') : e.method === 'cash' ? t(' · Cash') : ''}
                        {e.pending && t(' · queued')}
                      </p>
                    </div>
                    <div className="text-end">
                      <p className={`num font-semibold ${plus ? 'text-rose dark:text-rose-accent' : 'text-cash dark:text-cash-accent'}`}>
                        {plus ? '+' : '−'}
                        {formatMoney(e.amount)}
                      </p>
                      <p className="num text-[0.6875rem] text-ink-muted">{t('Bal')}{' '}{formatMoney(e.balance_after)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-md border border-dashed border-line p-6 text-center text-sm text-ink-muted">{t('No entries yet')}</p>
          ))}
        {tab === 'bills' &&
          (detail.data?.invoices.length ? (
            <ul className="divide-y divide-line rounded-md border border-line bg-card">
              {detail.data.invoices.map((i) => (
                <li key={i.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{t('Bill #')}{i.invoice_no}</p>
                    <p className="text-xs text-ink-muted">
                      {relativeDay(i.created_at)}
                      {toMinor(i.paid_credit) > 0 && ` · ${formatMoney(i.paid_credit)} on khata`}
                    </p>
                  </div>
                  {i.status !== 'completed' && <Pill tone="amber">{i.status === 'refunded' ? t('Refunded') : t('Part refund')}</Pill>}
                  <p className="num font-semibold">{formatMoney(i.total)}</p>
                  <Button size="sm" variant="ghost" aria-label={t('Refund bill {a}', { a: i.invoice_no })} disabled={i.status === 'refunded'} onClick={() => setRefundId(i.id)}>
                    <RotateCcw className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-md border border-dashed border-line p-6 text-center text-sm text-ink-muted">{t('No bills for this customer')}</p>
          ))}
        {tab === 'proofs' &&
          (detail.data?.proofs.length ? (
            <ul className="divide-y divide-line rounded-md border border-line bg-card">
              {detail.data.proofs.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{p.source === 'owner_share' ? t('Shared by staff') : t('Uploaded by customer')}</p>
                    <p className="text-xs text-ink-muted">{relativeDay(p.created_at)}</p>
                  </div>
                  <Pill tone={p.status === 'approved' ? 'cash' : p.status === 'rejected' ? 'rose' : 'amber'}>{p.status}</Pill>
                  <p className="num font-semibold">{p.approved_amount || p.claimed_amount ? formatMoney(p.approved_amount ?? p.claimed_amount!) : '—'}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-md border border-dashed border-line p-6 text-center text-sm text-ink-muted">{t('No payment screenshots yet')}</p>
          ))}
      </div>

      <DueDateSheet customer={customer} open={dueOpen} onClose={() => setDueOpen(false)} />
      {entry && <KhataEntryModal open onClose={() => setEntry(null)} customer={customer} kind={entry} />}
      <StatementShareSheet open={statementOpen} onClose={() => setStatementOpen(false)} customer={customer} />
      <CustomerFormSheet open={editOpen} onClose={() => setEditOpen(false)} customer={customer} />
      <StaffProofSheet open={proofOpen} onClose={() => setProofOpen(false)} customer={customer} />
      <RefundModal invoiceId={refundId} onClose={() => setRefundId(null)} />
    </div>
  );
}
