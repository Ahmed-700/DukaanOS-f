import { formatMoney, formatQty, toMinor } from '../../lib/currency';
import type { Product } from '../../types/database';
import { t } from '../../i18n';

export function StockBadge({ p }: { p: Product }) {
  const qty = toMinor(p.stock_qty);
  const low = qty <= toMinor(p.low_stock_threshold);
  if (qty <= 0) return <span className="rounded-full bg-rose-tint px-2 py-0.5 text-[0.6875rem] font-semibold text-on-rose-tint">{t('Out')}</span>;
  return (
    <span className={`num rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${low ? 'bg-rose-tint text-on-rose-tint' : 'bg-cash-tint text-on-cash-tint'}`}>
      {formatQty(p.stock_qty)} {low ? t('left') : t('in stock')}
    </span>
  );
}

/** One tap = +1 to the cart. Selected tiles get an indigo ring + qty badge. */
export function ProductQuickCard({ p, inCartQty, onAdd }: { p: Product; inCartQty: number; onAdd: () => void }) {
  return (
    <button
      type="button"
      onClick={onAdd}
      aria-label={`Add ${p.name}, ${formatMoney(p.sale_price)}`}
      className={`pressable relative flex min-h-28 flex-col items-start justify-between rounded-md border bg-card p-3 text-start hover:bg-muted/50 ${
        inCartQty ? 'border-primary ring-1 ring-primary' : 'border-line'
      }`}
    >
      <div className="flex w-full items-start justify-between gap-2">
        <StockBadge p={p} />
        {inCartQty > 0 && (
          <span className="num grid h-6 min-w-6 place-items-center rounded-full bg-primary px-1.5 text-xs font-bold text-white">×{formatQty(inCartQty / 100)}</span>
        )}
      </div>
      {p.image_url && (
        <img
          src={p.image_url}
          alt=""
          loading="lazy"
          decoding="async"
          className="mt-2 h-16 w-full rounded bg-white object-contain"
        />
      )}
      <div className="mt-2">
        <p className="line-clamp-2 font-semibold leading-tight">{p.name}</p>
        <p className="num mt-0.5 text-sm font-semibold text-on-primary-tint">
          {formatMoney(p.sale_price)}
          {p.unit !== 'pc' && <span className="font-normal text-ink-muted">/{p.unit}</span>}
        </p>
      </div>
    </button>
  );
}
