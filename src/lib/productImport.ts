import { t } from '../i18n';
/**
 * Turning a shopkeeper's spreadsheet into product rows.
 * Everything here runs on the phone; the server validates every row again.
 */

export type ImportField = 'name' | 'sale_price' | 'cost_price' | 'stock_qty' | 'unit' | 'category' | 'barcode' | 'low_stock_threshold';

export const FIELD_LABELS: Record<ImportField, string> = {
  name: t('Item name'),
  sale_price: t('Sale price'),
  cost_price: t('Cost price'),
  stock_qty: t('Stock'),
  unit: t('Unit'),
  category: t('Category'),
  barcode: t('Barcode'),
  low_stock_threshold: t('Low alert at'),
};

export const FIELDS = Object.keys(FIELD_LABELS) as ImportField[];

/** Header words people actually use (English, Roman Urdu, common abbreviations). */
const SYNONYMS: Record<ImportField, string[]> = {
  name: ['name', 'item', 'item name', 'product', 'product name', 'description', 'article', 'saman', 'cheez', 'naam'],
  sale_price: ['sale price', 'price', 'selling price', 'sale', 'rate', 'mrp', 'retail', 'retail price', 'sp', 'qeemat', 'keemat', 'unit price'],
  cost_price: ['cost', 'cost price', 'purchase price', 'buying price', 'cp', 'purchase rate', 'kharid', 'trade price', 'tp'],
  stock_qty: ['stock', 'qty', 'quantity', 'stock qty', 'opening stock', 'in stock', 'balance', 'maal', 'units'],
  unit: ['unit', 'uom', 'pack', 'measure'],
  category: ['category', 'group', 'type', 'department', 'section', 'qism'],
  barcode: ['barcode', 'bar code', 'ean', 'upc', 'sku', 'code', 'item code', 'product code'],
  low_stock_threshold: ['low stock', 'low alert', 'reorder', 'reorder level', 'min', 'minimum', 'min qty', 'alert'],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Best guess of which column holds which field (each column used once). */
export function guessMapping(headers: string[]): Partial<Record<ImportField, number>> {
  const out: Partial<Record<ImportField, number>> = {};
  const used = new Set<number>();
  const h = headers.map(norm);
  // Exact matches first, then "contains", so "Cost Price" never lands on sale_price.
  for (const pass of ['exact', 'contains'] as const) {
    for (const f of FIELDS) {
      if (out[f] !== undefined) continue;
      const idx = h.findIndex(
        (col, i) => !used.has(i) && col && SYNONYMS[f].some((w) => (pass === 'exact' ? col === w : col.includes(w) && !(f === 'sale_price' && col.includes('cost')))),
      );
      if (idx >= 0) {
        out[f] = idx;
        used.add(idx);
      }
    }
  }
  return out;
}

/** Minimal RFC 4180 CSV parser; detects comma / semicolon / tab from the first line. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const delim = [',', ';', '\t'].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ',');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const cellText = (v: unknown): string => {
  if (v == null) return '';
  if (typeof v === 'number') return String(Math.round(v * 100) / 100);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
};

export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export interface Sheet {
  rows: string[][];
  /** Spreadsheet row number of rows[0] (empty rows above the table are skipped). */
  firstRow: number;
}

/** Read .csv / .txt / .xlsx into a grid of strings. Blank rows inside are kept so row numbers match. */
export async function readSpreadsheet(file: File): Promise<Sheet> {
  if (file.size > MAX_FILE_BYTES) throw new Error(t('This file is bigger than 5 MB. Split it into smaller files.'));
  const name = file.name.toLowerCase();
  let grid: string[][];
  if (name.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser');
    grid = (await readSheet(file)).map((r) => r.map(cellText));
  } else if (name.endsWith('.xls')) {
    throw new Error(t('Old .xls files can’t be read. In Excel, choose Save As → Excel Workbook (.xlsx) or CSV.'));
  } else {
    grid = parseCsv(await file.text()).map((r) => r.map((c) => c.trim()));
  }
  const filled = (r: string[]) => r.some((c) => c !== '');
  const top = grid.findIndex(filled);
  if (top < 0) return { rows: [], firstRow: 1 };
  let end = grid.length;
  while (end > top && !filled(grid[end - 1]!)) end--;
  return { rows: grid.slice(top, end), firstRow: top + 1 };
}

/** "Rs. 1,250.00" → "1250", "1.234,5" stays invalid (server says so). Empty → null. */
export function cleanNumber(v: string | undefined): string | null {
  if (v == null) return null;
  const s = v.replace(/rs\.?|pkr|₨|\s/gi, '').replace(/,(?=\d{3}(\D|$))/g, '');
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return s; // keep it; the row will show an error
  return String(Math.round(n * 100) / 100);
}

export interface ImportRowOut {
  row: number;
  name: string;
  sale_price: string | null;
  cost_price?: string | null;
  stock_qty?: string | null;
  unit?: string | null;
  category?: string | null;
  barcode?: string | null;
  low_stock_threshold?: string | null;
}

/** Grid + mapping → rows for the API (row numbers match the spreadsheet; blank rows skipped). */
export function toImportRows(grid: string[][], mapping: Partial<Record<ImportField, number>>, hasHeader: boolean, firstRow = 1): ImportRowOut[] {
  const start = hasHeader ? 1 : 0;
  const get = (r: string[], f: ImportField) => (mapping[f] === undefined ? undefined : (r[mapping[f]!] ?? '').trim());
  return grid.slice(start).flatMap((r, i) => {
    if (!r.some((c) => c.trim() !== '')) return [];
    const out: ImportRowOut = { row: firstRow + start + i, name: get(r, 'name') ?? '', sale_price: cleanNumber(get(r, 'sale_price')) };
    if (mapping.cost_price !== undefined) out.cost_price = cleanNumber(get(r, 'cost_price'));
    if (mapping.stock_qty !== undefined) out.stock_qty = cleanNumber(get(r, 'stock_qty'));
    if (mapping.low_stock_threshold !== undefined) out.low_stock_threshold = cleanNumber(get(r, 'low_stock_threshold'));
    if (mapping.unit !== undefined) out.unit = get(r, 'unit') || null;
    if (mapping.category !== undefined) out.category = get(r, 'category') || null;
    if (mapping.barcode !== undefined) out.barcode = (get(r, 'barcode') || '').replace(/\s/g, '') || null;
    return [out];
  });
}

/** A ready-made template so people know which columns to fill. */
export function templateCsv() {
  return [
    t('Item name,Sale price,Cost price,Stock,Unit,Category,Barcode'),
    'Atta 5kg,950,880,20,pc,Staples,',
    'Sugar 1kg,160,150,40,kg,Staples,',
    'Lux Soap,120,105,36,pc,Household,8961000123456',
  ].join('\r\n');
}
