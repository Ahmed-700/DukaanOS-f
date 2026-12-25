import { useCallback } from 'react';
import { useElevation } from '../components/auth/PinLockModal';
import { useConfirm } from '../components/ui/ConfirmDialog';
import { recentSalesFor } from '../db/indexedDb';
import { api } from '../lib/apiClient';
import { formatMinor, toMinor } from '../lib/currency';
import { relativeDay } from '../lib/dates';
import type { DuplicateInfo } from '../types/api';
import type { Customer } from '../types/database';
import { useShop } from './useShopData';
import { t } from '../i18n';

/** Same fingerprint as server itemSignature(): product id (or name) x qty-in-hundredths. */
export function itemSignature(items: Array<{ product_id: string | null; name: string; qtyMinor: number }>) {
  return items
    .map((i) => `${i.product_id ?? i.name.toLowerCase()}x${i.qtyMinor}`)
    .sort()
    .join('|');
}

export interface GuardResult {
  ok: boolean;
  overrideToken?: string;
  confirmDuplicate?: boolean;
}

/**
 * Pre-commit checks shared by POS and Khata entry:
 *  1. Credit limit: soft block with an explicit owner-PIN override (never silent).
 *  2. Duplicate: same customer + same amount (+ same items) within the shop's window,
 *     checked against this device's recent sales and, when online, the server.
 * The server re-runs both checks; these just make the decision happen at the counter.
 */
export function useLedgerGuards() {
  const confirm = useConfirm();
  const { creditOverride } = useElevation();
  const { shop, features } = useShop();

  return useCallback(
    async (args: {
      customer: Customer;
      kind: 'sale' | 'credit' | 'payment';
      totalMinor: number;
      creditMinor: number;
      items?: Array<{ product_id: string | null; name: string; qtyMinor: number }>;
    }): Promise<GuardResult> => {
      const { customer, creditMinor } = args;
      const result: GuardResult = { ok: true };

      // ---- 1. credit limit
      const limit = toMinor(customer.credit_limit);
      const after = toMinor(customer.current_balance) + creditMinor;
      if (features.creditLimits && creditMinor > 0 && limit > 0 && after > limit) {
        const over = after - limit;
        const go = await confirm({
          title: t('Over credit limit'),
          tone: 'rose',
          confirmLabel: t('Owner override'),
          cancelLabel: 'Go back',
          body: (
            <div className="space-y-2">
              <p>
                {t('This puts')}{' '}<b className="text-ink">{customer.name}</b>{' '}{t('at')}{' '}<b className="num text-rose">{formatMinor(after)}</b>{t(', over their limit of')}{' '}<span className="num">{formatMinor(limit)}</span>{' '}{t('by')}{' '}
                <b className="num text-rose">{formatMinor(over)}</b>.
              </p>
              <p>{t('The owner\'s PIN is needed to allow it.')}</p>
            </div>
          ),
        });
        if (!go) return { ok: false };
        if (!navigator.onLine) {
          await confirm({
            title: t('Connect to approve'),
            body: t('Owner override needs an internet connection. Take cash or a smaller credit amount for now.'),
            confirmLabel: t('OK'),
          });
          return { ok: false };
        }
        const token = await creditOverride(customer.id, over, customer.name);
        if (!token) return { ok: false };
        result.overrideToken = token;
      }

      // ---- 2. duplicate
      const windowMin = shop?.duplicate_window_minutes ?? 120;
      let dup: DuplicateInfo | null = null;
      if (args.kind === 'sale' && args.items) {
        const sig = itemSignature(args.items);
        const local = (await recentSalesFor(customer.id, Date.now() - windowMin * 60_000)).find(
          (s) => toMinor(s.total) === args.totalMinor,
        );
        if (local) {
          dup = { id: local.client_tx_id, created_at: new Date(local.at).toISOString(), identical_items: local.signature === sig, window_minutes: windowMin };
        }
      }
      if (!dup && navigator.onLine && !customer.pending) {
        try {
          const r = await api<{ duplicate: DuplicateInfo | null }>('/sales/duplicate-check', {
            body: {
              customer_id: customer.id,
              kind: args.kind,
              total: (args.totalMinor / 100).toFixed(2),
              items: args.items?.map((i) => ({ product_id: i.product_id, name: i.name, qty: (i.qtyMinor / 100).toFixed(2) })),
            },
          });
          dup = r.duplicate;
        } catch {
          /* offline/server issue: server re-checks on sync */
        }
      }
      if (dup) {
        const go = await confirm({
          title: t('Possible duplicate'),
          tone: 'amber',
          confirmLabel: t('Record anyway'),
          cancelLabel: "Don't record",
          body: (
            <p>
              {formatMinor(args.totalMinor)}{' '}{t('was already recorded for')}{' '}<b className="text-ink">{customer.name}</b>{' '}
              {relativeDay(dup.created_at)}
              {dup.invoice_no ? ` (Bill #${dup.invoice_no})` : ''}
              {dup.identical_items ? t(' with the same items') : ''}{t('. Record this one too?')}
            </p>
          ),
        });
        if (!go) return { ok: false };
        result.confirmDuplicate = true;
      }
      return result;
    },
    [confirm, creditOverride, shop?.duplicate_window_minutes, features.creditLimits],
  );
}
