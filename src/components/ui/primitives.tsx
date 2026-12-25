import { Loader2 } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';

type Variant = 'primary' | 'cash' | 'rose' | 'amber' | 'secondary' | 'ghost' | 'outline-cash' | 'danger-soft' | 'khata' | 'tint';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-white hover:bg-primary-hover',
  cash: 'bg-cash text-white hover:brightness-110',
  rose: 'bg-rose text-white hover:brightness-110',
  amber: 'bg-amber text-white hover:brightness-110',
  secondary: 'bg-muted text-ink hover:bg-line',
  ghost: 'text-ink hover:bg-muted',
  'outline-cash': 'border border-cash/40 bg-cash-tint text-on-cash-tint hover:brightness-95',
  'danger-soft': 'bg-rose-tint text-on-rose-tint hover:brightness-95',
  khata: 'border border-rose/50 bg-rose-tint text-on-rose-tint hover:brightness-95',
  tint: 'border border-primary/40 bg-primary-tint text-on-primary-tint hover:brightness-95',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'md' | 'lg' | 'sm';
  loading?: boolean;
  icon?: ReactNode;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, block, className = '', children, disabled, ...rest },
  ref,
) {
  const sizes = size === 'lg' ? 'h-14 px-5 text-base' : size === 'sm' ? 'h-9 px-3 text-xs' : 'h-12 px-4 text-sm';
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`pressable inline-flex items-center justify-center gap-2 rounded font-semibold tracking-[0.1px] ${sizes} ${VARIANTS[variant]} ${block ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

export function Card({ className = '', children, as: As = 'div' }: { className?: string; children: ReactNode; as?: 'div' | 'section' }) {
  return <As className={`rounded-md border border-line bg-card p-4 ${className}`}>{children}</As>;
}

export function Label({ htmlFor, children, hint }: { htmlFor?: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between text-sm font-semibold">
      <span>{children}</span>
      {hint && <span className="text-xs font-medium text-ink-muted">{hint}</span>}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; mono?: boolean }>(
  function Input({ className = '', invalid, mono, ...rest }, ref) {
    return (
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={`h-12 w-full rounded border bg-card px-3 outline-none transition-[border-color] duration-100 placeholder:text-ink-muted/70 focus:border-primary ${
          invalid ? 'border-rose' : 'border-line'
        } ${mono ? 'num' : ''} ${className}`}
        {...rest}
      />
    );
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function Textarea({ className = '', invalid, ...rest }, ref) {
    return (
      <textarea
        ref={ref}
        aria-invalid={invalid || undefined}
        className={`min-h-20 w-full rounded border bg-card px-3 py-2.5 outline-none focus:border-primary ${invalid ? 'border-rose' : 'border-line'} ${className}`}
        {...rest}
      />
    );
  },
);

export function FieldError({ children, id }: { children?: ReactNode; id?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-xs font-semibold text-rose">
      {children}
    </p>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div>
      <Label htmlFor={htmlFor} hint={hint}>
        {label}
      </Label>
      {children}
      <FieldError>{error}</FieldError>
    </div>
  );
}

type Tone = 'cash' | 'rose' | 'amber' | 'primary' | 'muted';
const TONES: Record<Tone, string> = {
  cash: 'bg-cash-tint text-on-cash-tint',
  rose: 'bg-rose-tint text-on-rose-tint',
  amber: 'bg-amber-tint text-on-amber-tint',
  primary: 'bg-primary-tint text-on-primary-tint',
  muted: 'bg-muted text-ink-muted',
};

export function Pill({ tone = 'muted', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold ${TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className = '',
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: ReactNode }>;
  className?: string;
}) {
  return (
    <div role="radiogroup" className={`grid gap-2 ${className}`} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`pressable flex h-12 items-center justify-center gap-2 rounded border text-sm font-semibold ${
            value === o.value ? 'border-primary bg-primary-tint text-on-primary-tint' : 'border-line bg-card text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-3 grid size-12 place-items-center rounded-full bg-muted text-ink-muted">{icon}</div>
      <p className="text-base font-semibold">{title}</p>
      {body && <p className="mt-1 max-w-xs text-sm text-ink-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-[1.75rem] leading-[34px] tracking-[-0.25px] md:text-4xl md:leading-[42px] md:tracking-[-0.5px]">
          {title}
        </h1>
        {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
