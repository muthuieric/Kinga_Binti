import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as Network from 'expo-network';
import { createDrafts } from '@shared/draft';
import { canSend, createOutbox } from '@shared/outbox';
import { api } from './api/client';
import { useAuth } from './auth';
import { draftStore } from './draftStore';
import { outboxStore } from './outboxStore';

// The network can be fine while the server is not, and then nothing tells the app when it is back.
const RETRY_MS = 60_000;

export const outbox = createOutbox({ store: outboxStore, submit: api.submit, newId: randomUUID });

export const drafts = createDrafts(draftStore);
export const useDraftStatus = () => useSyncExternalStore(drafts.subscribe, drafts.getStatus);

export const useOutbox = () => useSyncExternalStore(outbox.subscribe, outbox.getState);

/** Sends waiting narratives after a login, on reconnect, when the app is opened, and every minute. */
export function useOutboxSync() {
  const { user, offline, retry } = useAuth();
  const userId = user && !user.must_change_password ? user.id : null;

  useEffect(() => {
    const attempt = () => {
      if (AppState.currentState !== 'active') return;
      // Without a checked login, renew that first; this effect runs again when it has worked.
      if (offline) retry();
      else if (canSend(outbox.getState())) void outbox.sync();
    };
    void outbox.setUser(userId).then(attempt, () => {});
    if (!userId) return;
    const foreground = AppState.addEventListener('change', attempt);
    const network = Network.addNetworkStateListener(({ isConnected }) => { if (isConnected) attempt(); });
    const timer = setInterval(attempt, RETRY_MS);
    return () => {
      foreground.remove();
      network.remove();
      clearInterval(timer);
    };
  }, [userId, offline, retry]);
}
