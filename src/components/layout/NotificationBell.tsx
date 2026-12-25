import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { usePendingProofs } from '../../hooks/usePendingProofs';
import { useShop } from '../../hooks/useShopData';
import { ProofApprovalsSheet } from '../khata/ProofApprovalsSheet';
import { t } from '../../i18n';

/** Bell with the pending payment-proof count; opens the approvals queue. */
export function NotificationBell() {
  const { count } = usePendingProofs();
  const { role } = useShop();
  const [open, setOpen] = useState(false);
  const [params, setParams] = useSearchParams();

  // Deep link from a push notification: /?review=proofs
  useEffect(() => {
    if (params.get('review') === 'proofs') {
      setOpen(true);
      params.delete('review');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={count ? t('{a} payment proofs waiting for approval', { a: count }) : t('Payment approvals')}
        className="pressable relative grid size-11 place-items-center rounded text-ink hover:bg-muted"
      >
        <Bell className="size-5" />
        {count > 0 && (
          <span className="num absolute end-1 top-1 grid h-5 min-w-5 place-items-center rounded-full bg-rose px-1 text-[0.6875rem] font-bold text-white">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>
      <ProofApprovalsSheet open={open} onClose={() => setOpen(false)} canReview={role === 'owner'} />
    </>
  );
}
