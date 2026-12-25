/**
 * Outbound sharing: Web Share API where available, else WhatsApp (wa.me), else clipboard.
 */
export type ShareOutcome = 'shared' | 'whatsapp' | 'copied' | 'cancelled' | 'failed';

export function waLink(text: string, phone?: string | null) {
  const digits = phone ? phone.replace(/\D/g, '').replace(/^0(?=3)/, '92') : '';
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Legacy fallback for older WebViews.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export const canWebShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/**
 * prefer: 'native' tries the share sheet first (lets the shopkeeper pick WhatsApp Business,
 * SMS, etc.); 'whatsapp' goes straight to a chat with `phone`.
 */
export async function shareText(
  text: string,
  opts: { title?: string; phone?: string | null; prefer?: 'native' | 'whatsapp' } = {},
): Promise<ShareOutcome> {
  if (opts.prefer !== 'whatsapp' && canWebShare()) {
    try {
      await navigator.share({ title: opts.title, text });
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'cancelled';
      // fall through to wa.me
    }
  }
  // `noopener` makes window.open return null even on success, so open without it and
  // sever the opener manually. If a popup blocker eats it (common after an await), copy
  // the text first, then hand off to WhatsApp in this tab.
  const w = window.open(waLink(text, opts.phone), '_blank');
  if (w) {
    w.opener = null;
    return 'whatsapp';
  }
  const copied = await copyText(text);
  if (/android|iphone|ipad|ipod/i.test(navigator.userAgent)) {
    window.location.assign(waLink(text, opts.phone));
    return 'whatsapp';
  }
  return copied ? 'copied' : 'failed';
}
