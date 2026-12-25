import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === 'dark' ? t('Switch to light mode') : t('Switch to dark mode')}
      className={`pressable grid size-11 place-items-center rounded border border-transparent text-ink hover:border-line hover:bg-muted ${className}`}
    >
      {theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </button>
  );
}
