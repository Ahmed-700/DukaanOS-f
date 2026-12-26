import { t } from '../i18n';
import type { StatementResponse } from '../types/api';
import type { Shop } from '../types/database';
import { plainMoney, toMinor } from './currency';
import { dateLocale, shortDate } from './dates';

export function bankBlock(shop: Pick<Shop, 'bank_name' | 'account_number' | 'account_name'>) {
  if (!shop.bank_name || !shop.account_number) return '';
  return [
    `*${t('Bank transfer details')}*`,
    `${t('Bank')}: ${shop.bank_name}`,
    `${t('Account title')}: ${shop.account_name ?? ''}`,
    `${t('Account no')}: ${shop.account_number}`,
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
  const due = args.dueDate ? new Date(`${args.dueDate}T00:00:00`).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long' }) : null;
  const passed = args.dueDate ? Date.parse(`${args.dueDate}T23:59:59`) < Date.now() : false;
  const lines = [
    t('Assalam o Alaikum {name},', { name: args.customerName }),
    '',
    t('Your khata balance at *{shop}* is *{amount}*.', { shop: args.shop.name, amount: plainMoney(args.balance) }),
    ...(due ? [passed ? t('It was due on *{date}*. Please pay at your earliest.', { date: due }) : t('Please pay by *{date}*.', { date: due })] : []),
    '',
    bankBlock(args.shop),
  ];
  if (args.link) {
    lines.push('', t('View your record and pay here (link valid for {days}):', { days: dayLabel(args.linkDays ?? 1) }), args.link);
  }
  lines.push('', t('Thank you!'));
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
    args.invoiceNo ? `${t('Bill #{n}', { n: args.invoiceNo })} · ${shortDate(new Date())}` : `${t('Bill')} · ${shortDate(new Date())}`,
    '',
    ...args.items.map((i) => `${i.name} × ${i.qty}  ${plainMoney(i.line_total)}`),
    '',
    `*${t('Total')}: ${plainMoney(args.total)}*`,
  ];
  if (toMinor(args.paid.cash)) lines.push(`${t('Cash')}: ${plainMoney(args.paid.cash)}`);
  if (toMinor(args.paid.bank)) lines.push(`${t('Bank transfer')}: ${plainMoney(args.paid.bank)}`);
  if (toMinor(args.paid.credit)) lines.push(`${t('On khata')}: ${plainMoney(args.paid.credit)}`);
  if (args.balanceAfter != null && toMinor(args.balanceAfter) !== 0) {
    lines.push(`${t('Khata balance now')}: ${plainMoney(args.balanceAfter)}`);
  }
  lines.push('', t('Shukriya!'));
  return lines.join('\n');
}

const TYPE_LABEL: Record<string, string> = {
  credit: t('Udhaar'),
  payment: t('Paid'),
  refund: t('Credit note'),
  reversal: t('Reversal'),
  adjustment: t('Adjustment'),
};

export const dayLabel = (d: number) => (d === 1 ? t('1 day') : t('{n} days', { n: d }));

/** Compact ledger statement for WhatsApp: opening, itemised debits/credits, closing, Pay Now link. */
export function statementMessage(
  shopName: string,
  s: StatementResponse,
  rangeLabel: string,
  link?: { url: string; days: number } | null,
) {
  const lines = [
    `*${shopName}*: ${t('Khata statement')}`,
    `${s.customer.name} · ${rangeLabel}`,
    '',
    `${t('Opening balance')}: ${plainMoney(s.opening_balance)}`,
    '',
  ];
  for (const e of s.entries.slice(-40)) {
    const sign = e.entry_type === 'credit' ? '+' : '−';
    const ref = e.invoice_no ? ` (${t('Bill #{n}', { n: e.invoice_no })})` : '';
    lines.push(`${shortDate(e.created_at)}  ${TYPE_LABEL[e.entry_type] ?? e.entry_type}${ref}  ${sign}${plainMoney(e.amount)}`);
  }
  if (s.entries.length > 40) lines.push(t('…and {n} earlier entries', { n: s.entries.length - 40 }));
  if (!s.entries.length) lines.push(t('No entries in this period.'));
  lines.push('', `*${t('Closing balance')}: ${plainMoney(s.closing_balance)}*`);
  if (s.pending_proofs.n > 0) {
    lines.push(
      t('Note: {n} payment screenshot(s) {amount} awaiting confirmation.', { n: s.pending_proofs.n, amount: s.pending_proofs.total ? plainMoney(s.pending_proofs.total) : '' }).replace('  ', ' '),
    );
  }
  if (link) {
    lines.push('', t('*View full record & Pay Now* (valid for {days}):', { days: dayLabel(link.days) }), link.url);
  }
  return lines.join('\n');
}

const orderLines = (items: Array<{ name: string; unit: string; qty: string }>) =>
  items.map((i, n) => `${n + 1}. ${i.name} × ${Number(i.qty)}${i.unit && i.unit !== 'pc' ? ` ${i.unit}` : ''}`);

/** Stock order to a supplier. Names and quantities only: never costs or stock levels. */
export function supplierOrderMessage(args: { shopName: string; supplierName: string; items: Array<{ name: string; unit: string; qty: string }> }) {
  return [
    t('Assalam o Alaikum {name},', { name: args.supplierName }),
    t('Order from *{shop}*:', { shop: args.shopName }),
    '',
    ...orderLines(args.items),
    '',
    t('Please send it as soon as possible. Thank you!'),
  ].join('\n');
}

export function supplierFollowUpMessage(args: { shopName: string; supplierName: string; sentOn: string; items: Array<{ name: string; unit: string; qty: string }> }) {
  return [
    t('Assalam o Alaikum {name},', { name: args.supplierName }),
    t('We have not received our order of {date} at *{shop}* yet:', { date: args.sentOn, shop: args.shopName }),
    '',
    ...orderLines(args.items),
    '',
    t('When will it arrive? Thank you!'),
  ].join('\n');
}
