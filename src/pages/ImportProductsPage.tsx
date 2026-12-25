import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet, ListChecks, TriangleAlert, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useElevation } from '../components/auth/PinLockModal';
import { sanitizeAmount } from '../components/ui/NumericKeypadInput';
import { Button, Card, Field, Input, PageHeader, SegmentedControl } from '../components/ui/primitives';
import { useToast } from '../components/ui/Toast';
import { STARTER_LISTS } from '../data/starterProducts';
import { useProducts, useShop } from '../hooks/useShopData';
import { api, ApiError } from '../lib/apiClient';
import { FIELD_LABELS, FIELDS, guessMapping, readSpreadsheet, templateCsv, toImportRows, type ImportField, type ImportRowOut } from '../lib/productImport';
import { t } from '../i18n';

interface Preview {
  summary: { create: number; update: number; skip: number };
  errors: Array<{ row: number; message: string }>;
  applied: boolean;
}

type Step = 'source' | 'map' | 'starter' | 'review' | 'done';

/**
 * Add many items at once: from a CSV/Excel file or from a starter list.
 * Always previews first (what will be added / updated / what's wrong) before writing.
 */
export default function ImportProductsPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('source');
  const [grid, setGrid] = useState<string[][]>([]);
  const [firstRow, setFirstRow] = useState(1);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ImportRowOut[]>([]);

  const goReview = (r: ImportRowOut[]) => {
    setRows(r);
    setStep('review');
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t('Import items')}
        subtitle={t('Add your whole list at once')}
        action={
          <Button variant="secondary" icon={<ArrowLeft className="size-4" />} onClick={() => (step === 'source' || step === 'done' ? navigate('/stock') : setStep('source'))}>
            {t('Back')}
          </Button>
        }
      />
      {step === 'source' && (
        <SourceStep
          onFile={(g, name, first) => {
            setGrid(g);
            setFirstRow(first);
            setFileName(name);
            setStep('map');
          }}
          onStarter={() => setStep('starter')}
        />
      )}
      {step === 'map' && <MapStep grid={grid} firstRow={firstRow} fileName={fileName} onNext={goReview} />}
      {step === 'starter' && <StarterStep onNext={goReview} />}
      {step === 'review' && <ReviewStep rows={rows} onDone={() => setStep('done')} onBack={() => setStep('source')} />}
      {step === 'done' && (
        <Card className="text-center">
          <CheckCircle2 className="mx-auto mb-2 size-10 text-cash-accent" />
          <p className="text-lg font-semibold">{t('Items imported')}</p>
          <p className="mt-1 text-sm text-ink-muted">{t('They’re ready on the counter.')}</p>
          <div className="mt-4 flex justify-center gap-2">
            <Link to="/stock">
              <Button>{t('Go to Stock')}</Button>
            </Link>
            <Link to="/sale">
              <Button variant="secondary">{t('Open counter')}</Button>
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}

function SourceStep({ onFile, onStarter }: { onFile: (grid: string[][], name: string, firstRow: number) => void; onStarter: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setReading(true);
    try {
      const sheet = await readSpreadsheet(f);
      if (sheet.rows.length < 1) throw new Error('This file is empty.');
      if (sheet.rows.length > 2001) throw new Error('Import up to 2,000 items at a time. Split the file into parts.');
      onFile(sheet.rows, f.name, sheet.firstRow);
    } catch (e) {
      setError((e as Error).message || 'Could not read this file');
    } finally {
      setReading(false);
      if (input.current) input.current.value = '';
    }
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob(['\uFEFF' + templateCsv()], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'dukaanos-items-template.csv' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex items-start gap-3">
          <FileSpreadsheet className="mt-0.5 size-6 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{t('From a file')}</p>
            <p className="mt-0.5 text-sm text-ink-muted">{t('Excel (.xlsx) or CSV, one item per row. Columns like name, price, cost, stock and barcode are matched for you.')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button icon={<Upload className="size-4" />} loading={reading} onClick={() => input.current?.click()}>
                {t('Choose file')}
              </Button>
              <Button variant="ghost" icon={<Download className="size-4" />} onClick={downloadTemplate}>
                {t('Download template')}
              </Button>
            </div>
            <input
              ref={input}
              type="file"
              accept=".csv,.xlsx,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => void pick(e.target.files?.[0])}
            />
            {error && <p className="mt-2 text-sm font-semibold text-rose">{error}</p>}
          </div>
        </div>
      </Card>
      <Card>
        <button type="button" className="pressable flex w-full items-start gap-3 text-start" onClick={onStarter}>
          <ListChecks className="mt-0.5 size-6 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{t('From a starter list')}</p>
            <p className="mt-0.5 text-sm text-ink-muted">{t('Tick the common items you sell and type your prices. Good for a new shop.')}</p>
          </div>
        </button>
      </Card>
    </div>
  );
}

function MapStep({ grid, firstRow, fileName, onNext }: { grid: string[][]; firstRow: number; fileName: string; onNext: (rows: ImportRowOut[]) => void }) {
  const first = grid[0] ?? [];
  const guessed = useMemo(() => guessMapping(first), [first]);
  // A first row with no numbers in the price-ish columns is almost certainly headings.
  const [hasHeader, setHasHeader] = useState(Object.keys(guessed).length > 0);
  const [mapping, setMapping] = useState<Partial<Record<ImportField, number>>>(guessed);
  const cols = Math.max(...grid.slice(0, 20).map((r) => r.length));
  const colName = (i: number) => (hasHeader && first[i] ? first[i]! : `Column ${String.fromCharCode(65 + (i % 26))}`);
  const ready = mapping.name !== undefined && mapping.sale_price !== undefined;
  const sample = grid.slice(hasHeader ? 1 : 0, (hasHeader ? 1 : 0) + 3);

  return (
    <div className="space-y-3">
      <Card>
        <p className="font-semibold">{fileName}</p>
        <p className="text-sm text-ink-muted">
          {grid.slice(hasHeader ? 1 : 0).filter((r) => r.some((c) => c)).length}{' '}{t('rows found. Check which column is which.')}
        </p>
        <label className="mt-3 flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="size-5 accent-primary" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} />
          {t('First row has the column names')}
        </label>
      </Card>
      <Card>
        <div className="space-y-3">
          {FIELDS.map((f) => (
            <div key={f} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-3">
              <label htmlFor={`map-${f}`} className="text-sm font-semibold">
                {FIELD_LABELS[f]}
                {(f === 'name' || f === 'sale_price') && <span className="text-rose"> *</span>}
              </label>
              <select
                id={`map-${f}`}
                className="h-11 w-full rounded border border-line bg-card px-2 text-sm"
                value={mapping[f] ?? ''}
                onChange={(e) => setMapping((m) => ({ ...m, [f]: e.target.value === '' ? undefined : Number(e.target.value) }))}
              >
                <option value="">{t('— Not in file —')}</option>
                {Array.from({ length: cols }, (_, i) => (
                  <option key={i} value={i}>
                    {colName(i)}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </Card>
      {sample.length > 0 && ready && (
        <Card>
          <p className="mb-2 text-sm font-semibold">{t('First rows')}</p>
          <ul className="space-y-1 text-sm">
            {sample.map((r, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="truncate">{r[mapping.name!] || '—'}</span>
                <span className="num shrink-0">{r[mapping.sale_price!] || '—'}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {mapping.stock_qty !== undefined && (
        <p className="rounded bg-muted p-3 text-xs text-ink-muted">{t('Stock from the file is used for new items only. Items you already have keep their current stock.')}</p>
      )}
      <Button block size="lg" disabled={!ready} onClick={() => onNext(toImportRows(grid, mapping, hasHeader, firstRow))}>
        {ready ? t('Check rows') : t('Pick the name and sale price columns')}
      </Button>
    </div>
  );
}

function StarterStep({ onNext }: { onNext: (rows: ImportRowOut[]) => void }) {
  const { shop } = useShop();
  const existing = useProducts(false).data ?? [];
  const have = useMemo(() => new Set(existing.map((p) => p.name.toLowerCase())), [existing]);
  const initialType = shop?.shop_type === 'medical' ? 'medical' : shop?.shop_type === 'general' ? 'general' : 'kirana';
  const [type, setType] = useState<keyof typeof STARTER_LISTS>(initialType);
  const [picked, setPicked] = useState<Record<string, { price: string; stock: string }>>({});
  const items = STARTER_LISTS[type].items;
  const chosen = Object.entries(picked);
  const missingPrice = chosen.filter(([, v]) => !(Number(v.price) > 0)).length;

  const toggle = (name: string) =>
    setPicked((p) => {
      const n = { ...p };
      if (n[name]) delete n[name];
      else n[name] = { price: '', stock: '' };
      return n;
    });

  const next = () => {
    const byName = new Map(Object.values(STARTER_LISTS).flatMap((l) => l.items).map((i) => [i.name, i]));
    onNext(
      chosen.map(([name, v], idx) => ({
        row: idx + 1,
        name,
        sale_price: v.price || null,
        stock_qty: v.stock || null,
        unit: byName.get(name)?.unit ?? 'pc',
        category: byName.get(name)?.category ?? null,
      })),
    );
  };

  return (
    <div className="space-y-3 pb-24">
      <SegmentedControl
        value={type}
        onChange={setType}
        options={(Object.keys(STARTER_LISTS) as Array<keyof typeof STARTER_LISTS>).map((k) => ({ value: k, label: STARTER_LISTS[k].label.split(' ')[0]! }))}
      />
      <p className="text-sm text-ink-muted">{t('Tick what you sell, then type your sale price. Stock is optional.')}</p>
      <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
        {items.map((it) => {
          const on = picked[it.name];
          const already = have.has(it.name.toLowerCase());
          return (
            <li key={it.name} className="px-4 py-3">
              <label className="flex items-center gap-3">
                <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={!!on} disabled={already} onChange={() => toggle(it.name)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{it.name}</span>
                  <span className="text-xs text-ink-muted">
                    {it.category}
                    {already && t(' · already in your stock')}
                  </span>
                </span>
              </label>
              {on && (
                <div className="mt-2 grid grid-cols-2 gap-2 ps-8">
                  <Field label={t('Sale price')} htmlFor={`sp-${it.name}`}>
                    <Input
                      id={`sp-${it.name}`}
                      mono
                      inputMode="decimal"
                      autoFocus
                      value={on.price}
                      invalid={!(Number(on.price) > 0)}
                      onChange={(e) => setPicked((p) => ({ ...p, [it.name]: { ...p[it.name]!, price: sanitizeAmount(e.target.value) } }))}
                    />
                  </Field>
                  <Field label={`Stock (${it.unit})`} htmlFor={`st-${it.name}`}>
                    <Input
                      id={`st-${it.name}`}
                      mono
                      inputMode="decimal"
                      placeholder="0"
                      value={on.stock}
                      onChange={(e) => setPicked((p) => ({ ...p, [it.name]: { ...p[it.name]!, stock: sanitizeAmount(e.target.value) } }))}
                    />
                  </Field>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-card p-3 pb-8 md:static md:border-0 md:bg-transparent md:p-0">
        <div className="mx-auto max-w-2xl">
          <Button block size="lg" disabled={!chosen.length || missingPrice > 0} onClick={next}>
            {!chosen.length ? t('Tick some items') : missingPrice ? t('Add prices for {a} item(s)', { a: missingPrice }) : `Check ${chosen.length} item(s)`}
          </Button>
        </div>
      </div>
    </div>
  );
}

function ReviewStep({ rows, onDone, onBack }: { rows: ImportRowOut[]; onDone: () => void; onBack: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { withElevation } = useElevation();
  const [onExisting, setOnExisting] = useState<'update' | 'skip'>('update');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [current, setCurrent] = useState(rows);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasCost = current.some((r) => r.cost_price);

  const check = async (list: ImportRowOut[], mode = onExisting) => {
    setBusy(true);
    setError(null);
    try {
      setPreview(await api<Preview>('/products/import', { body: { rows: list, on_existing: mode, dry_run: true } }));
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  // First look as soon as the step opens.
  useEffect(() => {
    void check(current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const dropBadRows = () => {
    const bad = new Set(preview?.errors.map((e) => e.row));
    const next = current.filter((r) => !bad.has(r.row));
    setCurrent(next);
    void check(next);
  };

  const apply = async () => {
    setBusy(true);
    try {
      const send = () => api<Preview>('/products/import', { body: { rows: current, on_existing: onExisting, dry_run: false } });
      const r = hasCost ? await withElevation('Import cost prices', send) : await send();
      if (!r) return;
      await qc.invalidateQueries({ queryKey: ['products'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`${r.summary.create} added${r.summary.update ? `, ${r.summary.update} updated` : ''}`);
      onDone();
    } catch (e) {
      const ae = e as ApiError;
      if (ae.code === 'IMPORT_ERRORS' && ae.details) setPreview(ae.details as Preview);
      else toast.error(ae.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <Card>
        <p className="text-sm font-semibold text-rose">{error}</p>
        <Button className="mt-3" variant="secondary" onClick={onBack}>
          {t('Start again')}
        </Button>
      </Card>
    );
  }
  if (!preview) return <Card className="text-sm text-ink-muted">{t('Checking')}{' '}{current.length}{' '}{t('rows…')}</Card>;

  const s = preview.summary;
  const writes = s.create + (onExisting === 'update' ? s.update : 0);
  return (
    <div className="space-y-3">
      <Card>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label={t('New')} value={s.create} tone="text-cash dark:text-cash-accent" />
          <Stat label={onExisting === 'update' ? t('Update') : t('Skip')} value={s.update + s.skip} tone="text-primary" />
          <Stat label={t('Need fixing')} value={preview.errors.length} tone={preview.errors.length ? 'text-rose' : 'text-ink-muted'} />
        </div>
      </Card>
      {s.update + s.skip > 0 && (
        <Card>
          <p className="mb-2 text-sm font-semibold">{t('Items you already have (')}{s.update + s.skip})</p>
          <SegmentedControl
            value={onExisting}
            onChange={(v) => {
              setOnExisting(v);
              void check(current, v);
            }}
            options={[
              { value: 'update', label: t('Update prices') },
              { value: 'skip', label: t('Leave as is') },
            ]}
          />
          <p className="mt-2 text-xs text-ink-muted">{t('Their stock is never changed by an import.')}</p>
        </Card>
      )}
      {preview.errors.length > 0 && (
        <Card>
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-rose">
            <TriangleAlert className="size-4" />{' '}{t('These rows need fixing')}
          </p>
          <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
            {preview.errors.slice(0, 100).map((e, i) => (
              <li key={i} className="flex gap-2">
                <span className="num shrink-0 text-ink-muted">{t('Row')}{' '}{e.row}</span>
                <span>{e.message}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink-muted">{t('Fix them in your file and choose it again, or import the rest without them.')}</p>
          <Button className="mt-3" variant="secondary" block disabled={busy || preview.errors.length >= current.length} onClick={dropBadRows}>
            {t('Skip these rows')}
          </Button>
        </Card>
      )}
      {hasCost && <p className="rounded bg-muted p-3 text-xs text-ink-muted">{t('This file has cost prices. You may be asked for your PIN.')}</p>}
      <Button block size="lg" variant="cash" loading={busy} disabled={preview.errors.length > 0 || writes === 0} onClick={() => void apply()}>
        {preview.errors.length ? t('Fix or skip the rows above') : writes === 0 ? t('Nothing to import') : `Import ${writes} item(s)`}
      </Button>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div>
      <p className={`num text-2xl font-bold ${tone}`}>{value}</p>
      <p className="text-xs font-semibold text-ink-muted">{label}</p>
    </div>
  );
}
