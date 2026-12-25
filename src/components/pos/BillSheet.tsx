import { useQuery } from '@tanstack/react-query';
import { Printer, RotateCcw, Send } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useShop } from '../../hooks/useShopData';
import { api } from '../../lib/apiClient';
import { formatMoney, formatQty, toMinor } from '../../lib/currency';
import { relativeDay } from '../../lib/dates';
import { shareText } from '../../lib/share';
import { receiptMessage } from '../../lib/whatsapp';
import type { InvoiceDetailResponse } from '../../types/api';
import { usePrintReceipt } from '../print/usePrintReceipt';
import { BottomSheet } from '../ui/BottomSheet';
import { Button, Pill } from '../ui/primitives';
import { RefundModal } from './RefundModal';
import { t } from '../../i18n';

/** Any past bill: items, payments, reprint, resend on WhatsApp, credit note. */
export function BillSheet({ invoiceId, onClose }: { invoiceId: string | null; onClose: () => void }) {
  const { shop, can } = useShop();
  const { print, printing } = usePrintReceipt();
  const [refundId, setRefundId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['invoice', invoiceId], enabled: !!invoiceId, queryFn: () => api<InvoiceDetailResponse>(`/invoices/${invoiceId}`) });
  const inv = q.data?.invoice;
  const items = (q.data?.items ?? []).map((i) => ({ name: i.name, qty: i.qty, line_total: i.line_total }));
  const paid = inv ? { cash: inv.paid_cash, bank: inv.paid_bank, credit: inv.paid_credit } : { cash: '0', bank: '0', credit: '0' };

  return (
    <BottomSheet open={!!invoiceId} onClose={onClose} size="lg" title={inv ? `Bill #${inv.invoice_no}` : t('Bill')}>
      {!inv ? (
        q.isError ? <p className="text-sm text-rose">{(q.error as Error).message}</p> : <div className="skeleton h-48 rounded-md" />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-ink-muted">
            {relativeDay(inv.created_at)}
            {inv.customer_name && (
              <>
                {' · '}
                {inv.customer_id ? (
                  <Link to={`/khata/${inv.customer_id}`} className="font-semibold text-primary underline" onClick={onClose}>
                    {inv.customer_name}
                  </Link>
                ) : (
                  inv.customer_name
                )}
              </>
            )}
            {inv.status !== 'completed' && (
              <>
                {' '}
                <Pill tone="amber">{inv.status.replace('_', ' ')}</Pill>
              </>
            )}
          </p>
          <ul className="divide-y divide-line rounded-md border border-line">
            {q.data!.items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-semibold">{i.name}</span>
                <span className="num shrink-0 text-ink-muted">× {formatQty(i.qty)}</span>
                <span className="num w-24 shrink-0 text-end font-semibold">{formatMoney(i.line_total)}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-1 rounded-md bg-muted p-3 text-sm">
            {toMinor(inv.discount) > 0 && <Line label={t('Discount')} value={`−${formatMoney(inv.discount)}`} />}
            <Line label={t('Total')} value={formatMoney(inv.total)} bold />
            {toMinor(inv.paid_cash) > 0 && <Line label={t('Cash')} value={formatMoney(inv.paid_cash)} />}
            {toMinor(inv.paid_bank) > 0 && <Line label={t('Bank')} value={formatMoney(inv.paid_bank)} />}
            {toMinor(inv.paid_credit) > 0 && <Line label={t('Khata')} value={formatMoney(inv.paid_credit)} />}
            {toMinor(inv.refunded_total) > 0 && <Line label={t('Refunded')} value={`−${formatMoney(inv.refunded_total)}`} />}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              icon={<Printer className="size-4" />}
              loading={printing}
              onClick={() =>
                void print({
                  shopName: shop?.name ?? 'DukaanOS',
                  invoiceNo: inv.invoice_no,
                  createdAt: inv.created_at,
                  items,
                  discount: inv.discount,
                  total: inv.total,
                  paid,
                  customerName: inv.customer_name,
                })
              }
            >
              {t('Print')}
            </Button>
            <Button
              variant="cash"
              icon={<Send className="size-4" />}
              onClick={() =>
                void shareText(receiptMessage({ shopName: shop?.name ?? 'DukaanOS', invoiceNo: inv.invoice_no, items, total: inv.total, paid, balanceAfter: null }), {
                  phone: inv.customer_phone,
                  prefer: inv.customer_phone ? 'whatsapp' : 'native',
                  title: t('Receipt'),
                })
              }
            >
              {t('WhatsApp')}
            </Button>
          </div>
          {can('refund') && inv.status !== 'refunded' && (
            <Button block variant="ghost" icon={<RotateCcw className="size-4" />} onClick={() => setRefundId(inv.id)}>
              {t('Credit note / refund')}
            </Button>
          )}
        </div>
      )}
      <RefundModal invoiceId={refundId} onClose={() => setRefundId(null)} />
    </BottomSheet>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? 'font-semibold' : ''}`}>
      <span>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}
