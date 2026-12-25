import { CircleCheck, CircleX, Eye, EyeOff } from 'lucide-react';
import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { Input } from '../ui/primitives';
import { t } from '../../i18n';

export const PASSWORD_RULES = [
  { id: 'len', label: t('At least 8 characters'), test: (p: string) => p.length >= 8 },
  { id: 'upper', label: t('One upper-case letter (A–Z)'), test: (p: string) => /[A-Z]/.test(p) },
  { id: 'lower', label: t('One lower-case letter (a–z)'), test: (p: string) => /[a-z]/.test(p) },
  { id: 'num', label: t('One number (0–9)'), test: (p: string) => /\d/.test(p) },
  { id: 'special', label: t('One special character (e.g. ! @ # $ %)'), test: (p: string) => /[^A-Za-z0-9\s]/.test(p) },
] as const;

export const passwordIsStrong = (p: string) => PASSWORD_RULES.every((r) => r.test(p)) && p.length <= 72;

/** Password input with a show/hide toggle. */
export const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function PasswordInput({ className = '', ...rest }, ref) {
    const [show, setShow] = useState(false);
    return (
      <div className="relative">
        <Input ref={ref} type={show ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" className={`pe-12 ${className}`} maxLength={72} {...rest} />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? t('Hide password') : t('Show password')}
          aria-pressed={show}
          className="pressable absolute end-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-ink-muted hover:bg-muted"
        >
          {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
      </div>
    );
  },
);

/** Live rule checklist: each line turns green as it's satisfied. */
export function PasswordChecklist({ password, id }: { password: string; id?: string }) {
  return (
    <ul id={id} className="mt-2 space-y-1" aria-live="polite">
      {PASSWORD_RULES.map((r) => {
        const ok = r.test(password);
        return (
          <li key={r.id} className={`flex items-center gap-2 text-sm ${ok ? 'text-cash dark:text-cash-accent' : 'text-rose dark:text-rose-accent'}`}>
            {ok ? <CircleCheck className="size-4 shrink-0" /> : <CircleX className="size-4 shrink-0" />}
            <span>{r.label}</span>
            <span className="sr-only">{ok ? t('(done)') : t('(missing)')}</span>
          </li>
        );
      })}
    </ul>
  );
}
