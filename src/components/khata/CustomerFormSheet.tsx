import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { putOne } from '../../db/indexedDb';
import { enqueue } from '../../db/syncEngine';
import { useShop } from '../../hooks/useShopData';
import { api, ApiError } from '../../lib/apiClient';
import { cnicSchema, fieldErrors, formatCnicInput, phoneSchema, uuid } from '../../lib/validators';
import type { Customer } from '../../types/database';
import { BottomSheet } from '../ui/BottomSheet';
import { sanitizeAmount } from '../ui/NumericKeypadInput';
import { Button, Field, Input, Textarea } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { t } from '../../i18n';

const Schema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(80),
  phone: z.union([z.literal(''), phoneSchema]),
  cnic: z.union([z.literal(''), cnicSchema]),
  credit_limit: z.string().regex(/^\d{0,10}(\.\d{1,2})?$/, 'Enter a valid amount'),
  notes: z.string().max(500),
});

/** Create (works offline via the outbox) or edit (online) a customer. */
export function CustomerFormSheet({
  open,
  onClose,
  customer,
  onCreated,
  initialName = '',
}: {
  open: boolean;
  onClose: () => void;
  customer?: (Customer & { cnic?: string | null; notes?: string | null }) | null;
  onCreated?: (c: Customer) => void;
  initialName?: string;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const { role, features } = useShop();
  const [form, setForm] = useState({ name: '', phone: '', cnic: '', credit_limit: '', notes: '' });
  const [errors, setErrors] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors(null);
    setForm({
      name: customer?.name ?? initialName,
      phone: customer?.phone ?? '',
      cnic: customer?.cnic ?? '',
      credit_limit: customer && Number(customer.credit_limit) > 0 ? String(Number(customer.credit_limit)) : '',
      notes: customer?.notes ?? '',
    });
  }, [open, customer, initialName]);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    const errs = fieldErrors(Schema, form);
    setErrors(errs);
    if (errs) return;
    const parsed = Schema.parse(form);
    setSaving(true);
    try {
      if (customer) {
        const patch: Record<string, unknown> = {
          name: parsed.name,
          phone: parsed.phone || null,
          cnic: parsed.cnic || null,
          notes: parsed.notes || null,
        };
        if (role === 'owner' && features.creditLimits) patch.credit_limit = parsed.credit_limit || '0';
        await api(`/customers/${customer.id}`, { method: 'PATCH', body: patch });
        await qc.invalidateQueries({ queryKey: ['customer', customer.id] });
        await qc.invalidateQueries({ queryKey: ['customers'] });
        toast.success(t('Customer updated'));
      } else {
        const id = uuid();
        const local: Customer = {
          id,
          name: parsed.name,
          phone: parsed.phone || null,
          cnic: parsed.cnic || null,
          current_balance: '0.00',
          credit_limit: parsed.credit_limit || '0.00',
          last_credit_at: null,
          aging: null,
          aging_days: null,
          pending: true,
        };
        await putOne('customers', local);
        qc.setQueriesData<Customer[]>({ queryKey: ['customers'] }, (rows) => (rows ? [local, ...rows] : rows));
        await enqueue(
          {
            type: 'customer_create',
            client_tx_id: id,
            device_created_at: new Date().toISOString(),
            name: parsed.name,
            phone: parsed.phone || null,
            cnic: parsed.cnic || null,
            credit_limit: parsed.credit_limit || '0',
          },
          t('New customer: {a}', { a: parsed.name }),
        );
        onCreated?.(local);
        toast.success(`${parsed.name} added`);
      }
      onClose();
    } catch (e) {
      const err = e as ApiError;
      if (err.details?.fields) setErrors(Object.fromEntries(err.details.fields.map((f: any) => [f.path, f.message])));
      toast.error(err.message ?? 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!saving}
      title={customer ? t('Edit customer') : t('New customer')}
      footer={
        <Button block size="lg" loading={saving} onClick={() => void save()}>
          {customer ? t('Save changes') : t('Add customer')}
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
        <Field label={t('Name')} error={errors?.name} htmlFor="c-name">
          <Input id="c-name" data-autofocus value={form.name} onChange={(e) => set('name')(e.target.value)} invalid={!!errors?.name} autoComplete="off" />
        </Field>
        <Field label={t('Mobile (WhatsApp)')} hint={t('Optional')} error={errors?.phone} htmlFor="c-phone">
          <Input id="c-phone" mono inputMode="tel" placeholder={t('03XX XXXXXXX')} value={form.phone} onChange={(e) => set('phone')(e.target.value)} invalid={!!errors?.phone} />
        </Field>
        <Field label={t('CNIC')} hint={t('Optional')} error={errors?.cnic} htmlFor="c-cnic">
          <Input id="c-cnic" mono inputMode="numeric" placeholder={t('XXXXX-XXXXXXX-X')} value={form.cnic} onChange={(e) => set('cnic')(formatCnicInput(e.target.value))} invalid={!!errors?.cnic} />
        </Field>
        {features.creditLimits && (
        <Field
          label={t('Credit limit')}
          hint={role === 'owner' ? t('Leave empty for no limit') : t('Owner only')}
          error={errors?.credit_limit}
          htmlFor="c-limit"
        >
          <Input
            id="c-limit"
            mono
            inputMode="decimal"
            placeholder="e.g. 5000"
            disabled={!!customer && role !== 'owner'}
            value={form.credit_limit}
            onChange={(e) => set('credit_limit')(sanitizeAmount(e.target.value))}
            invalid={!!errors?.credit_limit}
          />
        </Field>
        )}
        {customer && (
          <Field label={t('Notes')} hint={t('Optional')} htmlFor="c-notes">
            <Textarea id="c-notes" value={form.notes} maxLength={500} onChange={(e) => set('notes')(e.target.value)} />
          </Field>
        )}
        <button type="submit" className="hidden" />
      </form>
    </BottomSheet>
  );
}
