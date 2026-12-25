import { Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useShop } from '../../hooks/useShopData';
import { api, ApiError } from '../../lib/apiClient';
import { toMinor } from '../../lib/currency';
import { shareText } from '../../lib/share';
import { reminderMessage } from '../../lib/whatsapp';
import type { ShareLinkResponse } from '../../types/api';
import type { Customer } from '../../types/database';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { LinkValidityPicker } from './LinkValidityPicker';
import { t } from '../../i18n';

/**
 * Reminder: balance + the shop's bank details + a read-only record link (/r/:token) with
 * Pay Now. The owner picks how long the link works (1–7 days) before sending. Offline →
 * sends without the link rather than failing.
 */
export function WhatsAppReminderBtn({ customer, block = true }: { customer: Customer; block?: boolean }) {
  const { shop } = useShop();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<number | null>(null);
  const [daysError, setDaysError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const due = toMinor(customer.current_balance) > 0;

  useEffect(() => {
    if (open) {
      setDays(null);
      setDaysError(null);
    }
  }, [open]);

  const start = () => {
    if (!shop?.bank_name || !shop.account_number) {
      toast.warning(t('Add your bank details in Settings first'));
      return;
    }
    setOpen(true);
  };

  const send = async () => {
    if (!shop) return;
    if (!customer.pending && !days) {
      setDaysError('Choose how many days the link stays active');
      return;
    }
    setBusy(true);
    try {
      let link: string | null = null;
      if (!customer.pending && days) {
        try {
          link = (await api<ShareLinkResponse>(`/customers/${customer.id}/share-link`, { body: { days, purpose: 'reminder' } })).url;
        } catch (e) {
          if (!(e instanceof ApiError && e.isNetwork)) throw e;
          toast.info(t('Offline: sending without the record link'));
        }
      }
      const text = reminderMessage({ shop, customerName: customer.name, balance: customer.current_balance, link, linkDays: days, dueDate: customer.due_date });
      const outcome = await shareText(text, { phone: customer.phone, prefer: customer.phone ? 'whatsapp' : 'native', title: t('Payment reminder') });
      if (outcome === 'copied') toast.success(t('Reminder copied: paste it in WhatsApp'));
      if (outcome === 'failed') toast.error(t('Could not open WhatsApp'));
      setOpen(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button block={block} variant="outline-cash" size="lg" disabled={!due} icon={<Send className="size-5" />} onClick={start}>
        {t('Send WhatsApp Reminder')}
      </Button>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        dismissible={!busy}
        size="sm"
        title={t('Send reminder')}
        footer={
          <Button block size="lg" variant="cash" loading={busy} icon={<Send className="size-5" />} onClick={() => void send()}>
            {t('Send on WhatsApp')}
          </Button>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-muted">
            {customer.name}{' '}{t('gets their balance, your bank details and a link to view their record and tap')}{' '}<b>{t('Pay Now')}</b>.
          </p>
          {customer.pending ? (
            <p className="rounded bg-amber-tint p-3 text-sm text-on-amber-tint">{t('This customer hasn’t synced yet, so the reminder goes without a link.')}</p>
          ) : (
            <LinkValidityPicker
              value={days}
              error={daysError}
              onChange={(d) => {
                setDays(d);
                setDaysError(null);
              }}
            />
          )}
        </div>
      </BottomSheet>
    </>
  );
}
