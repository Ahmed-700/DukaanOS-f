/**
 * Remembers an invite link across sign-up → email confirmation → callback, so a new
 * cashier lands back on the invite instead of the "set up a new shop" screen.
 */
const KEY = 'dukaanos-invite';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function savePendingInvite(token: string) {
  if (TOKEN.test(token)) localStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() }));
}

export function getPendingInvite(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { token: string; at: number } | null;
    if (!v || !TOKEN.test(v.token) || Date.now() - v.at > 7 * 86_400_000) return null;
    return v.token;
  } catch {
    return null;
  }
}

export const clearPendingInvite = () => localStorage.removeItem(KEY);
