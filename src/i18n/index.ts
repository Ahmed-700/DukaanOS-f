import { en, type MessageKey } from './en';

/**
 * Three languages: English, Roman Urdu and Urdu (right-to-left).
 *
 *   t('You Gave')                    → the phrase in the chosen language
 *   t('Pay by {date}', { date })     → with values filled in
 *
 * English text is the key, so screens stay readable in code and any phrase without a
 * translation simply shows in English. Only the chosen language's dictionary is loaded.
 * Changing language reloads the app (it's a once-in-a-while setting).
 */
export type Locale = 'en' | 'roman' | 'ur';
export type { MessageKey };

export const LOCALES: Array<{ value: Locale; label: string; native: string }> = [
  { value: 'en', label: 'English', native: 'English' },
  { value: 'roman', label: 'Roman Urdu', native: 'Roman Urdu' },
  { value: 'ur', label: 'Urdu', native: 'اردو' },
];

const KEY = 'dukaanos-locale';
let locale: Locale = 'en';
let dict: Record<string, string> = {};

function stored(): Locale {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'roman' || v === 'ur' ? v : 'en';
  } catch {
    return 'en';
  }
}

export async function initI18n() {
  locale = stored();
  applyLocale();
  if (locale === 'ur') {
    const [d] = await Promise.all([
      import('./ur').then((m) => m.ur),
      import('@fontsource/noto-nastaliq-urdu/arabic-400.css'),
      import('@fontsource/noto-nastaliq-urdu/arabic-700.css'),
    ]);
    dict = d;
  } else if (locale === 'roman') {
    dict = (await import('./roman')).roman;
  }
}

export const getLocale = () => locale;
export const isRtl = () => locale === 'ur';

export function setLocale(l: Locale) {
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* private mode */
  }
  window.location.reload();
}

export function applyLocale() {
  const root = document.documentElement;
  root.lang = locale === 'ur' ? 'ur' : locale === 'roman' ? 'ur-Latn' : 'en';
  root.dir = locale === 'ur' ? 'rtl' : 'ltr';
}

/** Translate an English phrase (or a short key like 'nav.home'). */
export function t(text: MessageKey | (string & {}), vars?: Record<string, string | number | null | undefined>) {
  const english = (en as Record<string, string>)[text] ?? text;
  const msg = dict[english] ?? english;
  return vars ? msg.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k] ?? '') : `{${k}}`)) : msg;
}

/** English plural ending for "{n} item{s}" style text; Urdu words take none. */
export const ps = (suffix = 's') => (locale === 'ur' ? '' : suffix);
