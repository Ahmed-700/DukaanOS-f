import { getLocale, t as tr } from '../i18n';
import { dateLocale } from './dates';
/**
 * Receipt printing, two ways:
 *  1. Bluetooth thermal printer (58 mm / 80 mm, ESC/POS) straight from Chrome on Android.
 *     The receipt is drawn as a picture and sent as a raster image, so any language or
 *     symbol prints exactly as on screen (Urdu later, ₨, etc.) without printer code pages.
 *     Web Bluetooth only talks to Bluetooth Low Energy printers; most cheap printers
 *     support it, iPhones don't allow it at all.
 *  2. The phone's print dialog with a receipt-sized page: works with any printer the
 *     phone can print to (including apps like RawBT for classic-Bluetooth printers).
 */
import { formatMinor, toMinor } from './currency';

// ------------------------------------------------------------------ receipt data
export interface PrintableReceipt {
  shopName: string;
  invoiceNo: number | null;
  createdAt: string;
  items: Array<{ name: string; qty: string; line_total: string }>;
  discount?: string | null;
  total: string;
  paid: { cash: string; bank: string; credit: string };
  customerName?: string | null;
  balanceAfter?: string | null;
  servedBy?: string | null;
}

// ------------------------------------------------------------------ device settings
export type PaperWidth = 58 | 80;
export interface PrinterPrefs {
  method: 'bluetooth' | 'dialog';
  paper: PaperWidth;
  footer: string;
  deviceName?: string | null;
}
const KEY = 'dukaanos-printer';
export function getPrinterPrefs(): PrinterPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PrinterPrefs>;
    return {
      method: p.method === 'bluetooth' && bluetoothSupported() ? 'bluetooth' : 'dialog',
      paper: p.paper === 80 ? 80 : 58,
      footer: typeof p.footer === 'string' ? p.footer.slice(0, 120) : tr('Thank you! Please visit again.'),
      deviceName: p.deviceName ?? null,
    };
  } catch {
    return { method: 'dialog', paper: 58, footer: tr('Thank you! Please visit again.') };
  }
}
export function setPrinterPrefs(p: PrinterPrefs) {
  localStorage.setItem(KEY, JSON.stringify(p));
}

export const bluetoothSupported = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

// ------------------------------------------------------------------ layout (shared)
const money = (v: string) => formatMinor(toMinor(v));
const qtyText = (q: string) => String(Number(q));
const when = (iso: string) =>
  new Date(iso).toLocaleString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

type Row =
  | { t: 'center'; text: string; big?: boolean; bold?: boolean }
  | { t: 'pair'; left: string; right: string; bold?: boolean; big?: boolean }
  | { t: 'item'; name: string; detail: string; amount: string }
  | { t: 'rule' }
  | { t: 'gap' };

function rows(r: PrintableReceipt, footer: string): Row[] {
  const out: Row[] = [
    { t: 'center', text: r.shopName, big: true, bold: true },
    { t: 'center', text: when(r.createdAt) },
    { t: 'center', text: r.invoiceNo ? tr('Bill #{n}', { n: r.invoiceNo }) : tr('Bill (number after sync)'), bold: true },
  ];
  if (r.customerName) out.push({ t: 'center', text: `${tr('Customer')}: ${r.customerName}` });
  out.push({ t: 'rule' });
  for (const i of r.items) {
    const q = Number(i.qty);
    const unit = q ? toMinor(i.line_total) / q : 0;
    out.push({ t: 'item', name: i.name, detail: `${qtyText(i.qty)} × ${formatMinor(Math.round(unit))}`, amount: money(i.line_total) });
  }
  out.push({ t: 'rule' });
  if (r.discount && toMinor(r.discount) > 0) out.push({ t: 'pair', left: tr('Discount'), right: `−${money(r.discount)}` });
  out.push({ t: 'pair', left: tr('TOTAL'), right: money(r.total), bold: true, big: true });
  if (toMinor(r.paid.cash) > 0) out.push({ t: 'pair', left: tr('Cash'), right: money(r.paid.cash) });
  if (toMinor(r.paid.bank) > 0) out.push({ t: 'pair', left: tr('Bank transfer'), right: money(r.paid.bank) });
  if (toMinor(r.paid.credit) > 0) out.push({ t: 'pair', left: tr('On khata'), right: money(r.paid.credit) });
  if (r.balanceAfter != null && r.customerName) out.push({ t: 'pair', left: tr('Khata balance now'), right: money(r.balanceAfter), bold: true });
  if (r.servedBy) out.push({ t: 'center', text: tr('Served by {name}', { name: r.servedBy }) });
  if (footer.trim()) out.push({ t: 'gap' }, { t: 'center', text: footer.trim() });
  return out;
}

