import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { BottomSheet } from './BottomSheet';
import { Button } from './primitives';
import { t } from '../../i18n';

interface ConfirmOpts {
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'rose' | 'amber';
}

const Ctx = createContext<((o: ConfirmOpts) => Promise<boolean>) | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  return (
    <Ctx.Provider value={confirm}>
      {children}
      <BottomSheet
        open={!!state}
        onClose={() => close(false)}
        size="sm"
        title={state?.title}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => close(false)}>
              {state?.cancelLabel ?? t('Cancel')}
            </Button>
            <Button variant={state?.tone ?? 'primary'} data-autofocus onClick={() => close(true)}>
              {state?.confirmLabel ?? t('Confirm')}
            </Button>
          </div>
        }
      >
        <div className="text-sm text-ink-muted">{state?.body}</div>
      </BottomSheet>
    </Ctx.Provider>
  );
}

export function useConfirm() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useConfirm outside ConfirmProvider');
  return c;
}
