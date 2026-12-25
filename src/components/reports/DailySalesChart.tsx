import { dateLocale } from '../../lib/dates';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatMinor, toMinor } from '../../lib/currency';
import { ps, t } from '../../i18n';

export interface DayPoint {
  date: string; // YYYY-MM-DD
  sales: string;
  bills: number;
}

const shortDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });
const longDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });

/** 0 / 2,500 / 5,000 ... compact once the axis reaches 10,000 (one style per axis). */
function niceMax(v: number) {
  if (v <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
const tick = (rupees: number, compact: boolean) =>
  compact ? `${rupees >= 1_000_000 ? `${+(rupees / 1_000_000).toFixed(1)}M` : `${+(rupees / 1000).toFixed(1)}K`}` : rupees.toLocaleString('en-US');

/**
 * Sales per day: one series, so no legend; the card title says what's plotted.
 * Bars ≤ 24 px with a 4 px rounded top and a 2 px gap; hairline grid; hover/tap tooltip;
 * a table view carries every value for screen readers and anyone who prefers numbers.
 */
export function DailySalesChart({ days }: { days: DayPoint[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [table]);

  const values = useMemo(() => days.map((d) => toMinor(d.sales) / 100), [days]);
  const max = niceMax(Math.max(...values, 0));
  const compact = max >= 10_000;
  const H = 180;
  const left = compact ? 40 : 52;
  const top = 8;
  const bottom = 24;
  const plotW = width - left - 4;
  const plotH = H - top - bottom;
  const slot = plotW / Math.max(days.length, 1);
  const barW = Math.max(2, Math.min(24, slot - 2)); // 2 px surface gap between neighbours
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  const labelEvery = Math.ceil(days.length / Math.max(1, Math.floor(plotW / 56)));

  const bar = (i: number) => {
    const v = values[i]!;
    const x = left + i * slot + (slot - barW) / 2;
    const h = Math.max(0, (v / max) * plotH);
    if (h === 0) return '';
    const r = Math.min(4, barW / 2, h);
    const yb = top + plotH;
    const yt = yb - h;
    // Rounded data end, square at the baseline.
    return `M${x},${yb} L${x},${yt + r} Q${x},${yt} ${x + r},${yt} L${x + barW - r},${yt} Q${x + barW},${yt} ${x + barW},${yt + r} L${x + barW},${yb} Z`;
  };

  const pick = (clientX: number) => {
    const rect = wrap.current!.getBoundingClientRect();
    const i = Math.floor((clientX - rect.left - left) / slot);
    setActive(i >= 0 && i < days.length ? i : null);
  };

  const a = active != null ? days[active] : null;
  // Tooltip sits beside the bar (left of it in the right half), never on top of it.
  const barX = active != null ? left + active * slot + slot / 2 : 0;
  const tipRight = active != null && barX > width / 2;

  return (
    <div>
      {table ? (
        <div className="max-h-72 overflow-y-auto rounded-md border border-line">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-start text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-semibold">{t('Day')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('Bills')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('Sales')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {days.map((d) => (
                <tr key={d.date}>
                  <td className="px-3 py-1.5">{longDay(d.date)}</td>
                  <td className="num px-3 py-1.5 text-end">{d.bills}</td>
                  <td className="num px-3 py-1.5 text-end">{formatMinor(toMinor(d.sales))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          ref={wrap}
          dir="ltr"
          className="relative touch-pan-y select-none"
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
        >
          <svg width={width} height={H} role="img" aria-label={t('Sales per day, {a} to {b}', { a: shortDay(days[0]!.date), b: shortDay(days[days.length - 1]!.date) })}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={width - 4} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth={1} />
                <text x={left - 6} y={y(t) + 4} textAnchor="end" className="num fill-ink-muted text-[0.6875rem]">
                  {tick(t, compact)}
                </text>
              </g>
            ))}
            {days.map((d, i) => (
              <path key={d.date} d={bar(i)} className={active === null || active === i ? 'fill-[#4f46e5] dark:fill-[#818cf8]' : 'fill-[#4f46e5]/45 dark:fill-[#818cf8]/45'} />
            ))}
            {days.map((d, i) => {
              const last = i === days.length - 1;
              // Regular labels every few days; skip one that would bump into the last date.
              const show = last || (i % labelEvery === 0 && days.length - 1 - i >= labelEvery * 0.75) || days.length === 1;
              if (!show) return null;
              const cx = left + i * slot + slot / 2;
              return (
                <text
                  key={d.date}
                  x={last && days.length > 1 ? width - 4 : i === 0 ? Math.max(cx, left) : cx}
                  y={H - 6}
                  textAnchor={last && days.length > 1 ? 'end' : i === 0 ? 'start' : 'middle'}
                  className="fill-ink-muted text-[0.6875rem]"
                >
                  {shortDay(d.date)}
                </text>
              );
            })}
          </svg>
          {a && (
            <div
              className="pointer-events-none absolute top-0 whitespace-nowrap rounded-md border border-line bg-card px-3 py-2 text-xs shadow-lg"
              style={tipRight ? { right: width - barX + barW / 2 + 8 } : { left: barX + barW / 2 + 8 }}
              role="status"
            >
              <p className="font-semibold">{longDay(a.date)}</p>
              <p className="num">{formatMinor(toMinor(a.sales))}</p>
              <p className="text-ink-muted">
                {a.bills}{' '}{t('bill')}{a.bills === 1 ? '' : ps()}
              </p>
            </div>
          )}
        </div>
      )}
      <button type="button" className="mt-2 text-xs font-semibold text-primary underline" onClick={() => setTable((t) => !t)}>
        {table ? t('Show as chart') : t('Show as table')}
      </button>
    </div>
  );
}
