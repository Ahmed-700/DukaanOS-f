import { en, type MessageKey } from './en';
export type { MessageKey };

/**
 * Minimal i18n foundation: `t('nav.home')`, with `{name}` placeholders.
 * Only English ships today. Adding a language = a new dictionary + an entry in DICTS;
 * the choice is stored per device in localStorage and applied to <html lang/dir>.
 */
export type Locale = 'en';
const DICTS: Record<Locale, Partial<Record<MessageKey, string>>> = { en };
const RTL: Locale[] = [];
const KEY = 'dukaanos-locale';

let locale: Locale = (() => {
  try {
    const v = localStorage.getItem(KEY) as Locale | null;
    return v && v in DICTS ? v : 'en';
  } catch {
    return 'en';
  }
})();

export function getLocale() {
  return locale;
}

export function setLocale(l: Locale) {
  locale = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* ignore */
  }
  applyLocale();
}

export function applyLocale() {
  document.documentElement.lang = locale;
  document.documentElement.dir = RTL.includes(locale) ? 'rtl' : 'ltr';
}

export function t(key: MessageKey, vars?: Record<string, string | number>) {
  const msg = DICTS[locale][key] ?? en[key];
  return vars ? msg.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`)) : msg;
}
