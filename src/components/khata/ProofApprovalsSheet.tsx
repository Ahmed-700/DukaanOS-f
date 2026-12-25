import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ImageOff, Inbox, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, ApiError } from '../../lib/apiClient';
import { formatMoney, toMinor } from '../../lib/currency';
import { relativeDay } from '../../lib/dates';
import { formatBytes } from '../../lib/imageCompressor';
import type { PaymentProof } from '../../types/database';
import { BottomSheet } from '../ui/BottomSheet';
import { FilterPills } from '../ui/FilterPills';
import { NumericKeypadInput } from '../ui/NumericKeypadInput';
import { Button, EmptyState, Input, Pill } from '../ui/primitives';
import { SkeletonList } from '../ui/SkeletonList';
import { useToast } from '../ui/Toast';

type Status = 'pending' | 'approved' | 'rejected';

/**
 * Manual review of payment screenshots. Zero auto-acceptance: Approve atomically credits the
 * customer (server transaction); Reject leaves the balance untouched.
 */
export function ProofApprovalsSheet({ open, onClose, canReview }: { open: boolean; onClose: () => void; canReview: boolean }) {
  const [status, setStatus] = useState<Status>('pending');
  const [selected, setSelected] = useState<PaymentProof | null>(null);
  const q = useQuery({
    queryKey: ['proofs', status],
    enabled: open,
    queryFn: async () => (await api<{ proofs: PaymentProof[] }>(`/proofs?status=${status}`)).proofs,
  });

  return (
    <>
      <BottomSheet open={open && !selected} onClose={onClose} title="Payment approvals" size="lg">
        <div className="mb-3">
          <FilterPills
            label="Proof status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'pending', label: 'Pending' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
            ]}
          />
        </div>
        {q.isLoading ? (
          <SkeletonList rows={3} />
        ) : !q.data?.length ? (
          <EmptyState icon={<Inbox className="size-6" />} title={status === 'pending' ? 'Nothing to review' : `No ${status} proofs`} body="Customers can upload screenshots from the reminder link." />
        ) : (
          <ul className="divide-y divide-line rounded-md border border-line">
            {q.data.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => setSelected(p)} className="pressable flex w-full items-center gap-3 p-3 text-left hover:bg-muted/60">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{p.customer_name}</p>
                    <p className="text-xs text-ink-muted">
                      {relativeDay(p.created_at)} ·{' '}
                      {p.source === 'owner_share' ? 'Shared by staff' : p.link_purpose === 'statement' ? 'From statement link' : 'From reminder link'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="num font-semibold text-cash dark:text-cash-accent">{p.claimed_amount ? formatMoney(p.approved_amount ?? p.claimed_amount) : '—'}</p>
                    {p.status !== 'pending' && <Pill tone={p.status === 'approved' ? 'cash' : 'rose'}>{p.status}</Pill>}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </BottomSheet>
      <ProofReview proof={selected} canReview={canReview} onClose={() => setSelected(null)} />
    </>
  );
}

function ProofReview({ proof, canReview, onClose }: { proof: PaymentProof | null; canReview: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);

  const img = useQuery({
    queryKey: ['proof-image', proof?.id],
    enabled: !!proof,
    staleTime: 60_000,
    queryFn: () => api<{ url: string }>(`/proofs/${proof!.id}/image`),
  });

  const [lastId, setLastId] = useState<string | null>(null);
  if (proof && proof.id !== lastId) {
    setLastId(proof.id);
    setAmount(proof.claimed_amount ? String(Number(proof.claimed_amount)) : '');
    setNote('');
  }

  const act = async (kind: 'approve' | 'reject') => {
    if (!proof) return;
    if (kind === 'approve' && !(toMinor(amount || '0') > 0)) return toast.error('Enter the amount you received');
    setBusy(kind);
    try {
      const r = await api<{ balance_after?: string }>(`/proofs/${proof.id}/${kind}`, {
        body: kind === 'approve' ? { amount, note: note || null } : { note: note || null },
      });
      toast.success(kind === 'approve' ? `Approved. ${proof.customer_name} now owes ${formatMoney(r.balance_after ?? '0')}` : 'Rejected. Balance unchanged');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['proofs'] }),
        qc.invalidateQueries({ queryKey: ['customer', proof.customer_id] }),
        qc.invalidateQueries({ queryKey: ['customers'] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      onClose();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(null);
    }
  };

  const pending = proof?.status === 'pending';
  return (
    <BottomSheet
      open={!!proof}
      onClose={onClose}
      dismissible={!busy}
      size="lg"
      title={proof ? `${proof.customer_name}` : ''}
      footer={
        pending && canReview ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="danger-soft" size="lg" icon={<X className="size-5" />} loading={busy === 'reject'} disabled={!!busy} onClick={() => void act('reject')}>
              Reject
            </Button>
            <Button variant="cash" size="lg" icon={<Check className="size-5" />} loading={busy === 'approve'} disabled={!!busy} onClick={() => void act('approve')}>
              Approve
            </Button>
          </div>
        ) : undefined
      }
    >
      {proof && (
        <div className="space-y-4">
          <div className="grid min-h-48 place-items-center overflow-hidden rounded-md border border-line bg-muted">
            {img.data ? (
              <a href={img.data.url} target="_blank" rel="noopener noreferrer">
                <img src={img.data.url} alt={`Payment screenshot from ${proof.customer_name}`} className="max-h-[50dvh] w-auto object-contain" />
              </a>
            ) : img.isError ? (
              <span className="flex items-center gap-2 text-sm text-ink-muted">
                <ImageOff className="size-5" /> Could not load image
              </span>
            ) : (
              <div className="skeleton h-48 w-full" />
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded bg-muted p-3">
              <p className="text-xs text-ink-muted">Customer says</p>
              <p className="num font-semibold">{proof.claimed_amount ? formatMoney(proof.claimed_amount) : '—'}</p>
            </div>
            <div className="rounded bg-muted p-3">
              <p className="text-xs text-ink-muted">Current balance</p>
              <p className="num font-semibold">{formatMoney(proof.current_balance)}</p>
            </div>
          </div>
          {proof.note && <p className="rounded bg-muted p-3 text-sm">“{proof.note}”</p>}
          <p className="num text-xs text-ink-muted">
            {relativeDay(proof.created_at)} · {formatBytes(proof.size_bytes)}
          </p>
          {pending && canReview && (
            <>
              <NumericKeypadInput label="Amount received in your bank" tone="cash" value={amount} onChange={setAmount} />
              <Input placeholder="Note (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
              <p className="text-xs text-ink-muted">Check your bank app first. Approve only what actually arrived.</p>
            </>
          )}
          {pending && !canReview && <p className="rounded bg-amber-tint p-3 text-sm text-on-amber-tint">Only the owner can approve or reject payments.</p>}
          {!pending && (
            <p className="text-sm">
              <Pill tone={proof.status === 'approved' ? 'cash' : 'rose'}>{proof.status}</Pill>{' '}
              {proof.review_note && <span className="text-ink-muted">{proof.review_note}</span>}
            </p>
          )}
          <Link to={`/khata/${proof.customer_id}`} onClick={onClose} className="block text-sm font-semibold text-primary">
            Open {proof.customer_name}'s khata →
          </Link>
        </div>
      )}
    </BottomSheet>
  );
}
