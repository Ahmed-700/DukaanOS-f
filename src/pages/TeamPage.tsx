import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Copy, KeyRound, Link2, MoreHorizontal, Share2, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BottomSheet } from '../components/ui/BottomSheet';
import { useConfirm } from '../components/ui/ConfirmDialog';
import { Button, Card, EmptyState, Field, Input, PageHeader, Pill } from '../components/ui/primitives';
import { SkeletonList } from '../components/ui/SkeletonList';
import { useToast } from '../components/ui/Toast';
import { useShop } from '../hooks/useShopData';
import { api, ApiError } from '../lib/apiClient';
import { fullDate, relativeDay } from '../lib/dates';
import { copyText, shareText } from '../lib/share';
import { emailSchema, personNameSchema } from '../lib/validators';
import type { TeamInvite, TeamMember } from '../types/api';
import { LinkValidityPicker } from '../components/khata/LinkValidityPicker';

interface TeamResponse {
  members: TeamMember[];
  invites: TeamInvite[];
}

const shiftText = (s: string | null, e: string | null) => (s && e ? `${s}–${e}` : 'No shift set');

export default function TeamPage() {
  const { shop } = useShop();
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const q = useQuery({ queryKey: ['team'], queryFn: () => api<TeamResponse>('/team') });

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Team"
        subtitle={`People who can use ${shop?.name ?? 'your shop'}`}
        action={
          <Button icon={<UserPlus className="size-5" />} onClick={() => setInviting(true)}>
            <span className="hidden sm:inline">Invite cashier</span>
          </Button>
        }
      />

      {q.isLoading ? (
        <SkeletonList rows={3} />
      ) : q.isError || !q.data ? (
        <Card className="text-sm text-rose">{(q.error as Error)?.message ?? 'Could not load team'}</Card>
      ) : (
        <div className="space-y-6">
          <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
            {q.data.members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                <div className={`grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold ${m.role === 'owner' ? 'bg-primary text-white' : 'bg-primary-tint text-on-primary-tint'}`}>
                  {(m.display_name ?? m.email ?? '?').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate font-semibold">
                    {m.display_name ?? m.email}
                    {m.status === 'disabled' && <Pill tone="rose">Access off</Pill>}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {m.email}
                    {m.role === 'cashier' && (
                      <>
                        {' '}
                        · <span className="num">{shiftText(m.shift_start, m.shift_end)}</span>
                      </>
                    )}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    {m.last_seen_at ? `Last active ${relativeDay(m.last_seen_at)}` : 'Not active yet'}
                    {!m.has_pin && ' · no PIN yet'}
                  </p>
                </div>
                <Pill tone={m.role === 'owner' ? 'primary' : 'muted'}>{m.role === 'owner' ? 'Owner' : 'Cashier'}</Pill>
                {m.role === 'cashier' && (
                  <button type="button" aria-label={`Manage ${m.display_name}`} onClick={() => setEditing(m)} className="pressable grid size-10 place-items-center rounded-full hover:bg-muted">
                    <MoreHorizontal className="size-5" />
                  </button>
                )}
              </li>
            ))}
          </ul>

          {q.data.members.length === 1 && !q.data.invites.length && (
            <Card>
              <EmptyState
                icon={<Users className="size-6" />}
                title="No cashiers yet"
                body="Invite the people who work your counter. They get their own login with cashier access only."
                action={<Button onClick={() => setInviting(true)}>Invite cashier</Button>}
              />
            </Card>
          )}

          {q.data.invites.length > 0 && (
            <section>
              <h2 className="mb-2 text-lg font-semibold">Pending invites</h2>
              <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
                {q.data.invites.map((i) => (
                  <PendingInviteRow key={i.id} invite={i} />
                ))}
              </ul>
              <p className="mt-2 text-xs text-ink-muted">For security, invite links can’t be shown again after you create them. Cancel and invite again if the link was lost.</p>
            </section>
          )}

          <Card className="text-sm">
            <h2 className="mb-2 flex items-center gap-2 font-semibold">
              <ShieldCheck className="size-4 text-primary" /> What cashiers can do
            </h2>
            <ul className="grid gap-1 text-ink-muted sm:grid-cols-2">
              <li>✅ Make sales (cash, bank, khata, split)</li>
              <li>✅ Khata: You Gave / You Got</li>
              <li>✅ Add customers, send reminders & statements</li>
              <li>✅ Refunds with their PIN and a reason</li>
              <li>✅ Add cash expenses (see only their own)</li>
              <li>✅ Start / end their shift</li>
              <li>❌ Prices, stock changes, cost prices</li>
              <li>❌ Approve payments, day close, settings, team</li>
            </ul>
          </Card>
        </div>
      )}

      <InviteSheet open={inviting} onClose={() => setInviting(false)} />
      <MemberSheet member={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function PendingInviteRow({ invite }: { invite: TeamInvite }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Link2 className="size-5 shrink-0 text-ink-muted" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{invite.display_name}</p>
        <p className="text-xs text-ink-muted">
          {invite.email ?? 'Any email'} · expires {fullDate(invite.expires_at)}
        </p>
      </div>
      <Button
        size="sm"
        variant="danger-soft"
        onClick={async () => {
          if (!(await confirm({ title: 'Cancel invite?', body: `${invite.display_name} won't be able to use the link.`, confirmLabel: 'Cancel invite', tone: 'rose' }))) return;
          try {
            await api(`/team/invites/${invite.id}/revoke`, { method: 'POST' });
            await qc.invalidateQueries({ queryKey: ['team'] });
            toast.success('Invite cancelled');
          } catch (e) {
            toast.error((e as ApiError).message);
          }
        }}
      >
        Cancel
      </Button>
    </li>
  );
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function InviteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { shop } = useShop();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [days, setDays] = useState<number | null>(7);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ url: string; expires_at: string } | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setEmail('');
      setStart('');
      setEnd('');
      setDays(7);
      setErrors({});
      setLink(null);
    }
  }, [open]);

  const create = async () => {
    const e: Record<string, string | undefined> = {
      name: personNameSchema.safeParse(name).error?.issues[0]?.message,
      email: email.trim() ? emailSchema.safeParse(email).error?.issues[0]?.message : undefined,
      start: start && !TIME.test(start) ? 'Use HH:MM' : !start !== !end ? 'Give both start and end, or leave both empty' : undefined,
      days: days ? undefined : 'Choose how long the invite works',
    };
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    setBusy(true);
    try {
      const r = await api<{ url: string; expires_at: string }>('/team/invites', {
        body: {
          display_name: personNameSchema.parse(name),
          email: email.trim() ? emailSchema.parse(email) : '',
          shift_start: start || null,
          shift_end: end || null,
          days,
        },
      });
      setLink(r);
      await qc.invalidateQueries({ queryKey: ['team'] });
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const message = link
    ? `Assalam o Alaikum ${name.trim()},\n\nYou've been invited to use DukaanOS as a cashier at *${shop?.name ?? 'our shop'}*.\n\nOpen this link to create your account and join (valid until ${fullDate(link.expires_at)}):\n${link.url}`
    : '';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      title={link ? 'Invite ready' : 'Invite cashier'}
      footer={
        link ? (
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <Button variant="secondary" icon={<Copy className="size-4" />} onClick={async () => (await copyText(message)) && toast.success('Invite copied')}>
              Copy
            </Button>
            <Button variant="cash" icon={<Share2 className="size-4" />} onClick={() => void shareText(message, { title: 'DukaanOS invite' })}>
              Share on WhatsApp
            </Button>
          </div>
        ) : (
          <Button block size="lg" loading={busy} icon={<UserPlus className="size-5" />} onClick={() => void create()}>
            Create invite link
          </Button>
        )
      }
    >
      {link ? (
        <div className="space-y-3">
          <p className="text-sm text-ink-muted">Send this link to {name.trim()}. It works once and expires on {fullDate(link.expires_at)}.</p>
          <pre className="num whitespace-pre-wrap break-all rounded-md bg-muted p-3 text-xs leading-5">{message}</pre>
          <p className="text-xs text-ink-muted">Copy it now: for security the link can’t be shown again later.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="Cashier’s name" error={errors.name} htmlFor="inv-name">
            <Input id="inv-name" data-autofocus value={name} maxLength={60} placeholder="e.g. Ali Raza" onChange={(e) => setName(e.target.value)} invalid={!!errors.name} />
          </Field>
          <Field label="Their email" hint="Optional: only this email can accept" error={errors.email} htmlFor="inv-email">
            <Input id="inv-email" type="email" inputMode="email" autoCapitalize="none" value={email} placeholder="name@gmail.com" onChange={(e) => setEmail(e.target.value)} invalid={!!errors.email} />
          </Field>
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold">
              <Clock className="size-4 text-primary" /> Shift <span className="font-medium text-ink-muted">(optional, for labels only)</span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Input type="time" aria-label="Shift starts" value={start} onChange={(e) => setStart(e.target.value)} invalid={!!errors.start} />
              <Input type="time" aria-label="Shift ends" value={end} onChange={(e) => setEnd(e.target.value)} invalid={!!errors.start} />
            </div>
            {errors.start && <p className="mt-1 text-xs font-semibold text-rose">{errors.start}</p>}
          </div>
          <LinkValidityPicker value={days} onChange={setDays} error={errors.days} />
        </div>
      )}
    </BottomSheet>
  );
}

