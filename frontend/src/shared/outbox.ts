import { HttpError, errorMessage, isUnreachable } from "./http";
import type { NarrativeSubmission, SubmitResponse } from "./types";

/**
 * Narratives that could not be sent yet. Each app keeps them encrypted in its own store; this file
 * decides when they are sent and when the copy on the device is deleted.
 */
export interface OutboxEntry {
  id: string;
  /** Only this user can send it, so that it is never recorded under another name. */
  user_id: string;
  queued_at: string;
  /** Why the server will not accept it. The user has to decide what happens to it. */
  problem?: string;
}

export interface OutboxStore {
  /** Oldest first. Does not decrypt anything. */
  list(userId: string): Promise<OutboxEntry[]>;
  add(entry: OutboxEntry, submission: NarrativeSubmission): Promise<void>;
  /** Throws OutboxLocked while the key is missing. */
  read(id: string): Promise<NarrativeSubmission>;
  setProblem(id: string, problem: string | undefined): Promise<void>;
  remove(id: string): Promise<void>;
}

/** The narratives are safe, but the user has to enter a password before they can be read. */
export class OutboxLocked extends Error {}

export interface OutboxState {
  entries: OutboxEntry[];
  sending: boolean;
  locked: boolean;
  /** What stopped the last attempt, or "". */
  message: string;
}

export type SubmitOutcome =
  { status: "sent"; response: SubmitResponse } | { status: "queued"; id: string };

const EMPTY: OutboxState = { entries: [], sending: false, locked: false, message: "" };

// Nothing is wrong with the narrative itself, so it is kept and sent again later.
const isTemporary = (e: unknown) =>
  !(e instanceof HttpError) || e.status >= 500 || [401, 403, 408, 429].includes(e.status);

export function createOutbox({
  store,
  submit,
  newId,
}: {
  store: OutboxStore;
  submit: (body: NarrativeSubmission) => Promise<SubmitResponse>;
  newId: () => string;
}) {
  let state = EMPTY;
  let userId: string | null = null;
  let locked = false;
  let running: Promise<void> | undefined;
  const listeners = new Set<() => void>();

  const update = (changes: Partial<OutboxState>) => {
    state = { ...state, ...changes };
    listeners.forEach((listener) => listener());
  };

  const reload = async () => {
    const user = userId;
    const entries = user ? await store.list(user) : [];
    if (user === userId) update({ entries, ...(entries.length ? {} : { locked: false }) });
  };

  /** Sends one narrative. Returns false if there is no point in trying the next one now. */
  const send = async (entry: OutboxEntry, user: string): Promise<boolean> => {
    let submission: NarrativeSubmission;
    try {
      submission = await store.read(entry.id);
    } catch (e) {
      if (e instanceof OutboxLocked) {
        locked = true; // the next one may still be readable
        return true;
      }
      await store.setProblem(entry.id, "It can no longer be decrypted on this device.");
      return true;
    }
    // Someone else may have logged in while the text was being decrypted.
    if (user !== userId) return false;
    try {
      await submit({
        ...submission,
        narrative_id: entry.id,
        recorded_at: submission.recorded_at ?? entry.queued_at,
      });
    } catch (e) {
      if (e instanceof HttpError && e.status === 410) {
        // Withdrawn consent also covers the copy on this device.
        await store.remove(entry.id);
        update({ message: errorMessage(e, "Consent for this narrative was withdrawn.") });
        return true;
      }
      if (isTemporary(e)) {
        update({ message: errorMessage(e, "The server cannot be reached.") });
        return false;
      }
      await store.setProblem(entry.id, errorMessage(e, "The server refused it."));
      return true;
    }
    await store.remove(entry.id);
    return true;
  };

  const sendAll = async (retryRefused: boolean) => {
    const user = userId;
    if (!user) return;
    const waiting = (await store.list(user)).filter((e) => retryRefused || !e.problem);
    if (!waiting.length) return reload();
    locked = false;
    update({ sending: true, message: "" });
    try {
      for (const entry of waiting) {
        const goOn = await send(entry, user);
        await reload();
        if (!goOn) break;
      }
    } catch (e) {
      update({ message: errorMessage(e, "The waiting narratives could not be read.") });
    } finally {
      update({ sending: false, locked: locked && user === userId });
    }
  };

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** Call at login and with null at logout. Shows only this user's narratives. */
    setUser: async (id: string | null) => {
      if (id === userId) return;
      userId = id;
      update(EMPTY);
      await reload();
    },

    /** Sends a narrative, or keeps it on this device if the server cannot be reached. */
    submit: async (submission: NarrativeSubmission): Promise<SubmitOutcome> => {
      const user = userId;
      // The same ID is used for every later attempt, because this one may arrive without an answer.
      const id = submission.narrative_id ?? newId();
      try {
        return { status: "sent", response: await submit({ ...submission, narrative_id: id }) };
      } catch (e) {
        if (!isUnreachable(e) || !user) throw e;
        try {
          await store.add({ id, user_id: user, queued_at: new Date().toISOString() }, submission);
        } catch (problem) {
          throw new Error(
            `Not sent, and not saved on this device either: ${errorMessage(problem, "unknown error")} Keep this page open and try again.`,
          );
        }
        await reload();
        return { status: "queued", id };
      }
    },

    /** Sends what is waiting. Calls during a running attempt join it. */
    sync: ({ retryRefused = false } = {}): Promise<void> =>
      (running ??= sendAll(retryRefused).finally(() => {
        running = undefined;
      })),

    /** Deletes the copy on this device. */
    discard: async (id: string) => {
      await store.remove(id);
      await reload();
    },

    reload,
  };
}

export type Outbox = ReturnType<typeof createOutbox>;

/** Whether trying again can help. */
export const canSend = ({ entries }: OutboxState) => entries.some((e) => !e.problem);