// ------------------------------------------------------------------ 1. picture for thermal printers
/** Draws the receipt at the printer's dot width (384 dots = 58 mm, 576 = 80 mm). */
export function renderReceiptCanvas(r: PrintableReceipt, paper: PaperWidth, footer: string): HTMLCanvasElement {
  const W = paper === 80 ? 576 : 384;
  const pad = 6;
  const base = paper === 80 ? 26 : 22;
  const big = Math.round(base * 1.45);
  const rtl = getLocale() === 'ur';
  // Nastaliq letters are tall: give Urdu receipts more line height.
  const lh = (px: number) => Math.round(px * (rtl ? 1.9 : 1.3));
  const font = (px: number, bold?: boolean) => `${bold ? '700' : '500'} ${px}px ${rtl ? '"Noto Nastaliq Urdu", ' : ''}"Instrument Sans", Arial, sans-serif`;
  // In Urdu the label sits on the right and the amount on the left.
  const START = rtl ? W - pad : pad;
  const END = rtl ? pad : W - pad;
  const startAlign: CanvasTextAlign = rtl ? 'right' : 'left';
  const endAlign: CanvasTextAlign = rtl ? 'left' : 'right';
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;

  const wrap = (text: string, px: number, bold: boolean | undefined, maxW: number) => {
    ctx.font = font(px, bold);
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(next).width <= maxW || !cur) cur = next;
      else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  };

  // Pass 1 measures, pass 2 draws on a canvas of the right height.
  const draw = (paint: boolean) => {
    let y = pad;
    const text = (s: string, x: number, px: number, bold?: boolean, align: CanvasTextAlign = 'left') => {
      if (!paint) return;
      ctx.font = font(px, bold);
      ctx.textAlign = align;
      // Each line reads in its own script's direction (English names stay left-to-right).
      ctx.direction = rtl && /[\u0600-\u06FF]/.test(s) ? 'rtl' : 'ltr';
      ctx.fillText(s, x, y + (rtl ? px * 1.35 : px));
    };
    for (const row of rows(r, footer)) {
      if (row.t === 'gap') y += base / 2;
      else if (row.t === 'rule') {
        if (paint) {
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(pad, y + base / 2);
          ctx.lineTo(W - pad, y + base / 2);
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.setLineDash([]);
        }
        y += base;
      } else if (row.t === 'center') {
        const px = row.big ? big : base;
        for (const line of wrap(row.text, px, row.bold, W - pad * 2)) {
          text(line, W / 2, px, row.bold, 'center');
          y += lh(px);
        }
      } else if (row.t === 'pair') {
        const px = row.big ? big : base;
        text(row.left, START, px, row.bold, startAlign);
        text(row.right, END, px, row.bold, endAlign);
        y += lh(px);
      } else {
        for (const line of wrap(row.name, base, true, W - pad * 2)) {
          text(line, START, base, true, startAlign);
          y += lh(base);
        }
        text(row.detail, rtl ? START - 8 : START + 8, base, false, startAlign);
        text(row.amount, END, base, false, endAlign);
        y += lh(base) + 2;
      }
    }
    return y + pad;
  };

  c.width = W;
  c.height = draw(false);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, c.height);
  ctx.fillStyle = '#000';
  ctx.strokeStyle = '#000';
  ctx.textBaseline = 'alphabetic';
  draw(true);
  return c;
}

/** ESC/POS bytes: init, the picture in bands of raster lines, feed, partial cut. */
export function escPosRaster(canvas: HTMLCanvasElement): Uint8Array {
  const W = canvas.width;
  const H = canvas.height;
  const bytesPerRow = Math.ceil(W / 8);
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, W, H);
  const out: number[] = [0x1b, 0x40]; // ESC @
  const BAND = 120; // small bands so cheap printers' buffers never overflow
  for (let top = 0; top < H; top += BAND) {
    const h = Math.min(BAND, H - top);
    out.push(0x1d, 0x76, 0x30, 0x00, bytesPerRow & 0xff, bytesPerRow >> 8, h & 0xff, h >> 8); // GS v 0
    for (let y = top; y < top + h; y++) {
      for (let bx = 0; bx < bytesPerRow; bx++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = bx * 8 + bit;
          if (x >= W) continue;
          const i = (y * W + x) * 4;
          const lum = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
          if (lum < 160) byte |= 0x80 >> bit;
        }
        out.push(byte);
      }
    }
  }
  out.push(0x1b, 0x64, 0x04); // feed 4 lines
  out.push(0x1d, 0x56, 0x42, 0x00); // partial cut (ignored by printers without a cutter)
  return new Uint8Array(out);
}

// ------------------------------------------------------------------ Bluetooth (BLE) transport
/** GATT services used by common BLE receipt printers. */
const PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
];

let device: BluetoothDevice | null = null;
let channel: BluetoothRemoteGATTCharacteristic | null = null;

async function findWritable(server: BluetoothRemoteGATTServer) {
  const services = await server.getPrimaryServices();
  for (const s of services) {
    for (const ch of await s.getCharacteristics()) {
      if (ch.properties.writeWithoutResponse || ch.properties.write) return ch;
    }
  }
  throw new Error(tr('This device doesn’t look like a receipt printer.'));
}

