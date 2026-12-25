import type { ReactNode } from 'react';

export interface PillOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  icon?: ReactNode;
}

/** Horizontal, scrollable quick-filter pills (Khata, Stock, Activity, Approvals). */
export function FilterPills<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: PillOption<T>[];
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:px-0">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`pressable flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold ${
              active ? 'border-primary bg-primary text-white' : 'border-line bg-card text-ink hover:bg-muted'
            }`}
          >
            {o.icon}
            {o.label}
            {o.count !== undefined && o.count > 0 && (
              <span className={`num rounded-full px-1.5 text-xs ${active ? 'bg-white/20' : 'bg-muted text-ink-muted'}`}>{o.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
