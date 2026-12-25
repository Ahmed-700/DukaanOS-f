import { BookOpen, ChevronUp, Landmark, Minus, Plus, Split, User, UserPlus, Wallet, X } from 'lucide-react';
import { useState } from 'react';
import { formatMinor, formatQty, fromMinor, lineTotalMinor, toMinor } from '../../lib/currency';
import { BottomSheet } from '../ui/BottomSheet';
import { sanitizeAmount } from '../ui/NumericKeypadInput';
import { Button } from '../ui/primitives';
import type { Cart } from './useCart';
import { t } from '../../i18n';

export type PayMethod = 'cash' | 'bank' | 'khata' | 'split';

interface PanelProps {
  cart: Cart;
  onPay: (m: PayMethod) => void;
  onPickCustomer: () => void;
  busy: boolean;
}

/** Cart contents + tender buttons; inline on desktop, inside a sheet on mobile. */
export function CartPanel({ cart, onPay, onPickCustomer, busy }: PanelProps) {
  const [showDiscount, setShowDiscount] = useState(cart.discountMinor > 0);
  const empty = cart.lines.length === 0;
  return (
    <div className="flex flex-col">
      {/* customer */}
      {cart.customer ? (
        <div className="mb-3 flex items-center gap-3 rounded bg-primary-tint p-3 text-on-primary-tint">
          <User className="size-5" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{cart.customer.name}</p>
            <p className="num text-xs">{t('Balance')}{' '}{formatMinor(toMinor(cart.customer.current_balance))}</p>
          </div>
          <button type="button" aria-label={t('Remove customer')} onClick={() => cart.setCustomer(null)} className="pressable grid size-9 place-items-center rounded-full hover:bg-white/30">
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onPickCustomer}
          className="pressable mb-3 flex h-11 items-center gap-2 rounded border border-dashed border-line px-3 text-sm font-semibold text-ink-muted hover:bg-muted"
        >
          <UserPlus className="size-4" />{' '}{t('Add customer (optional for cash)')}
        </button>
      )}

      {/* lines */}
      {empty ? (
        <p className="py-8 text-center text-sm text-ink-muted">{t('Tap items to add them to the bill')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {cart.lines.map((l) => (
            <li key={l.key} className="flex items-center gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{l.name}</p>
                <p className="num text-xs text-ink-muted">
                  {formatMinor(l.unitMinor)} × {formatQty(l.qtyMinor / 100)}
                  {!l.product_id && t(' · custom')}
                </p>
              </div>
              <div className="flex items-center rounded border border-line">
                <button type="button" aria-label={t('One less {a}', { a: l.name })} onClick={() => cart.setQty(l.key, l.qtyMinor - 100)} className="pressable grid size-10 place-items-center">
                  <Minus className="size-4" />
                </button>
                <span className="num w-8 text-center text-sm font-semibold">{formatQty(l.qtyMinor / 100)}</span>
                <button type="button" aria-label={t('One more {a}', { a: l.name })} onClick={() => cart.setQty(l.key, l.qtyMinor + 100)} className="pressable grid size-10 place-items-center">
                  <Plus className="size-4" />
                </button>
              </div>
              <p className="num w-20 text-end font-semibold">{formatMinor(lineTotalMinor(l.qtyMinor, l.unitMinor))}</p>
            </li>
          ))}
        </ul>
      )}

      {/* totals */}
      {!empty && (
        <div className="mt-2 space-y-1.5 border-t border-line pt-3">
          {showDiscount ? (
            <label className="flex items-center justify-between text-sm">
              <span className="font-semibold text-ink-muted">{t('Discount')}</span>
              <input
                inputMode="decimal"
                aria-label={t('Discount amount')}
                className="num h-9 w-28 rounded border border-line bg-card px-2 text-end outline-none focus:border-primary"
                value={cart.discountMinor ? fromMinor(cart.discountMinor).replace(/\.00$/, '') : ''}
                placeholder="0"
                onChange={(e) => cart.setDiscount(toMinor(sanitizeAmount(e.target.value) || '0'))}
              />
            </label>
          ) : (
            <button type="button" onClick={() => setShowDiscount(true)} className="text-xs font-semibold text-primary">
              {t('+ Add discount')}
            </button>
          )}
          <div className="flex items-baseline justify-between">
            <span className="text-lg font-semibold">{t('Total payable')}</span>
            <span className="num text-[1.75rem] font-bold leading-[34px] tracking-[-0.5px]">{formatMinor(cart.totalMinor)}</span>
          </div>
        </div>
      )}

      {/* tender */}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="cash" size="lg" disabled={empty || busy} icon={<Wallet className="size-5" />} onClick={() => onPay('cash')}>
          {t('1-Tap Cash')}
        </Button>
        <Button variant="primary" size="lg" disabled={empty || busy} icon={<Landmark className="size-5" />} onClick={() => onPay('bank')}>
          {t('Bank Transfer')}
        </Button>
        <Button variant="khata" size="lg" disabled={empty || busy} icon={<BookOpen className="size-5" />} onClick={() => onPay('khata')}>
          {t('Khata Credit')}
        </Button>
        <Button variant="secondary" size="lg" disabled={empty || busy} icon={<Split className="size-5" />} onClick={() => onPay('split')}>
          {t('Split Pay')}
        </Button>
      </div>
      {!empty && (
        <button type="button" onClick={() => confirm(t('Clear the whole bill?')) && cart.clear()} className="mt-3 self-center text-xs font-semibold text-rose">
          {t('Clear bill')}
        </button>
      )}
    </div>
  );
}

/** Mobile: sticky summary bar above the nav that expands into the full cart sheet. */
export function CartBottomSheet(props: PanelProps & { open: boolean; setOpen: (v: boolean) => void }) {
  const { cart, open, setOpen } = props;
  if (!cart.lines.length && !open) return null;
  return (
    <>
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 px-3 pb-2 md:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="pressable animate-rise-in flex h-14 w-full items-center gap-3 rounded-md bg-primary px-4 text-white shadow-[0_8px_20px_rgba(79,70,229,0.35)]"
        >
          <span className="num grid h-7 min-w-7 place-items-center rounded-full bg-white/20 px-2 text-sm font-bold">{formatQty(cart.count)}</span>
          <span className="flex-1 text-start font-semibold">{t('View bill')}</span>
          <span className="num text-lg font-bold">{formatMinor(cart.totalMinor)}</span>
          <ChevronUp className="size-5" />
        </button>
      </div>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={t('Current bill ({a} items)', { a: formatQty(cart.count) })}>
        <CartPanel {...props} />
      </BottomSheet>
    </>
  );
}