function MemberSheet({ member, onClose }: { member: TeamMember | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (member) {
      setName(member.display_name ?? '');
      setStart(member.shift_start ?? '');
      setEnd(member.shift_end ?? '');
      setError(null);
    }
  }, [member]);

  const done = async (msg: string) => {
    await qc.invalidateQueries({ queryKey: ['team'] });
    toast.success(msg);
    onClose();
  };

  const save = async () => {
    const nameErr = personNameSchema.safeParse(name).error?.issues[0]?.message;
    if (nameErr) return setError(nameErr);
    if (!start !== !end) return setError('Give both shift start and end, or leave both empty');
    setBusy(true);
    try {
      await api(`/team/members/${member!.id}`, { method: 'PATCH', body: { display_name: personNameSchema.parse(name), shift_start: start || null, shift_end: end || null } });
      await done('Saved');
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async () => {
    const off = member!.status === 'active';
    if (off && !(await confirm({ title: `Turn off ${member!.display_name}'s access?`, body: 'They will be signed out of the shop on their next action. You can turn it back on any time.', confirmLabel: 'Turn off', tone: 'rose' }))) return;
    setBusy(true);
    try {
      await api(`/team/members/${member!.id}`, { method: 'PATCH', body: { status: off ? 'disabled' : 'active' } });
      await done(off ? 'Access turned off' : 'Access turned on');
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!(await confirm({ title: `Remove ${member!.display_name}?`, body: 'They lose access completely. Their past sales stay in your records. You can invite them again later.', confirmLabel: 'Remove', tone: 'rose' }))) return;
    setBusy(true);
    try {
      await api(`/team/members/${member!.id}`, { method: 'DELETE' });
      await done('Removed from team');
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={!!member}
      onClose={onClose}
      dismissible={!busy}
      title={member?.display_name ?? 'Cashier'}
      footer={
        <Button block size="lg" loading={busy} onClick={() => void save()}>
          Save changes
        </Button>
      }
    >
      {member && (
        <div className="space-y-4">
          <p className="text-sm text-ink-muted">
            {member.email} · Cashier
            {!member.has_pin && (
              <span className="ml-1 inline-flex items-center gap-1">
                · <KeyRound className="size-3" /> no PIN yet
              </span>
            )}
          </p>
          <Field label="Name" htmlFor="m-name">
            <Input id="m-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-semibold">Shift (label only)</p>
            <div className="grid grid-cols-2 gap-2">
              <Input type="time" aria-label="Shift starts" value={start} onChange={(e) => setStart(e.target.value)} />
              <Input type="time" aria-label="Shift ends" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>
          {error && <p className="rounded bg-rose-tint p-3 text-sm font-semibold text-on-rose-tint">{error}</p>}
          <div className="grid grid-cols-2 gap-2 border-t border-line pt-4">
            <Button variant={member.status === 'active' ? 'secondary' : 'cash'} disabled={busy} onClick={() => void toggle()}>
              {member.status === 'active' ? 'Turn off access' : 'Turn access on'}
            </Button>
            <Button variant="danger-soft" icon={<Trash2 className="size-4" />} disabled={busy} onClick={() => void remove()}>
              Remove
            </Button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
