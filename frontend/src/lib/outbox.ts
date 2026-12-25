"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { draftStore, outboxStore } from "@/lib/outbox-store";
import { createDrafts } from "@/shared/draft";
import { canSend, createOutbox } from "@/shared/outbox";

// The network can be fine while the server is not, and then nothing tells the page when it is back.
const RETRY_MS = 60_000;

/** crypto.randomUUID() exists only on https:// and localhost. */
export function newId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

export const outbox = createOutbox({
  store: outboxStore,
  submit: (body) => api.submit(body),
  newId,
});

export const drafts = createDrafts(draftStore);
export const useDraftStatus = () =>
  useSyncExternalStore(drafts.subscribe, drafts.getStatus, () => "none" as const);

const serverState = outbox.getState();
export const useOutbox = () =>
  useSyncExternalStore(outbox.subscribe, outbox.getState, () => serverState);

/** Sends waiting narratives after a login, on reconnect, when the tab is opened, and every minute. */
export function OutboxSync() {
  const { user, offline, retry } = useAuth();
  const userId = user && !user.must_change_password ? user.id : null;

  useEffect(() => {
    const attempt = () => {
      if (document.visibilityState === "hidden") return;
      // Without a checked login, renew that first; this effect runs again when it has worked.
      if (offline) retry();
      else if (canSend(outbox.getState())) void outbox.sync();
    };
    // Fails where the browser has no encrypted storage; then nothing can be waiting either.
    void outbox.setUser(userId).then(attempt, () => {});
    if (!userId) return;
    window.addEventListener("online", attempt);
    document.addEventListener("visibilitychange", attempt);
    const timer = setInterval(attempt, RETRY_MS);
    return () => {
      window.removeEventListener("online", attempt);
      document.removeEventListener("visibilitychange", attempt);
      clearInterval(timer);
    };
  }, [userId, offline, retry]);
  return null;
}
