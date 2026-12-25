import { useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Link2, Send, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/apiClient';
import { fullDate } from '../../lib/dates';
import { copyText, shareText } from '../../lib/share';
import { dayLabel } from '../../lib/whatsapp';
import { LinkValidityPicker } from '../khata/LinkValidityPicker';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { t } from '../../i18n';

export interface SendLoginTarget {
  id: string;
  display_name: string | null;
  username: string | null;
  phone: string | null;
  /** They already picked their own password (default to sending just the username). */
  hasOwnPassword: boolean;
}

const LINK_PLACEHOLDER = '🔗 (one-time link is added when you share)';

/**
 * Send a cashier their login on WhatsApp. Passwords are never sent: the cashier gets a
 * one-time link (valid 1–7 days) to choose their own. If they already have a password,
 * the default is just the app link + their username.
 */
export function SendLoginSheet({ open, onClose, member, shopName }: { open: boolean; onClose: () => void; member: SendLoginTarget | null; shopName: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [mode, setMode] = useState<'setup' | 'username'>('setup');
  const [days, setDays] = useState<number | null>(null);
  const [daysError, setDaysError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'copy' | 'share' | null>(null);
  const [link, setLink] = useState<{ days: number; url: string; expires_at: string } | null>(null);

  useEffect(() => {
    if (open && member) {
      setMode(member.hasOwnPassword ? 'username' : 'setup');
      setDays(null);
      setDaysError(null);
      setLink(null);
    }
  }, [open, member]);

  if (!member) return null;
  const name = member.display_name ?? member.username ?? '';
  const loginUrl = `${window.location.origin}/login`;
  const activeLink = link && link.days === days ? link : null;

  const message = (url: string | null) =>
    mode === 'username'
      ? [
          t('Assalam o Alaikum {name},', { name }),
          '',
          t('Your DukaanOS cashier login for *{a}*:', { a: shopName }),
          '',
          `Open: ${loginUrl}`,
          `Username: ${member.username}`,
          '',
          'Sign in with the password you chose. Forgot it? Ask me for a new link.',
        ].join('\n')
      : [
          t('Assalam o Alaikum {name},', { name }),
          '',
          t('You’ve been added as a cashier at *{a}* on DukaanOS.', { a: shopName }),
          '',
          days ? t('Tap this link to set your password and start (valid for {days}):', { days: dayLabel(days) }) : t('Tap this link to set your password and start:'),
          url ?? LINK_PLACEHOLDER,
          '',
          t('Your username: {a}', { a: member.username }),
        ].join('\n');

  /** Create (or reuse) the one-time link for the chosen validity, return the final text. */
  const build = async (): Promise<string | null> => {
    if (mode === 'username') return message(null);
    if (!days) {
      setDaysError('Choose how many days the link stays active');
      return null;
    }
    if (activeLink) return message(activeLink.url);
    try {
      const r = await api<{ url: string; expires_at: string; valid_days: number }>(`/team/members/${member.id}/setup-link`, { body: { days } });
      setLink({ days, url: r.url, expires_at: r.expires_at });
      void qc.invalidateQueries({ queryKey: ['team'] });
      return message(r.url);
    } catch (e) {
      toast.error((e as ApiError).message);
      return null;
    }
  };

  const share = async () => {
    setBusy('share');
    try {
      const text = await build();
      if (!text) return;
      const r = await shareText(text, { phone: member.phone, prefer: member.phone ? 'whatsapp' : 'native', title: t('DukaanOS login') });
      if (r === 'copied') toast.success(t('Copied: paste it in WhatsApp'));
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    setBusy('copy');
    try {
      const text = await build();
      if (text && (await copyText(text))) toast.success(t('Login message copied'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      title={t('Send login to {a}', { a: name })}
      footer={
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <Button variant="secondary" icon={<Copy className="size-4" />} loading={busy === 'copy'} disabled={!!busy} onClick={() => void copy()}>
            {t('Copy')}
          </Button>
          <Button variant="cash" icon={<Send className="size-4" />} loading={busy === 'share'} disabled={!!busy} onClick={() => void share()}>
            {member.phone ? t('Send on WhatsApp') : t('Share on WhatsApp')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {member.hasOwnPassword && (
          <div className="rounded-md bg-muted p-3 text-sm">
            <p className="font-semibold">{name}{' '}{t('already set their own password.')}</p>
            <div className="mt-2 grid gap-2">
              <label className="flex items-start gap-2">
                <input type="radio" name="send-mode" checked={mode === 'username'} onChange={() => setMode('username')} className="mt-1 accent-[var(--color-primary)]" />
                <span>{t('Send the app link and their username')}</span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="send-mode" checked={mode === 'setup'} onChange={() => setMode('setup')} className="mt-1 accent-[var(--color-primary)]" />
                <span>{t('They forgot it: send a link to set a new password')}</span>
              </label>
            </div>
            {mode === 'setup' && (
              <p className="mt-2 flex items-start gap-1.5 rounded bg-amber-tint p-2 text-xs text-on-amber-tint">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />{' '}{t('Their current password stops working once they set a new one.')}
              </p>
            )}
          </div>
        )}

        {mode === 'setup' && (
          <>
            <p className="flex items-start gap-2 text-sm text-ink-muted">
              <KeyRound className="mt-0.5 size-4 shrink-0 text-primary" />
              {t('No password is sent.')}{' '}{name}{' '}{t('opens the link once, chooses their own password and is signed in.')}
            </p>
            <LinkValidityPicker
              who={name || 'They'}
              value={days}
              error={daysError}
              onChange={(d) => {
                setDays(d);
                setDaysError(null);
              }}
            />
          </>
        )}

        <div className="rounded-md border border-line bg-muted p-3">
          <p className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {t('Preview')}
            {activeLink && (
              <span className="flex items-center gap-1 normal-case tracking-normal text-cash dark:text-cash-accent">
                <Link2 className="size-3.5" />{' '}{t('Link ready · expires')}{' '}{fullDate(activeLink.expires_at)}
              </span>
            )}
          </p>
          <pre className="num whitespace-pre-wrap break-words text-xs leading-5">{message(activeLink?.url ?? null)}</pre>
        </div>
        {!member.phone && <p className="text-xs text-ink-muted">{t('Tip: add')}{' '}{name}{t('’s WhatsApp number in their details so this opens their chat directly.')}</p>}
        {mode === 'setup' && <p className="text-xs text-ink-muted">{t('Sending a new link cancels any older link you sent')}{' '}{name}.</p>}
      </div>
    </BottomSheet>
  );
}
