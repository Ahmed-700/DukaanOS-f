/**
 * Camera barcode reading. Uses the phone's built-in BarcodeDetector when it has one
 * (Chrome on Android), otherwise a WebAssembly reader loaded only when first needed and
 * served from our own site (no third-party CDN).
 */
export interface Detector {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string; format: string }>>;
}

// Retail barcodes (EAN/UPC), plus the common warehouse ones. QR is left out on purpose:
// it would pick up payment QR codes stuck on the counter.
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];

let cached: Promise<Detector> | null = null;

export function getDetector(): Promise<Detector> {
  cached ??= (async () => {
    const Native = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } })
      .BarcodeDetector;
    if (Native) {
      try {
        const supported = await Native.getSupportedFormats();
        const formats = FORMATS.filter((f) => supported.includes(f));
        if (formats.includes('ean_13')) return new Native({ formats });
      } catch {
        /* fall through to the WebAssembly reader */
      }
    }
    const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
      import('barcode-detector/ponyfill'),
      import('zxing-wasm/reader/zxing_reader.wasm?url'),
    ]);
    prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } });
    return new BarcodeDetector({ formats: FORMATS as never }) as unknown as Detector;
  })();
  cached.catch(() => (cached = null));
  return cached;
}

/** Same rules as the server: 3–32 letters, digits or dashes. */
export const isValidBarcode = (v: string) => /^[A-Za-z0-9-]{3,32}$/.test(v);
