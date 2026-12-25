import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/apiClient';
import { toMinor } from '../../lib/currency';
import type { CompressedImage } from '../../lib/imageCompressor';
import type { Customer } from '../../types/database';
import { PhotoSourcePicker } from '../upload/PhotoSourcePicker';
import { BottomSheet } from '../ui/BottomSheet';
import { NumericKeypadInput } from '../ui/NumericKeypadInput';
import { Button } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { t } from '../../i18n';

/** Staff-side upload (e.g. customer sent the screenshot on WhatsApp). Still needs approval. */
export function StaffProofSheet({
  open,
  onClose,
  customer,
  initialImage,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  customer: Customer | null;
  initialImage?: CompressedImage | null;
  onDone?: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [img, setImg] = useState<CompressedImage | null>(initialImage ?? null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setImg(initialImage ?? null);
  }, [open, initialImage]);
  const shown = img;

  const submit = async () => {
    if (!customer || !shown) return;
    if (!(toMinor(amount || '0') > 0)) return toast.error(t('Enter the amount on the screenshot'));
    setBusy(true);
    try {
      const form = new FormData();
      form.append('customer_id', customer.id);
      form.append('claimed_amount', amount);
      form.append('photo', shown.blob, shown.type === 'image/webp' ? 'proof.webp' : 'proof.jpg');
      await api('/proofs', { form });
      toast.success(t('Added to approvals'));
      await qc.invalidateQueries({ queryKey: ['proofs'] });
      await qc.invalidateQueries({ queryKey: ['customer', customer.id] });
      shown.revoke();
      setImg(null);
      setAmount('');
      onDone?.();
      onClose();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      title={customer ? t('Payment proof · {a}', { a: customer.name }) : t('Payment proof')}
      footer={
        <Button block size="lg" variant="cash" loading={busy} disabled={!shown || !customer} onClick={() => void submit()}>
          {t('Send to approvals')}
        </Button>
      }
    >
      <div className="space-y-4">
        {shown ? (
          <div className="relative overflow-hidden rounded-md border border-line bg-muted">
            <img src={shown.url} alt={t('Payment screenshot')} className="mx-auto max-h-64 w-auto object-contain" />
            <button type="button" onClick={() => setImg(null)} className="absolute end-2 top-2 rounded-full bg-card px-3 py-1 text-xs font-semibold shadow">
              {t('Change')}
            </button>
          </div>
        ) : (
          <PhotoSourcePicker onConfirm={setImg} />
        )}
        <NumericKeypadInput label={t('Amount on screenshot')} tone="cash" value={amount} onChange={setAmount} />
      </div>
    </BottomSheet>
  );
}