async function open(d: BluetoothDevice) {
  const server = d.gatt!.connected ? d.gatt! : await d.gatt!.connect();
  channel = await findWritable(server);
  device = d;
  d.addEventListener('gattserverdisconnected', () => (channel = null), { once: true });
  return d;
}

/** Ask the user to pick their printer (must be called from a tap). */
export async function pairPrinter(): Promise<string> {
  if (!bluetoothSupported()) throw new Error(tr('This browser can’t use Bluetooth. Use Chrome on Android, or the print dialog.'));
  const d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: PRINTER_SERVICES });
  await open(d);
  return d.name ?? 'Printer';
}

/** Reconnect to the printer paired earlier this session, or one remembered by Chrome. */
async function ensureConnected() {
  if (channel && device?.gatt?.connected) return;
  if (device) return void (await open(device));
  const remembered = (await navigator.bluetooth.getDevices?.()) ?? [];
  const name = getPrinterPrefs().deviceName;
  const d = remembered.find((x) => x.name === name) ?? remembered[0];
  if (!d) throw new Error('NOT_PAIRED');
  await open(d);
}

async function send(bytes: Uint8Array) {
  await ensureConnected();
  const ch = channel!;
  const fast = ch.properties.writeWithoutResponse;
  const CHUNK = fast ? 128 : 180;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const part = bytes.slice(i, i + CHUNK);
    if (fast) {
      await ch.writeValueWithoutResponse(part);
      if ((i / CHUNK) % 8 === 7) await new Promise((r) => setTimeout(r, 15)); // let the printer breathe
    } else {
      await ch.writeValueWithResponse(part);
    }
  }
}

export async function printBluetooth(r: PrintableReceipt) {
  const prefs = getPrinterPrefs();
  await document.fonts?.ready;
  await send(escPosRaster(renderReceiptCanvas(r, prefs.paper, prefs.footer)));
}

/** True when a printer is connected right now (so a tap can print without the picker). */
export const hasLivePrinter = () => !!(channel && device?.gatt?.connected);

export function forgetPrinter() {
  try {
    device?.gatt?.disconnect();
    void device?.forget?.();
  } catch {
    /* ignore */
  }
  device = null;
  channel = null;
}

// ------------------------------------------------------------------ 2. print dialog
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function receiptHtml(r: PrintableReceipt, paper: PaperWidth, footer: string) {
  const body = rows(r, footer)
    .map((row) => {
      if (row.t === 'gap') return '<div class="gap"></div>';
      if (row.t === 'rule') return '<hr>';
      if (row.t === 'center') return `<p class="c${row.big ? ' big' : ''}${row.bold ? ' b' : ''}">${esc(row.text)}</p>`;
      if (row.t === 'pair') return `<p class="pair${row.big ? ' big' : ''}${row.bold ? ' b' : ''}"><span>${esc(row.left)}</span><span>${esc(row.right)}</span></p>`;
      return `<p class="b">${esc(row.name)}</p><p class="pair"><span class="d">${esc(row.detail)}</span><span>${esc(row.amount)}</span></p>`;
    })
    .join('');
  const rtl = getLocale() === 'ur';
  return `<!doctype html><html lang="${rtl ? 'ur' : 'en'}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>Receipt</title><style>
@page { size: ${paper}mm auto; margin: 2mm; }
* { box-sizing: border-box; }
body { margin: 0; width: ${paper - 4}mm; font: 500 ${paper === 80 ? 12 : 10.5}pt ${rtl ? '"Noto Nastaliq Urdu", ' : ''}"Instrument Sans", Arial, sans-serif; line-height: ${rtl ? 1.9 : 1.3}; color: #000; }
p { margin: 0 0 1.5mm; }
.c { text-align: center; } .b { font-weight: 700; } .big { font-size: 1.4em; }
.pair { display: flex; justify-content: space-between; gap: 2mm; } .d { padding-left: 2mm; }
hr { border: 0; border-top: 1px dashed #000; margin: 2mm 0; } .gap { height: 2mm; }
</style></head><body>${body}</body></html>`;
}

/** Opens the system print dialog with a receipt-sized page. */
export function printWithDialog(r: PrintableReceipt) {
  const { paper, footer } = getPrinterPrefs();
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  // The receipt frame is its own document: give it the app's @font-face rules (Urdu font too).
  const faces: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) if (rule instanceof CSSFontFaceRule) faces.push(rule.cssText);
    } catch {
      /* cross-origin sheet */
    }
  }
  frame.srcdoc = receiptHtml(r, paper, footer).replace('</style>', `${faces.join('\n')}</style>`);
  frame.onload = () => {
    const w = frame.contentWindow!;
    w.focus();
    w.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  document.body.appendChild(frame);
}

/** Print with the method chosen in Settings; falls back to the dialog if Bluetooth isn't set up. */
export async function printReceipt(r: PrintableReceipt): Promise<'bluetooth' | 'dialog'> {
  if (getPrinterPrefs().method === 'bluetooth') {
    await printBluetooth(r);
    return 'bluetooth';
  }
  printWithDialog(r);
  return 'dialog';
}
