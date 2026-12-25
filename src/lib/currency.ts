/**
 * Exact money math on the client (mirrors server/services/ledgerMath.ts). Never add
 * floats: convert to integer minor units, add, then format.
 */
const DECIMAL = /^-?\d+(\.\d{1,2})?$/;

export function toMinor(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const s = typeof value === 'number' ? value.toFixed(2) : value.trim();
  if (!DECIMAL.test(s)) return NaN;
  const neg = s.startsWith('-');
  const [w = '0', f = ''] = s.replace('-', '').split('.');
  const m = Number(w) * 100 + Number(f.padEnd(2, '0'));
  return neg ? -m : m;
}

export function fromMinor(minor: number): string {
  const neg = minor < 0;
  const a = Math.abs(Math.round(minor));
  const out = `${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
  return neg ? `-${out}` : out;
}

export const lineTotalMinor = (qtyHundredths: number, unitMinor: number) => Math.round((qtyHundredths * unitMinor) / 100);

const grouping = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });

const SYMBOLS: Record<string, string> = { PKR: 'Rs', INR: '₹', BDT: '৳', USD: '$', AED: 'AED' };
let activeSymbol = 'Rs';
export function setCurrency(code: string) {
  activeSymbol = SYMBOLS[code] ?? code;
}
export const currencySymbol = () => activeSymbol;

/** 1485000 -> "Rs 14,850" ; 1485050 -> "Rs 14,850.50" */
export function formatMinor(minor: number, opts: { sign?: boolean; symbol?: boolean } = {}) {
  if (!Number.isFinite(minor)) return '—';
  const abs = Math.abs(minor);
  const whole = grouping.format(Math.floor(abs / 100));
  const frac = abs % 100 ? `.${String(abs % 100).padStart(2, '0')}` : '';
  const sign = minor < 0 ? '−' : opts.sign && minor > 0 ? '+' : '';
  return `${sign}${opts.symbol === false ? '' : `${activeSymbol} `}${whole}${frac}`;
}

export const formatMoney = (value: string | number | null | undefined, opts?: { sign?: boolean; symbol?: boolean }) =>
  formatMinor(toMinor(value ?? 0), opts);

/** Plain-text money for WhatsApp messages (no unicode minus). */
export const plainMoney = (value: string | number) => {
  const m = toMinor(value);
  return `${m < 0 ? '-' : ''}${activeSymbol} ${grouping.format(Math.floor(Math.abs(m) / 100))}${Math.abs(m) % 100 ? `.${String(Math.abs(m) % 100).padStart(2, '0')}` : ''}`;
};

export function formatQty(q: string | number) {
  const m = toMinor(q);
  return m % 100 === 0 ? String(m / 100) : fromMinor(m).replace(/0$/, '');
}
