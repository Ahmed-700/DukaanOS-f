import type { StatementResponse } from '../types/api';
import type { Shop } from '../types/database';
import { plainMoney, toMinor } from './currency';
import { shortDate } from './dates';

export function bankBlock(shop: Pick<Shop, 'bank_name' | 'account_number' | 'account_name'>) {
  if (!shop.bank_name || !shop.account_number) return '';
  return [
    '*Bank transfer details*',
    `Bank: ${shop.bank_name}`,
    `Account title: ${shop.account_name ?? ''}`,
    `Account no: ${shop.account_number}`,
  ].join('\n');
}

export function reminderMessage(args: {
  shop: Pick<Shop, 'name' | 'bank_name' | 'account_number' | 'account_name'>;
  customerName: string;
  balance: string;
  link?: string | null;
  linkDays?: number | null;
  /** YYYY-MM-DD the customer promised to pay by. */
  dueDate?: string | null;
}) {
  const due = args.dueDate ? new Date(`${args.dueDate}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : null;
  const passed = args.dueDate ? Date.parse(`${args.dueDate}T23:59:59`) < Date.now() : false;
  const lines = [
    `Assalam o Alaikum ${args.customerName},`,
    '',
    `Your khata balance at *${args.shop.name}* is *${plainMoney(args.balance)}*.`,
    ...(due ? [passed ? `It was due on *${due}*. Please pay at your earliest.` : `Please pay by *${due}*.`] : []),
    '',
    bankBlock(args.shop),
  ];
  if (args.link) {
    lines.push('', `View your record and pay here (link valid for ${dayLabel(args.linkDays ?? 1)}):`, args.link);
  }
  lines.push('', 'Thank you!');
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim();
}

export function receiptMessage(args: {
  shopName: string;
  invoiceNo?: number | null;
  items: Array<{ name: string; qty: string; line_total: string }>;
  total: string;
  paid: { cash: string; bank: string; credit: string };
  balanceAfter?: string | null;
}) {
  const lines = [
    `*${args.shopName}*`,
    args.invoiceNo ? `Bill #${args.invoiceNo} · ${shortDate(new Date())}` : `Bill · ${shortDate(new Date())}`,
    '',
    ...args.items.map((i) => `${i.name} × ${i.qty}  ${plainMoney(i.line_total)}`),
    '',
    `*Total: ${plainMoney(args.total)}*`,
  ];
  if (toMinor(args.paid.cash)) lines.push(`Cash: ${plainMoney(args.paid.cash)}`);
  if (toMinor(args.paid.bank)) lines.push(`Bank transfer: ${plainMoney(args.paid.bank)}`);
  if (toMinor(args.paid.credit)) lines.push(`On khata: ${plainMoney(args.paid.credit)}`);
  if (args.balanceAfter != null && toMinor(args.balanceAfter) !== 0) {
    lines.push(`Khata balance now: ${plainMoney(args.balanceAfter)}`);
  }
  lines.push('', 'Shukriya!');
  return lines.join('\n');
}

const TYPE_LABEL: Record<string, string> = {
  credit: 'Udhaar',
  payment: 'Paid',
  refund: 'Credit note',
  reversal: 'Reversal',
  adjustment: 'Adjustment',
};

export const dayLabel = (d: number) => `${d} day${d === 1 ? '' : 's'}`;

/** Compact ledger statement for WhatsApp: opening, itemised debits/credits, closing, Pay Now link. */
export function statementMessage(
  shopName: string,
  s: StatementResponse,
  rangeLabel: string,
  link?: { url: string; days: number } | null,
) {
  const lines = [
    `*${shopName}*: Khata statement`,
    `${s.customer.name} · ${rangeLabel}`,
    '',
    `Opening balance: ${plainMoney(s.opening_balance)}`,
    '',
  ];
  for (const e of s.entries.slice(-40)) {
    const sign = e.entry_type === 'credit' ? '+' : '−';
    const ref = e.invoice_no ? ` (Bill #${e.invoice_no})` : '';
    lines.push(`${shortDate(e.created_at)}  ${TYPE_LABEL[e.entry_type] ?? e.entry_type}${ref}  ${sign}${plainMoney(e.amount)}`);
  }
  if (s.entries.length > 40) lines.push(`…and ${s.entries.length - 40} earlier entries`);
  if (!s.entries.length) lines.push('No entries in this period.');
  lines.push('', `*Closing balance: ${plainMoney(s.closing_balance)}*`);
  if (s.pending_proofs.n > 0) {
    lines.push(
      `Note: ${s.pending_proofs.n} payment screenshot(s)${s.pending_proofs.total ? ` of ${plainMoney(s.pending_proofs.total)}` : ''} awaiting confirmation.`,
    );
  }
  if (link) {
    lines.push('', `*View full record & Pay Now* (valid for ${dayLabel(link.days)}):`, link.url);
  }
  return lines.join('\n');
}
