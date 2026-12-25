import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { api } from '../lib/apiClient';
import type { PaymentProof } from '../types/database';
import { playAlertChime } from './useAlertSound';
import { useShop } from './useShopData';

/**
 * Bell queue. Polls every 30 s while visible (works even without push permission) and
 * chimes in the foreground when a new screenshot arrives.
 */
export function usePendingProofs() {
  const { role } = useShop();
  const q = useQuery({
    queryKey: ['proofs', 'pending'],
    enabled: !!role,
    refetchInterval: () => (document.visibilityState === 'visible' ? 30_000 : false),
    queryFn: async () => (await api<{ proofs: PaymentProof[] }>('/proofs?status=pending')).proofs,
  });
  const lastCount = useRef<number | null>(null);
  const count = q.data?.length ?? 0;
  useEffect(() => {
    if (!q.isSuccess) return;
    if (lastCount.current !== null && count > lastCount.current && role === 'owner') void playAlertChime();
    lastCount.current = count;
  }, [count, q.isSuccess, role]);
  return { proofs: q.data ?? [], count, isLoading: q.isLoading, refetch: q.refetch };
}
