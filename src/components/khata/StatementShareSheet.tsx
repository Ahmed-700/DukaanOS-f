import { useQuery } from '@tanstack/react-query';
import { Copy, Link2, Share2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useShop } from '../../hooks/useShopData';
import { api, ApiError } from '../../lib/apiClient';
import { daysAgo, isoDay, shortDate } from '../../lib/dates';
import { copyText, shareText } from '../../lib/share';
import { statementMessage } from '../../lib/whatsapp';
import type { ShareLinkResponse, StatementResponse } from '../../types/api';
import type { Customer } from '../../types/database';
import { BottomSheet } from '../ui/BottomSheet';
import { Button, Field, Input, SegmentedControl } from '../ui/primitives';
import { SkeletonBlock } from '../ui/SkeletonList';
import { useToast } from '../ui/Toast';
import { LinkValidityPicker } from './LinkValidityPicker';
import { t } from '../../i18n';

type Range = '7d' | '30d' | 'all' | 'custom';
const LINK_PLACEHOLDER = '🔗 (record & Pay Now link is added when you share)';

/**
 * Statement for WhatsApp with a live read-only record link (/r/:token) the customer can
 * open to see their balance and tap Pay Now. The owner must choose 1–7 days of validity.
 */
export function StatementShareSheet({ open, onClose, customer }: { open: boolean; onClose: () => void; customer: Customer }) {
  const { shop } = useShop();
  const toast = useToast();
  const [range, setRange] = useState<Range>('30d');
  const [from, setFrom] = useState(isoDay(daysAgo(30)));
  const [to, setTo] = useState(isoDay(new Date()));
  const [days, setDays] = useState<number | null>(null);
  const [daysError, setDaysError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'copy' | 'share' | null>(null);
  // Reuse one link per (range, days) choice so tapping Share twice doesn't mint two links.
  const [link, setLink] = useState<{ key: string; url: string; days: number } | null>(null);

  useEffect(() => {
    if (open) {
      setDays(null);
      setDaysError(null);
      setLink(null);
    }
  }, [open]);

  const params = useMemo(() => {
    if (range === '7d') return { from: isoDay(daysAgo(7)), to: isoDay(new Date()) };
    if (range === '30d') return { from: isoDay(daysAgo(30)), to: isoDay(new Date()) };
    if (range === 'custom') return { from, to };
    return {} as { from?: string; to?: string };
  }, [range, from, to]);

  const q = useQuery({
    queryKey: ['statement', customer.id, params],
    enabled: open && !customer.pending,
    queryFn: () => api<StatementResponse>(`/customers/${customer.id}/statement?${new URLSearchParams(params as Record<string, string>)}`),
  });

  const rangeLabel = range === 'all' ? 'All time' : `${shortDate(params.from!)} – ${shortDate(params.to!)}`;
  const linkKey = `${params.from ?? ''}|${params.to ?? ''}|${days ?? ''}`;
  const activeLink = link && link.key === linkKey ? link : null;
  const preview = q.data && shop ? statementMessage(shop.name, q.data, rangeLabel, activeLink) : '';

  /** Validate the days choice, create (or reuse) the link, return the final message. */
  const buildMessage = async (): Promise<string | null> => {
    if (!q.data || !shop) return null;
    if (!days) {
      setDaysError('Choose how many days the link stays active');
      return null;
    }
    if (activeLink) return statementMessage(shop.name, q.data, rangeLabel, activeLink);
    try {
      const r = await api<ShareLinkResponse>(`/customers/${customer.id}/share-link`, {
        body: { days, purpose: 'statement', ...(params.from ? { from: params.from } : {}), ...(params.to ? { to: params.to } : {}) },
      });
      const created = { key: linkKey, url: r.url, days: r.valid_days };
      setLink(created);
      return statementMessage(shop.name, q.data, rangeLabel, created);
    } catch (e) {
      if (e instanceof ApiError && e.isNetwork) {
        toast.warning(t('You\'re offline: sharing the statement without the Pay Now link'));
        return statementMessage(shop.name, q.data, rangeLabel, null);
      }
      toast.error((e as Error).message);
      return null;
    }
  };

  const onShare = async () => {
    setBusy('share');
    try {
      const text = await buildMessage();
      if (!text) return;
      const r = await shareText(text, { phone: customer.phone, prefer: customer.phone ? 'whatsapp' : 'native', title: `${customer.name}: statement` });
      if (r === 'copied') toast.success(t('Copied: paste it in WhatsApp'));
    } finally {
      setBusy(null);
    }
  };

  const onCopy = async () => {
    setBusy('copy');
    try {
      const text = await buildMessage();
      if (text && (await copyText(text))) toast.success(t('Statement with link copied'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      title={t('Share statement')}
      footer={
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <Button variant="secondary" icon={<Copy className="size-4" />} disabled={!q.data || !!busy} loading={busy === 'copy'} onClick={() => void onCopy()}>
            {t('Copy')}
          </Button>
          <Button variant="cash" icon={<Share2 className="size-4" />} disabled={!q.data || !!busy} loading={busy === 'share'} onClick={() => void onShare()}>
            {t('Share on WhatsApp')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label={t('Statement period')}>
          <SegmentedControl
            value={range}
            onChange={setRange}
            options={[
              { value: '7d', label: t('7 days') },
              { value: '30d', label: t('30 days') },
              { value: 'all', label: t('All') },
              { value: 'custom', label: t('Custom') },
            ]}
          />
        </Field>
        {range === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('From')} htmlFor="st-from">
              <Input id="st-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label={t('To')} htmlFor="st-to">
              <Input id="st-to" type="date" value={to} min={from} max={isoDay(new Date())} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
        )}

        {!customer.pending && (
          <LinkValidityPicker
            value={days}
            error={daysError}
            onChange={(d) => {
              setDays(d);
              setDaysError(null);
            }}
          />
        )}

        <div className="rounded-md border border-line bg-muted p-3">
          <p className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {t('Preview')}
            {activeLink && (
              <span className="flex items-center gap-1 normal-case tracking-normal text-cash dark:text-cash-accent">
                <Link2 className="size-3.5" />{' '}{t('Link ready')}
              </span>
            )}
          </p>
          {customer.pending ? (
            <p className="text-sm text-ink-muted">{t('Available once this customer has synced.')}</p>
          ) : q.isLoading ? (
            <div className="space-y-2">
              <SkeletonBlock className="h-3 w-3/4" />
              <SkeletonBlock className="h-3 w-1/2" />
              <SkeletonBlock className="h-3 w-2/3" />
            </div>
          ) : q.isError ? (
            <p className="text-sm text-rose">{(q.error as Error).message}</p>
          ) : (
            <pre className="num whitespace-pre-wrap break-words text-xs leading-5">
              {preview}
              {!activeLink && `\n\n${LINK_PLACEHOLDER}`}
            </pre>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
