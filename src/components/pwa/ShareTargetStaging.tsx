import { ImageOff, Inbox, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { clearSharedFile, takeSharedFiles, type SharedFile } from '../../db/indexedDb';
import { compressImage, formatBytes, type CompressedImage } from '../../lib/imageCompressor';
import { StaffProofSheet } from '../khata/StaffProofSheet';
import type { Customer } from '../../types/database';
import { CustomerPicker } from '../khata/CustomerPicker';
import { Button, Card, EmptyState, PageHeader } from '../ui/primitives';
import { SkeletonBlock } from '../ui/SkeletonList';
import { t } from '../../i18n';

/**
 * Inbound Web Share Target. The service worker stores the shared screenshot in IndexedDB
 * and redirects here; nothing is uploaded until the user picks a customer, the image is
 * compressed to <= 300 KB and previewed, and they confirm the amount.
 */
export function ShareTargetStaging() {
  const navigate = useNavigate();
  const [files, setFiles] = useState<SharedFile[] | null>(null);
  const [img, setImg] = useState<CompressedImage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    void takeSharedFiles().then(setFiles);
  }, []);

  const current = files?.[0];
  useEffect(() => {
    if (!current) return;
    let alive = true;
    setError(null);
    compressImage(current.blob)
      .then((c) => (alive ? setImg(c) : c.revoke()))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [current]);

  const discard = async () => {
    if (!current) return;
    img?.revoke();
    setImg(null);
    await clearSharedFile(current.id);
    setFiles((f) => f?.slice(1) ?? []);
  };

  if (files === null) return <SkeletonBlock className="h-80 rounded-md" />;
  if (!current) {
    return (
      <Card>
        <EmptyState
          icon={<Inbox className="size-6" />}
          title={t('Nothing shared')}
          body={t('Share a banking screenshot to DukaanOS from your gallery or banking app and it will appear here.')}
          action={<Button onClick={() => navigate('/')}>{t('Go to dashboard')}</Button>}
        />
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-md">
      <PageHeader title={t('Shared screenshot')} subtitle={files.length > 1 ? t('{a} files waiting', { a: files.length }) : t('Attach it to a customer')} />
      <Card className="space-y-4">
        <div className="grid min-h-48 place-items-center overflow-hidden rounded-md border border-line bg-muted">
          {img ? (
            <img src={img.url} alt={t('Shared screenshot preview')} className="max-h-[45dvh] w-auto object-contain" />
          ) : error ? (
            <span className="flex items-center gap-2 p-6 text-sm text-rose">
              <ImageOff className="size-5" /> {error}
            </span>
          ) : (
            <div className="skeleton h-48 w-full" />
          )}
        </div>
        {img && (
          <p className="num text-center text-xs text-ink-muted">
            {formatBytes(current.blob.size)} → {formatBytes(img.size)} ({img.type === 'image/webp' ? t('WEBP') : t('JPEG')})
          </p>
        )}
        {current.text && <p className="rounded bg-muted p-3 text-sm">{current.text}</p>}
        <Button
          block
          variant={customer ? 'tint' : 'secondary'}
          icon={<User className="size-4" />}
          onClick={() => setPickerOpen(true)}
        >
          {customer ? customer.name : t('Choose customer')}
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="danger-soft" onClick={() => void discard()}>
            {t('Discard')}
          </Button>
          <Button variant="cash" disabled={!img || !customer} onClick={() => setSheetOpen(true)}>
            {t('Continue')}
          </Button>
        </div>
      </Card>
      <CustomerPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(c) => {
          setCustomer(c);
          setPickerOpen(false);
        }}
      />
      <StaffProofSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        customer={customer}
        initialImage={img}
        onDone={() => {
          void clearSharedFile(current.id);
          setImg(null);
          setFiles((f) => f?.slice(1) ?? []);
          setTimeout(() => navigate('/?review=proofs'), 300);
        }}
      />
    </div>
  );
}
