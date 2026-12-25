import { CalendarClock, CheckCircle2, CloudUpload, Copy, Plus, Printer, Send } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { setCustomerDueLocal } from '../../hooks/useShopData';
import { api, ApiError } from '../../lib/apiClient';
import { DUE_PRESETS, formatDue } from '../../lib/dueDates';
import { usePrintReceipt } from '../print/usePrintReceipt';
import { useEffect, useState } from 'react';
import { syncStore } from '../../db/syncEngine';
import { formatMinor, formatQty, toMinor } from '../../lib/currency';
import { copyText, shareText } from '../../lib/share';
import { receiptMessage } from '../../lib/whatsapp';
import { BottomSheet } from '../ui/BottomSheet';
import { Button, Input } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { t } from '../../i18n';

export interface ReceiptData {
  client_tx_id: string;
  shopName: string;
  createdAt: string;
  items: Array<{ name: string; qty: string; line_total: string }>;
  discount?: string | null;
  total: string;
  paid: { cash: string; bank: string; credit: string };
  customerName: string | null;
  customerPhone: string | null;
  customerId?: string | null;
  customerDue?: string | null;
  balanceAfter: string | null;
  servedBy?: string | null;
}

/** Shown instantly after checkout (optimistic). Upgrades to "Bill #N" once the sale syncs. */
export function ReceiptSuccessSheet({ receipt, onNewSale }: { receipt: ReceiptData | null; onNewSale: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { print, printing } = usePrintReceipt();
  const [invoiceNo, setInvoiceNo] = useState<number | null>(null);
  const [phone, setPhone] = useState('');
  const [due, setDue] = useState<string | null>(null);

  useEffect(() => {
    setInvoiceNo(null);
    setPhone(receipt?.customerPhone ?? '');
    setDue(receipt?.customerDue ?? null);
    if (!receipt) return;
    const early = syncStore.resultFor(receipt.client_tx_id);
    if (early?.invoice?.invoice_no) setInvoiceNo(early.invoice.invoice_no);
    return syncStore.onApplied((op, result) => {
      if (op.client_tx_id === receipt.client_tx_id && result?.invoice?.invoice_no) setInvoiceNo(result.invoice.invoice_no);
    });
  }, [receipt]);

  if (!receipt) return null;
  const text = receiptMessage({ shopName: receipt.shopName, invoiceNo, items: receipt.items, total: receipt.total, paid: receipt.paid, balanceAfter: receipt.balanceAfter });

  return (
    <BottomSheet
      open={!!receipt}
      onClose={onNewSale}
      footer={
        <Button block size="lg" icon={<Plus className="size-5" />} onClick={onNewSale} data-autofocus>
          {t('New sale')}
        </Button>
      }
    >
      <div className="flex flex-col items-center pb-2 pt-1 text-center">
        <CheckCircle2 className="mb-2 size-12 text-cash-accent" />
        <p className="num text-[1.75rem] font-bold leading-[34px]">{formatMinor(toMinor(receipt.total))}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted">
          {invoiceNo ? (
            <>{t('Bill #')}{invoiceNo}{' '}{t('saved')}</>
          ) : (
            <>
              <CloudUpload className="size-4 text-amber-accent" />{' '}{t('Saved on this device · syncing')}
            </>
          )}
          {receipt.customerName && <> · {receipt.customerName}</>}
        </p>
      </div>

      <ul className="my-3 divide-y divide-line rounded-md border border-line px-3 text-sm">
        {receipt.items.map((i, idx) => (
          <li key={idx} className="flex justify-between gap-3 py-2">
            <span className="truncate">
              {i.name} <span className="num text-ink-muted">× {formatQty(i.qty)}</span>
            </span>
            <span className="num font-semibold">{formatMinor(toMinor(i.line_total))}</span>
          </li>
        ))}
      </ul>
      <div className="mb-4 flex flex-wrap justify-center gap-2 text-xs font-semibold">
        {toMinor(receipt.paid.cash) > 0 && <span className="rounded-full bg-cash-tint px-2.5 py-1 text-on-cash-tint">{t('Cash')}{' '}{formatMinor(toMinor(receipt.paid.cash))}</span>}
        {toMinor(receipt.paid.bank) > 0 && <span className="rounded-full bg-primary-tint px-2.5 py-1 text-on-primary-tint">{t('Bank')}{' '}{formatMinor(toMinor(receipt.paid.bank))}</span>}
        {toMinor(receipt.paid.credit) > 0 && <span className="rounded-full bg-rose-tint px-2.5 py-1 text-on-rose-tint">{t('Khata')}{' '}{formatMinor(toMinor(receipt.paid.credit))}</span>}
      </div>

      {receipt.customerId && toMinor(receipt.paid.credit) > 0 && (
        <div className="mb-4 rounded-md bg-muted p-3">
          <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <CalendarClock className="size-4 text-ink-muted" />
            {due ? <>{t('Pay by')}{' '}{formatDue(due)}</> : t('When will they pay?')}
          </p>
          <div className="flex flex-wrap gap-2">
            {DUE_PRESETS.map((p) => {
              const d = p.date();
              return (
                <button
                  key={p.key}
                  type="button"
                  className={`pressable h-9 rounded-full border px-3 text-sm font-semibold ${due === d ? 'border-primary bg-primary-tint text-on-primary-tint' : 'border-line bg-card'}`}
                  onClick={async () => {
                    try {
                      await api(`/customers/${receipt.customerId}`, { method: 'PATCH', body: { due_date: d } });
                      await setCustomerDueLocal(qc, receipt.customerId!, d);
                      setDue(d);
                    } catch (e) {
                      const ae = e as ApiError;
                      // The sale may still be syncing (new customer) or the phone is offline.
                      toast.error(ae.isNetwork || ae.status === 404 ? 'Set the date from the customer’s khata once this bill has synced.' : ae.message);
                    }
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="mb-4 grid grid-cols-[1fr_auto] gap-2">
        <Button
          variant="secondary"
          icon={<Printer className="size-4" />}
          loading={printing}
          onClick={() =>
            void print({
              shopName: receipt.shopName,
              invoiceNo,
              createdAt: receipt.createdAt,
              items: receipt.items,
              discount: receipt.discount,
              total: receipt.total,
              paid: receipt.paid,
              customerName: receipt.customerName,
              balanceAfter: receipt.balanceAfter,
              servedBy: receipt.servedBy,
            })
          }
        >
          {t('Print receipt')}
        </Button>
        <Link to="/more/settings#printer" className="pressable grid place-items-center rounded px-3 text-xs font-semibold text-ink-muted underline">
          {t('Printer setup')}
        </Link>
      </div>

      <p className="mb-1.5 text-sm font-semibold">{t('WhatsApp receipt')}</p>
      <div className="flex gap-2">
        <Input mono inputMode="tel" placeholder={t('03XX XXXXXXX')} value={phone} onChange={(e) => setPhone(e.target.value)} aria-label={t('Customer WhatsApp number')} />
        <Button variant="cash" icon={<Send className="size-4" />} onClick={() => void shareText(text, { phone, prefer: phone ? 'whatsapp' : 'native', title: t('Receipt') })}>
          {t('Send')}
        </Button>
        <Button variant="secondary" aria-label={t('Copy receipt')} onClick={async () => (await copyText(text)) && toast.success(t('Receipt copied'))}>
          <Copy className="size-4" />
        </Button>
      </div>
    </BottomSheet>
  );
}
