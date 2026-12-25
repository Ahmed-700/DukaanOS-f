import { useSyncExternalStore } from 'react';
import { syncStore } from '../db/syncEngine';

export const useSyncStatus = () => useSyncExternalStore(syncStore.subscribe, syncStore.get, syncStore.get);
