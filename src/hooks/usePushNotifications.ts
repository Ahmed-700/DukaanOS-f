import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/apiClient';

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export type PushState = 'unsupported' | 'needs-install' | 'default' | 'granted' | 'denied' | 'server-disabled';

/**
 * Opt-in Web Push (VAPID). iOS only exposes PushManager to Home Screen web apps (16.4+), so
 * on iOS Safari tabs we report 'needs-install' rather than 'unsupported'.
 */
export function usePushNotifications() {
  const [state, setState] = useState<PushState>('default');
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = matchMedia('(display-mode: standalone)').matches;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setState(isIos && !standalone ? 'needs-install' : 'unsupported');
      return;
    }
    setState(Notification.permission as PushState);
    const reg = await navigator.serviceWorker.getRegistration();
    setSubscribed(!!(await reg?.pushManager.getSubscription()));
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const enable = useCallback(async () => {
    setBusy(true);
    try {
      const { enabled, key } = await api<{ enabled: boolean; key: string | null }>('/push/public-key');
      if (!enabled || !key) {
        setState('server-disabled');
        return false;
      }
      const perm = await Notification.requestPermission();
      setState(perm as PushState);
      if (perm !== 'granted') return false;
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }));
      await api('/push/subscribe', { body: sub.toJSON() });
      setSubscribed(true);
      return true;
    } finally {
      setBusy(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await api('/push/unsubscribe', { body: { endpoint: sub.endpoint } }).catch(() => undefined);
        await sub.unsubscribe();
      }
      setSubscribed(false);
    } finally {
      setBusy(false);
    }
  }, []);

  return { state, subscribed, busy, enable, disable };
}
