import { CheckCircle2, CloudUpload, Copy, Plus, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { syncStore } from '../../db/syncEngine';
import { formatMinor, formatQty, toMinor } from '../../lib/currency';
import { copyText, shareText } from '../../lib/share';
import { receiptMessage } from '../../lib/whatsapp';
import { BottomSheet } from '../ui/BottomSheet';
import { Button, Input } from '../ui/primitives';
import { useToast } from '../ui/Toast';

export interface ReceiptData {
  client_tx_id: string;
  shopName: string;
  items: Array<{ name: string; qty: string; line_total: string }>;
  total: string;
  paid: { cash: string; bank: string; credit: string };
  customerName: string | null;
  customerPhone: string | null;
  balanceAfter: string | null;
}

/** Shown instantly after checkout (optimistic). Upgrades to "Bill #N" once the sale syncs. */
export function ReceiptSuccessSheet({ receipt, onNewSale }: { receipt: ReceiptData | null; onNewSale: () => void }) {
  const toast = useToast();
  const [invoiceNo, setInvoiceNo] = useState<number | null>(null);
  const [phone, setPhone] = useState('');

  useEffect(() => {
    setInvoiceNo(null);
    setPhone(receipt?.customerPhone ?? '');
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
          New sale
        </Button>
      }
    >
      <div className="flex flex-col items-center pb-2 pt-1 text-center">
        <CheckCircle2 className="mb-2 size-12 text-cash-accent" />
        <p className="num text-[1.75rem] font-bold leading-[34px]">{formatMinor(toMinor(receipt.total))}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted">
          {invoiceNo ? (
            <>Bill #{invoiceNo} saved</>
          ) : (
            <>
              <CloudUpload className="size-4 text-amber-accent" /> Saved on this device · syncing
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
        {toMinor(receipt.paid.cash) > 0 && <span className="rounded-full bg-cash-tint px-2.5 py-1 text-on-cash-tint">Cash {formatMinor(toMinor(receipt.paid.cash))}</span>}
        {toMinor(receipt.paid.bank) > 0 && <span className="rounded-full bg-primary-tint px-2.5 py-1 text-on-primary-tint">Bank {formatMinor(toMinor(receipt.paid.bank))}</span>}
        {toMinor(receipt.paid.credit) > 0 && <span className="rounded-full bg-rose-tint px-2.5 py-1 text-on-rose-tint">Khata {formatMinor(toMinor(receipt.paid.credit))}</span>}
      </div>

      <p className="mb-1.5 text-sm font-semibold">WhatsApp receipt</p>
      <div className="flex gap-2">
        <Input mono inputMode="tel" placeholder="03XX XXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Customer WhatsApp number" />
        <Button variant="cash" icon={<Send className="size-4" />} onClick={() => void shareText(text, { phone, prefer: phone ? 'whatsapp' : 'native', title: 'Receipt' })}>
          Send
        </Button>
        <Button variant="secondary" aria-label="Copy receipt" onClick={async () => (await copyText(text)) && toast.success('Receipt copied')}>
          <Copy className="size-4" />
        </Button>
      </div>
    </BottomSheet>
  );
}
