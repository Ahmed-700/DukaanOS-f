/**
 * Device-level display settings (Settings → Display). Stored per phone, not per account,
 * so an older shopkeeper's big text survives a cashier signing in on the same device.
 * index.html applies the same values before first paint; keep the two in step.
 */
export type TextSize = 'normal' | 'large' | 'xl';
export interface DisplayPrefs {
  size: TextSize;
  contrast: boolean;
}

const KEY = 'dukaanos-display';
const SCALE: Record<TextSize, number> = { normal: 1, large: 1.125, xl: 1.25 };

export function getDisplayPrefs(): DisplayPrefs {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<DisplayPrefs>;
    return { size: d.size && d.size in SCALE ? d.size : 'normal', contrast: !!d.contrast };
  } catch {
    return { size: 'normal', contrast: false };
  }
}

export function applyDisplayPrefs(p: DisplayPrefs = getDisplayPrefs()) {
  const root = document.documentElement;
  if (p.size === 'normal') root.style.removeProperty('--text-scale');
  else root.style.setProperty('--text-scale', String(SCALE[p.size]));
  root.classList.toggle('hc', p.contrast);
}

export function setDisplayPrefs(p: DisplayPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode: still apply for this session */
  }
  applyDisplayPrefs(p);
}
