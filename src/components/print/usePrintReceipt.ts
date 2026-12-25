import { t } from '../../i18n';
import { useCallback, useState } from 'react';
import { useToast } from '../ui/Toast';
import { getPrinterPrefs, hasLivePrinter, pairPrinter, printBluetooth, printWithDialog, setPrinterPrefs, type PrintableReceipt } from '../../lib/printer';

/**
 * One Print button for every screen. With a Bluetooth printer chosen in Settings it prints
 * directly (asking the phone to pick the printer the first time in a session if needed);
 * otherwise, or if Bluetooth fails, it opens the print dialog.
 */
export function usePrintReceipt() {
  const toast = useToast();
  const [printing, setPrinting] = useState(false);

  const print = useCallback(
    async (r: PrintableReceipt) => {
      const prefs = getPrinterPrefs();
      if (prefs.method !== 'bluetooth') return printWithDialog(r);
      setPrinting(true);
      try {
        // The printer picker must open straight from the tap, before any other waiting.
        if (!hasLivePrinter() && !navigator.bluetooth?.getDevices) {
          const name = await pairPrinter();
          setPrinterPrefs({ ...prefs, deviceName: name });
        }
        try {
          await printBluetooth(r);
        } catch (e) {
          if ((e as Error).message !== 'NOT_PAIRED') throw e;
          const name = await pairPrinter();
          setPrinterPrefs({ ...prefs, deviceName: name });
          await printBluetooth(r);
        }
        toast.success('Sent to printer');
      } catch (e) {
        const err = e as DOMException;
        if (err.name === 'NotFoundError') return; // picker closed
        toast.error(err.name === 'SecurityError' ? 'Tap Print again to choose your printer.' : t('Bluetooth print failed: {a}. Opening print dialog instead.', { a: err.message }));
        if (err.name !== 'SecurityError') printWithDialog(r);
      } finally {
        setPrinting(false);
      }
    },
    [toast],
  );
  return { print, printing };
}
