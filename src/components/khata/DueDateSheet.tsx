import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { setCustomerDueLocal } from '../../hooks/useShopData';
import { api, ApiError } from '../../lib/apiClient';
import type { Customer } from '../../types/database';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { DueDatePicker } from './DueDatePicker';
import { t } from '../../i18n';

/** Set, change or clear a customer's "pay by" date. */
export function DueDateSheet({ customer, open, onClose }: { customer: Customer; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setValue(customer.due_date ?? null);
  }, [open, customer.due_date]);

  const save = async () => {
    setBusy(true);
    try {
      await api(`/customers/${customer.id}`, { method: 'PATCH', body: { due_date: value } });
      await setCustomerDueLocal(qc, customer.id, value);
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(value ? 'Pay-by date saved' : 'Pay-by date removed');
      onClose();
    } catch (e) {
      const ae = e as ApiError;
      toast.error(ae.isNetwork ? 'You’re offline. Try again when connected.' : ae.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      title={`Pay-by date · ${customer.name}`}
      footer={
        <Button block size="lg" loading={busy} disabled={value === (customer.due_date ?? null)} onClick={() => void save()}>
          {t('Save')}
        </Button>
      }
    >
      <DueDatePicker value={value} onChange={setValue} label={t('Will pay by')} />
    </BottomSheet>
  );
}
