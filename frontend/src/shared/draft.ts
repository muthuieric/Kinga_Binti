import type { CaptureAnswers } from "./capture";

/** A story that was not saved yet. */
export interface Draft {
  /** Becomes the ID of the narrative, so sending it twice never stores it twice. */
  id: string;
  /** When the narrator said yes. */
  consent_at: string;
  step: "story" | "details";
  text: string;
  answers: CaptureAnswers;
}

/** Each app keeps one encrypted draft per user in its own store. */
export interface DraftStore {
  /** When it was written, or null if there is none. Does not decrypt anything. */
  find(userId: string): Promise<string | null>;
  write(userId: string, draft: Draft): Promise<void>;
  /** Throws OutboxLocked while the key is missing. */
  read(userId: string): Promise<Draft>;
  remove(userId: string): Promise<void>;
}

export type DraftStatus = "none" | "saved" | "failed";

const hasContent = ({ text, answers }: Draft) =>
  [text, answers.age_band, answers.gender, answers.source_org, answers.label].some((x) => x.trim());

/** Decides when drafts are written. One operation at a time, so an old one never returns. */
export function createDrafts(store: DraftStore, delayMs = 800) {
  let status: DraftStatus = "none";
  let last: Promise<unknown> = Promise.resolve();
  let pending: { userId: string; draft: Draft } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  const setStatus = (next: DraftStatus) => {
    if (next === status) return;
    status = next;
    listeners.forEach((listener) => listener());
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const result = last.then(work);
    last = result.catch(() => {});
    return result;
  };
  const drop = () => {
    clearTimeout(timer);
    pending = undefined;
  };

  /** Writes what is waiting now, e.g. because the app is being left. Never throws. */
  const flush = async () => {
    const next = pending;
    drop();
    if (!next) return void (await last);
    const { userId, draft } = next;
    const keep = hasContent(draft);
    try {
      await inTurn(() => (keep ? store.write(userId, draft) : store.remove(userId)));
      setStatus(keep ? "saved" : "none");
    } catch {
      setStatus("failed");
    }
  };

  return {
    getStatus: () => status,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    find: (userId: string) => inTurn(() => store.find(userId)),
    read: (userId: string) => inTurn(() => store.read(userId)),
    /** Writes it shortly after the last change. */
    save: (userId: string, draft: Draft) => {
      pending = { userId, draft };
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delayMs);
    },
    flush,
    clear: async (userId: string) => {
      drop();
      await inTurn(() => store.remove(userId));
      setStatus("none");
    },
  };
}
