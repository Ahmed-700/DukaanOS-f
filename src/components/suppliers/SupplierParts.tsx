import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileImage } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BillViewer } from '../../pages/ExpensesPage';
import { useElevation } from '../auth/PinLockModal';
import { BottomSheet } from '../ui/BottomSheet';
import { Button, Field, Input, Textarea } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { api, ApiError } from '../../lib/apiClient';
import { formatMoney, formatQty, toMinor } from '../../lib/currency';
import { relativeDay } from '../../lib/dates';
import { phoneSchema } from '../../lib/validators';
import type { PurchaseDetail, Supplier } from '../../types/api';
import { t } from '../../i18n';

export const useSuppliers = () =>
  useQuery({ queryKey: ['suppliers'], staleTime: 30_000, queryFn: async () => (await api<{ suppliers: Supplier[] }>('/suppliers')).suppliers });

/** Add or edit a supplier. */
export function SupplierFormSheet({
  open,
  onClose,
  supplier,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  supplier?: Supplier | null;
  onSaved?: (s: Supplier) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(supplier?.name ?? '');
    setPhone(supplier?.phone ?? '');
    setNotes(supplier?.notes ?? '');
    setErrors({});
  }, [open, supplier]);

  const save = async () => {
    const e = {
      // Business names can have digits and "&", so only length is checked here.
      name: name.trim() ? (name.trim().length > 80 ? 'Name is too long' : undefined) : 'Enter the supplier name',
      phone: phone.trim() ? phoneSchema.safeParse(phone).error?.issues[0]?.message : undefined,
    };
    setErrors(e);
    if (e.name || e.phone) return;
    setBusy(true);
    try {
      const body = { name: name.trim(), phone: phone.trim() ? phoneSchema.parse(phone) : null, notes: notes.trim() || null };
      const s = await api<Supplier>(supplier ? `/suppliers/${supplier.id}` : '/suppliers', { method: supplier ? 'PATCH' : 'POST', body });
      await qc.invalidateQueries({ queryKey: ['suppliers'] });
      if (supplier) await qc.invalidateQueries({ queryKey: ['supplier', supplier.id] });
      toast.success(supplier ? 'Supplier updated' : `${s.name} added`);
      onSaved?.(s);
      onClose();
    } catch (err) {
      const ae = err as ApiError;
      if (ae.code === 'ALREADY_EXISTS') setErrors({ name: ae.message });
      else toast.error(ae.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      title={supplier ? t('Edit supplier') : t('Add supplier')}
      footer={
        <Button block size="lg" loading={busy} onClick={() => void save()}>
          {supplier ? t('Save') : t('Add supplier')}
        </Button>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label={t('Supplier / company name')} error={errors.name} htmlFor="s-name">
          <Input id="s-name" data-autofocus maxLength={80} value={name} invalid={!!errors.name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. Madina Traders')} />
        </Field>
        <Field label={t('Mobile')} hint={t('Optional')} error={errors.phone} htmlFor="s-phone">
          <Input id="s-phone" mono inputMode="tel" value={phone} invalid={!!errors.phone} onChange={(e) => setPhone(e.target.value)} placeholder={t('03XX XXXXXXX')} />
        </Field>
        <Field label={t('Notes')} hint={t('Optional')} htmlFor="s-notes">
          <Textarea id="s-notes" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('Visit day, salesman name…')} />
        </Field>
        <button type="submit" className="hidden" />
      </form>
    </BottomSheet>
  );
}

/** Purchase details (unit costs are PIN-gated, so it asks first when PIN is on). */
export function PurchaseDetailSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { elevate } = useElevation();
  const [ready, setReady] = useState(false);
  const [billId, setBillId] = useState<string | null>(null);
  useEffect(() => {
    setReady(false);
    if (!id) return;
    void elevate('See purchase costs').then((ok) => (ok ? setReady(true) : onClose()));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = useQuery({ queryKey: ['purchase', id], enabled: !!id && ready, queryFn: () => api<PurchaseDetail>(`/purchases/${id}`) });
  const p = q.data?.purchase;

  return (
    <BottomSheet open={!!id && ready} onClose={onClose} title={p ? (p.supplier_name ?? t('Cash purchase')) : t('Purchase')} size="lg">
      {!q.data ? (
        q.isError ? <p className="text-sm text-rose">{(q.error as Error).message}</p> : <div className="skeleton h-40 rounded-md" />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-ink-muted">
            {relativeDay(p!.created_at)}
            {p!.bill_number && ` · Bill ${p!.bill_number}`}
            {p!.note && ` · ${p!.note}`}
          </p>
          <ul className="divide-y divide-line rounded-md border border-line">
            {q.data.items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-semibold">{i.name}</span>
                <span className="num shrink-0 text-ink-muted">
                  {formatQty(i.qty)} {i.unit} × {formatMoney(i.unit_cost)}
                </span>
                <span className="num w-24 shrink-0 text-end font-semibold">{formatMoney(i.line_total)}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-1 rounded-md bg-muted p-3 text-sm">
            <Row label={t('Total')} value={formatMoney(p!.total)} bold />
            {toMinor(p!.paid_cash) > 0 && <Row label={t('Paid cash')} value={formatMoney(p!.paid_cash)} />}
            {toMinor(p!.paid_bank) > 0 && <Row label={t('Paid bank')} value={formatMoney(p!.paid_bank)} />}
            {toMinor(p!.on_credit) > 0 && <Row label={t('On credit')} value={formatMoney(p!.on_credit)} />}
          </div>
          {q.data.bills.map((b) => (
            <Button key={b.id} variant="secondary" block icon={<FileImage className="size-4" />} onClick={() => setBillId(b.id)}>
              {t('View bill photo')}
            </Button>
          ))}
        </div>
      )}
      <BillViewer billId={billId} onClose={() => setBillId(null)} />
    </BottomSheet>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? 'font-semibold' : ''}`}>
      <span>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}
