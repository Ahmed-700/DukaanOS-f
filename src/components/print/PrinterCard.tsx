import { Bluetooth, Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useShop } from '../../hooks/useShopData';
import { bluetoothSupported, forgetPrinter, getPrinterPrefs, pairPrinter, renderReceiptCanvas, setPrinterPrefs, type PrintableReceipt, type PrinterPrefs } from '../../lib/printer';
import { Button, Card, Field, Input, SegmentedControl } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { usePrintReceipt } from './usePrintReceipt';
import { t } from '../../i18n';

/** Settings → Printer (saved on this phone). */
export function PrinterCard() {
  const toast = useToast();
  const { shop } = useShop();
  const { print, printing } = usePrintReceipt();
  const [prefs, setPrefs] = useState<PrinterPrefs>(getPrinterPrefs);
  const [pairing, setPairing] = useState(false);
  const bt = bluetoothSupported();

  const update = (p: PrinterPrefs) => {
    setPrefs(p);
    setPrinterPrefs(p);
  };

  const sample: PrintableReceipt = useMemo(
    () => ({
      shopName: shop?.name ?? 'Your shop',
      invoiceNo: 1024,
      createdAt: new Date().toISOString(),
      items: [
        { name: 'Atta 5kg', qty: '1', line_total: '950' },
        { name: 'Sugar 1kg', qty: '2', line_total: '320' },
      ],
      total: '1270',
      paid: { cash: '1270', bank: '0', credit: '0' },
    }),
    [shop?.name],
  );

  // Live preview of the receipt picture the printer will get.
  const [preview, setPreview] = useState('');
  useEffect(() => {
    let cancelled = false;
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      if (!cancelled) setPreview(renderReceiptCanvas(sample, prefs.paper, prefs.footer).toDataURL());
    });
    return () => {
      cancelled = true;
    };
  }, [sample, prefs.paper, prefs.footer]);

  const pair = async () => {
    setPairing(true);
    try {
      const name = await pairPrinter();
      update({ ...prefs, method: 'bluetooth', deviceName: name });
      toast.success(t('Connected to {a}', { a: name }));
    } catch (e) {
      const err = e as DOMException;
      if (err.name !== 'NotFoundError') toast.error(err.message || 'Could not connect');
    } finally {
      setPairing(false);
    }
  };

  return (
    <Card>
      <div id="printer" className="scroll-mt-20" />
      <div className="mb-4 flex items-start gap-3">
        <Printer className="mt-0.5 size-5 text-primary" />
        <div>
          <p className="font-semibold">{t('Receipt printer')}</p>
          <p className="text-xs text-ink-muted">{t('Saved on this phone only.')}</p>
        </div>
      </div>
      <div className="space-y-4">
        <SegmentedControl<PrinterPrefs['method']>
          value={prefs.method}
          onChange={(method) => update({ ...prefs, method })}
          options={[
            { value: 'bluetooth', label: t('Bluetooth printer') },
            { value: 'dialog', label: t('Print dialog') },
          ]}
        />
        {prefs.method === 'bluetooth' ? (
          bt ? (
            <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
              <p>
                {prefs.deviceName ? (
                  <>
                    {t('Printer:')}{' '}<b>{prefs.deviceName}</b>
                  </>
                ) : (
                  t('No printer chosen yet. Turn the printer on, then tap Connect.')
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" icon={<Bluetooth className="size-4" />} loading={pairing} onClick={() => void pair()}>
                  {prefs.deviceName ? t('Change printer') : t('Connect printer')}
                </Button>
                {prefs.deviceName && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      forgetPrinter();
                      update({ ...prefs, deviceName: null });
                    }}
                  >
                    {t('Forget')}
                  </Button>
                )}
              </div>
              <p className="text-xs text-ink-muted">{t('Works with Bluetooth LE thermal printers in Chrome on Android. If yours doesn’t show up, use “Print dialog” with a printing app such as RawBT.')}</p>
            </div>
          ) : (
            <p className="rounded-md bg-amber-tint p-3 text-sm text-on-amber-tint">
              {t('This browser can’t reach Bluetooth printers (iPhones never can). Use “Print dialog” instead, or open DukaanOS in Chrome on an Android phone.')}
            </p>
          )
        ) : (
          <p className="text-xs text-ink-muted">{t('Opens your phone’s print screen with a receipt-sized page. Works with any printer the phone can print to.')}</p>
        )}
        <SegmentedControl<'58' | '80'>
          value={String(prefs.paper) as '58' | '80'}
          onChange={(v) => update({ ...prefs, paper: v === '80' ? 80 : 58 })}
          options={[
            { value: '58', label: t('58 mm paper') },
            { value: '80', label: t('80 mm paper') },
          ]}
        />
        <Field label={t('Message at the bottom')} hint={t('Optional')} htmlFor="pr-footer">
          <Input id="pr-footer" maxLength={120} value={prefs.footer} onChange={(e) => update({ ...prefs, footer: e.target.value })} placeholder={t('Thank you! Please visit again.')} />
        </Field>
        {preview && (
          <div className="flex justify-center rounded-md bg-muted p-3">
            <img src={preview} alt={t('Receipt preview')} className="w-56 bg-white shadow" />
          </div>
        )}
        <Button block variant="secondary" icon={<Printer className="size-4" />} loading={printing} onClick={() => void print(sample)}>
          {t('Test print')}
        </Button>
      </div>
    </Card>
  );
}
