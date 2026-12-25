import type { Draft, DraftStore } from "@/shared/draft";
import { OutboxLocked, type OutboxEntry, type OutboxStore } from "@/shared/outbox";
import type { NarrativeSubmission, UserProfile } from "@/shared/types";

/**
 * Waiting narratives and unfinished drafts in IndexedDB, encrypted with WebCrypto.
 *
 * Every user has an RSA key pair in this browser. The public key encrypts new narratives at any
 * time. The private key, needed to read them again, is itself encrypted with a key made from the
 * login password, and is only ever decrypted in memory. So after a page reload the narratives stay
 * unreadable until the user enters the password. Those saved since the page was opened can be sent
 * without it, because the page still knows them.
 */
const DB_NAME = "kinga-binti-outbox";
const PASSWORD_ROUNDS = 600_000;
const RSA = { name: "RSA-OAEP", hash: "SHA-256" } as const;

interface KeyRecord {
  user_id: string;
  publicKey: ArrayBuffer;
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  privateKey: ArrayBuffer;
}
interface Sealed {
  itemKey: ArrayBuffer;
  iv: Uint8Array<ArrayBuffer>;
  sealed: ArrayBuffer;
}
interface ItemRecord extends OutboxEntry, Sealed {}
interface DraftRecord extends Sealed {
  user_id: string;
  saved_at: string;
}

let privateKey: CryptoKey | undefined;
const sinceOpened = new Map<string, NarrativeSubmission>();
const openDrafts = new Map<string, Draft>();

// --- IndexedDB -----------------------------------------------------------------------------------

type StoreName = "keys" | "items" | "session" | "drafts";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined" || !globalThis.crypto?.subtle) {
      reject(new Error("This browser cannot keep encrypted narratives (it needs https://)."));
      return;
    }
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) {
        request.result.createObjectStore("keys", { keyPath: "user_id" });
        request.result.createObjectStore("items", { keyPath: "id" });
        request.result.createObjectStore("session");
      }
      request.result.createObjectStore("drafts", { keyPath: "user_id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Runs one request and waits until its transaction is really on disk. */
async function run<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const request = action(tx.objectStore(store));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error ?? request.error);
    });
  } finally {
    db.close();
  }
}

const getKeys = (userId: string) =>
  run<KeyRecord | undefined>("keys", "readonly", (s) => s.get(userId));
const getDraft = (userId: string) =>
  run<DraftRecord | undefined>("drafts", "readonly", (s) => s.get(userId));
const allItems = () => run<ItemRecord[]>("items", "readonly", (s) => s.getAll());

async function getItem(id: string): Promise<ItemRecord> {
  const item = await run<ItemRecord | undefined>("items", "readonly", (s) => s.get(id));
  if (!item) throw new Error("This narrative is no longer in this browser.");
  return item;
}

// --- Keys ----------------------------------------------------------------------------------------

const random = (bytes: number) => crypto.getRandomValues(new Uint8Array(bytes));
const utf8 = (text: string) => new TextEncoder().encode(text);

async function passwordKey(password: string, salt: BufferSource): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", utf8(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PASSWORD_ROUNDS },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function saveKeys(
  userId: string,
  publicKey: ArrayBuffer,
  privateBytes: ArrayBuffer,
  password: string,
) {
  const salt = random(16);
  const iv = random(12);
  const key = await passwordKey(password, salt);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, privateBytes);
  const record: KeyRecord = { user_id: userId, publicKey, salt, iv, privateKey: sealed };
  await run("keys", "readwrite", (s) => s.put(record));
}

/** Throws if the password is wrong. */
async function openPrivateKey(record: KeyRecord, password: string): Promise<ArrayBuffer> {
  const key = await passwordKey(password, record.salt);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: record.iv }, key, record.privateKey);
}

const importPrivateKey = (bytes: ArrayBuffer) =>
  crypto.subtle.importKey("pkcs8", bytes, RSA, false, ["decrypt"]);

