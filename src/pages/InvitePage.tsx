import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Clock, LogIn, Store, UserCheck, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button, Card, Pill } from '../components/ui/primitives';
import { SkeletonBlock } from '../components/ui/SkeletonList';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { useAuth } from '../hooks/useAuth';
import { useMe } from '../hooks/useShopData';
import { api, ApiError } from '../lib/apiClient';
import { fullDate } from '../lib/dates';
import { clearPendingInvite, savePendingInvite } from '../lib/pendingInvite';
import type { InvitePreview } from '../types/api';

const STATUS_COPY: Record<Exclude<InvitePreview['status'], 'valid'>, string> = {
  expired: 'This invite has expired. Ask the shop owner to send you a new one.',
  used: 'This invite has already been used.',
  revoked: 'The owner cancelled this invite. Ask them for a new one.',
};

/**
 * /invite/:token. A cashier opens the owner's link, signs in or creates an account, and
 * joins the shop with cashier access. The token is remembered across email confirmation.
 */
export default function InvitePage() {
  const { token = '' } = useParams();
  const { session, loading, signOut } = useAuth();
  const me = useMe(!!session);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview = useQuery({
    queryKey: ['invite', token],
    retry: false,
    queryFn: () => api<InvitePreview>(`/invites/${encodeURIComponent(token)}`, { auth: false }),
  });

  useEffect(() => {
    if (preview.data?.status === 'valid') savePendingInvite(token);
    else if (preview.data || preview.isError) clearPendingInvite();
  }, [preview.data, preview.isError, token]);

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/invites/${encodeURIComponent(token)}/accept`, { method: 'POST' });
      clearPendingInvite();
      await qc.invalidateQueries({ queryKey: ['me'] });
      navigate('/', { replace: true });
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const inv = preview.data;
  const alreadyInShop = !!me.data?.shop;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center gap-3 border-b border-line px-4">
        <div className="grid size-8 place-items-center rounded-md bg-primary text-white">
          <Store className="size-4" />
        </div>
        <p className="flex-1 text-lg font-semibold">DukaanOS</p>
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
        {preview.isLoading || loading ? (
          <SkeletonBlock className="h-72 rounded-md" />
        ) : preview.isError || !inv ? (
          <Card className="animate-rise-in text-center md:p-6">
            <CircleAlert className="mx-auto mb-3 size-10 text-rose" />
            <h1 className="font-display text-2xl">Invite not found</h1>
            <p className="mt-2 text-sm text-ink-muted">This invite link is not valid. Check you copied the whole link, or ask the owner for a new one.</p>
          </Card>
        ) : inv.status !== 'valid' ? (
          <Card className="animate-rise-in text-center md:p-6">
            <CircleAlert className="mx-auto mb-3 size-10 text-amber-accent" />
            <h1 className="font-display text-2xl">Invite can’t be used</h1>
            <p className="mt-2 text-sm text-ink-muted">{STATUS_COPY[inv.status]}</p>
          </Card>
        ) : (
          <Card className="animate-rise-in md:p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">You’re invited</p>
            <h1 className="mt-1 font-display text-2xl leading-tight">
              Join <span className="text-primary">{inv.shop_name}</span>
            </h1>
            <div className="mt-4 space-y-2 rounded-md bg-muted p-3 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-muted">Name</span>
                <span className="font-semibold">{inv.display_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Role</span>
                <Pill tone="primary">Cashier</Pill>
              </div>
              {inv.shift_start && inv.shift_end && (
                <div className="flex justify-between">
                  <span className="text-ink-muted">Shift</span>
                  <span className="num font-semibold">
                    {inv.shift_start}–{inv.shift_end}
                  </span>
                </div>
              )}
              {inv.email_hint && (
                <div className="flex justify-between">
                  <span className="text-ink-muted">For email</span>
                  <span className="font-semibold">{inv.email_hint}</span>
                </div>
              )}
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
              <Clock className="size-3.5" /> Valid until {fullDate(inv.expires_at)}
            </p>
            <p className="mt-3 text-sm text-ink-muted">
              Cashiers can make sales, add khata entries and expenses, send reminders and do refunds with a reason. The owner manages prices, settings and the day close.
            </p>

            {error && (
              <p role="alert" className="mt-4 rounded bg-rose-tint p-3 text-sm font-semibold text-on-rose-tint">
                {error}
              </p>
            )}

            <div className="mt-5 grid gap-2">
              {!session ? (
                <>
                  <Link to="/login?mode=signup">
                    <Button block size="lg" icon={<UserPlus className="size-5" />}>
                      Create account &amp; join
                    </Button>
                  </Link>
                  <Link to="/login">
                    <Button block variant="secondary" icon={<LogIn className="size-4" />}>
                      I already have an account
                    </Button>
                  </Link>
                </>
              ) : alreadyInShop ? (
                <>
                  <p className="rounded bg-amber-tint p-3 text-sm text-on-amber-tint">
                    You’re signed in as <b>{me.data?.user.email}</b>, which already belongs to a shop. Sign out and use another email to accept.
                  </p>
                  <Button block variant="secondary" onClick={() => void signOut()}>
                    Sign out
                  </Button>
                </>
              ) : (
                <>
                  <Button block size="lg" variant="cash" loading={busy} icon={<UserCheck className="size-5" />} onClick={() => void accept()}>
                    Join as cashier
                  </Button>
                  <p className="text-center text-xs text-ink-muted">Signed in as {me.data?.user.email}</p>
                </>
              )}
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}
