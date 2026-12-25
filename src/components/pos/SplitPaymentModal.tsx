import { useEffect, useState } from 'react';
import { formatMinor, toMinor } from '../../lib/currency';
import { BottomSheet } from '../ui/BottomSheet';
import { NumericKeypadInput } from '../ui/NumericKeypadInput';
import { Button } from '../ui/primitives';
import { t } from '../../i18n';

export interface SplitResult {
  cashMinor: number;
  bankMinor: number;
  creditMinor: number;
}

/** Cash + bank, remainder goes to khata (requires a customer). */
export function SplitPaymentModal({
  open,
  onClose,
  totalMinor,
  hasCustomer,
  onPickCustomer,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  totalMinor: number;
  hasCustomer: boolean;
  onPickCustomer: () => void;
  onConfirm: (r: SplitResult) => void;
}) {
  const [cash, setCash] = useState('');
  const [bank, setBank] = useState('');
  useEffect(() => {
    if (open) {
      setCash('');
      setBank('');
    }
  }, [open]);

  const cashMinor = toMinor(cash || '0');
  const bankMinor = toMinor(bank || '0');
  const remainder = totalMinor - cashMinor - bankMinor;
  const over = remainder < 0;
  const needsCustomer = remainder > 0 && !hasCustomer;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('Split payment')}
      footer={
        needsCustomer ? (
          <Button block size="lg" variant="rose" onClick={onPickCustomer}>
            {t('Choose customer for')}{' '}{formatMinor(remainder)}{' '}{t('khata')}
          </Button>
        ) : (
          <Button block size="lg" disabled={over || cashMinor + bankMinor === 0} onClick={() => onConfirm({ cashMinor, bankMinor, creditMinor: Math.max(0, remainder) })}>
            {t('Record sale')}
          </Button>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex items-baseline justify-between rounded bg-muted p-3">
          <span className="font-semibold">{t('Bill total')}</span>
          <span className="num text-xl font-bold">{formatMinor(totalMinor)}</span>
        </div>
        <NumericKeypadInput autoFocus label={t('Cash received')} tone="cash" value={cash} onChange={setCash} />
        <NumericKeypadInput
          label={t('Bank transfer')}
          value={bank}
          onChange={setBank}
          quickAmounts={cashMinor > 0 && totalMinor - cashMinor > 0 ? [(totalMinor - cashMinor) / 100] : undefined}
        />
        <div className={`flex items-baseline justify-between rounded p-3 ${over ? 'bg-rose-tint text-on-rose-tint' : remainder > 0 ? 'bg-amber-tint text-on-amber-tint' : 'bg-cash-tint text-on-cash-tint'}`}>
          <span className="font-semibold">{over ? t('More than the bill') : remainder > 0 ? t('Goes on khata') : t('Fully paid')}</span>
          <span className="num text-lg font-bold">{formatMinor(Math.abs(remainder))}</span>
        </div>
      </div>
    </BottomSheet>
  );
}