/** Call after a login: makes the user's keys, or opens the ones from an earlier login. */
export async function prepareKeys(userId: string, password: string): Promise<void> {
  const record = await getKeys(userId);
  if (record) {
    try {
      privateKey = await importPrivateKey(await openPrivateKey(record, password));
      return;
    } catch {
      // An admin has set a new password. What is stored here still needs the old one: keep its key.
      const waiting = (await allItems()).some((i) => i.user_id === userId);
      if (waiting || (await getDraft(userId))) return;
    }
  }
  const pair = await crypto.subtle.generateKey(
    { ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ["encrypt", "decrypt"],
  );
  const privateBytes = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  const publicKey = await crypto.subtle.exportKey("spki", pair.publicKey);
  await saveKeys(userId, publicKey, privateBytes, password);
  privateKey = await importPrivateKey(privateBytes);
}

/** Opens the keys after a page reload. */
export async function unlock(userId: string, password: string): Promise<void> {
  const record = await getKeys(userId);
  if (!record) throw new Error("The key is no longer in this browser.");
  let bytes: ArrayBuffer;
  try {
    bytes = await openPrivateKey(record, password);
  } catch {
    throw new Error(
      "Wrong password. If it was changed since, enter the one you had when you saved them.",
    );
  }
  privateKey = await importPrivateKey(bytes);
}

/** Protects the same keys with the user's new password. */
export async function changeKeyPassword(userId: string, current: string, next: string) {
  const record = await getKeys(userId);
  if (record) {
    await saveKeys(userId, record.publicKey, await openPrivateKey(record, current), next);
  } else await prepareKeys(userId, next);
}

/** Forgets everything that is readable. The encrypted narratives stay. */
export function lock() {
  privateKey = undefined;
  sinceOpened.clear();
  openDrafts.clear();
}

// --- Who is logged in ----------------------------------------------------------------------------
// Lets the app open without a connection. The API still checks every request.

export const rememberUser = (user: UserProfile) =>
  run("session", "readwrite", (s) => s.put(user, "user"));
export const rememberedUser = () =>
  run<UserProfile | undefined>("session", "readonly", (s) => s.get("user"));
export const forgetUser = () => run("session", "readwrite", (s) => s.delete("user"));

// --- Encryption ----------------------------------------------------------------------------------

/** Works at any time after the first login. `boundTo` has to be the same when it is opened. */
async function seal(userId: string, content: unknown, boundTo: string): Promise<Sealed> {
  const keys = await getKeys(userId);
  if (!keys) throw new Error("Log in once while you are online to make this possible.");
  const publicKey = await crypto.subtle.importKey("spki", keys.publicKey, RSA, false, ["encrypt"]);
  const rawKey = random(32);
  const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
  const iv = random(12);
  return {
    iv,
    itemKey: await crypto.subtle.encrypt(RSA, publicKey, rawKey),
    sealed: await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: utf8(boundTo) },
      key,
      utf8(JSON.stringify(content)),
    ),
  };
}

async function unseal<T>({ itemKey, iv, sealed }: Sealed, boundTo: string): Promise<T> {
  if (!privateKey) throw new OutboxLocked();
  const rawKey = await crypto.subtle.decrypt(RSA, privateKey, itemKey);
  const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["decrypt"]);
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: utf8(boundTo) },
    key,
    sealed,
  );
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

// --- Narratives ----------------------------------------------------------------------------------

/** Ties the text to its entry: it cannot be decrypted as another user's or with another time. */
const boundTo = (e: OutboxEntry) => `${e.id}|${e.user_id}|${e.queued_at}`;

const toEntry = ({ id, user_id, queued_at, problem }: ItemRecord): OutboxEntry => ({
  id,
  user_id,
  queued_at,
  ...(problem ? { problem } : {}),
});

export const outboxStore: OutboxStore = {
  async list(userId) {
    return (await allItems())
      .filter((i) => i.user_id === userId)
      .map(toEntry)
      .sort((a, b) => a.queued_at.localeCompare(b.queued_at));
  },

  async add(entry, submission) {
    const sealed = await seal(entry.user_id, submission, boundTo(entry));
    const record: ItemRecord = { ...entry, ...sealed };
    await run("items", "readwrite", (s) => s.add(record));
    sinceOpened.set(entry.id, submission);
  },

  async read(id) {
    const known = sinceOpened.get(id);
    if (known) return known;
    const item = await getItem(id);
    return unseal<NarrativeSubmission>(item, boundTo(item));
  },

  async setProblem(id, problem) {
    const { problem: _, ...item } = await getItem(id);
    await run("items", "readwrite", (s) => s.put(problem ? { ...item, problem } : item));
  },

  async remove(id) {
    await run("items", "readwrite", (s) => s.delete(id));
    sinceOpened.delete(id);
  },
};

// --- Drafts --------------------------------------------------------------------------------------

const draftBoundTo = (userId: string, savedAt: string) => `draft|${userId}|${savedAt}`;

export const draftStore: DraftStore = {
  async find(userId) {
    return (await getDraft(userId))?.saved_at ?? null;
  },

  async write(userId, draft) {
    const saved_at = new Date().toISOString();
    const sealed = await seal(userId, draft, draftBoundTo(userId, saved_at));
    const record: DraftRecord = { user_id: userId, saved_at, ...sealed };
    await run("drafts", "readwrite", (s) => s.put(record));
    openDrafts.set(userId, draft);
  },

  async read(userId) {
    const known = openDrafts.get(userId);
    if (known) return known;
    const record = await getDraft(userId);
    if (!record) throw new Error("There is no draft in this browser.");
    return unseal<Draft>(record, draftBoundTo(userId, record.saved_at));
  },

  async remove(userId) {
    openDrafts.delete(userId);
    await run("drafts", "readwrite", (s) => s.delete(userId));
  },
};
