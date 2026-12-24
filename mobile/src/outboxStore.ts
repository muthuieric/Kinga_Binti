import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import type { OutboxEntry, OutboxStore } from '@shared/outbox';

/**
 * One file per waiting narrative in the app's private folder, encrypted with AES-256-GCM. The key is
 * in the phone's Keychain / Keystore, so the files are useless in a backup or on another phone.
 */
const KEY_NAME = 'kinga-binti-outbox-key';
type StoredFile = OutboxEntry & { sealed: string };

async function loadKey(): Promise<AESEncryptionKey> {
  const saved = await SecureStore.getItemAsync(KEY_NAME);
  if (saved) return AESEncryptionKey.import(saved, 'base64');
  const key = await AESEncryptionKey.generate();
  await SecureStore.setItemAsync(KEY_NAME, await key.encoded('base64'), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return key;
}

let loading: Promise<AESEncryptionKey> | undefined;
/** Loaded once, so that two narratives never create two keys. A failure can be repeated. */
const getKey = () =>
  (loading ??= loadKey().catch((e) => {
    loading = undefined;
    throw e;
  }));

function folder(): Directory {
  const dir = new Directory(Paths.document, 'outbox');
  if (!dir.exists) dir.create();
  return dir;
}
const fileOf = (id: string) => new File(folder(), `${id}.json`);

/** Ties the text to its entry: a file with another user or time cannot be decrypted. */
const boundTo = (e: OutboxEntry) => new TextEncoder().encode(`${e.id}|${e.user_id}|${e.queued_at}`);

async function writeFile(content: StoredFile) {
  // Renamed at the end, so that a crash never leaves half a file under the real name.
  const draft = new File(folder(), `${content.id}.tmp`);
  if (draft.exists) draft.delete();
  draft.create();
  await draft.write(JSON.stringify(content));
  await draft.move(fileOf(content.id), { overwrite: true });
}

const readFile = async (id: string): Promise<StoredFile> => JSON.parse(await fileOf(id).text());

export const outboxStore: OutboxStore = {
  async list(userId) {
    const entries: OutboxEntry[] = [];
    for (const file of folder().list()) {
      if (!(file instanceof File) || !file.name.endsWith('.json')) continue;
      const id = file.name.slice(0, -'.json'.length);
      try {
        const { sealed: _, ...entry } = await readFile(id);
        if (entry.user_id === userId) entries.push(entry);
      } catch {
        // Must not hide the others. Whoever sees it can delete it.
        const queued_at = new Date(0).toISOString();
        entries.push({ id, user_id: userId, queued_at, problem: 'The file is damaged.' });
      }
    }
    return entries.sort((a, b) => a.queued_at.localeCompare(b.queued_at));
  },

  async add(entry, submission) {
    const text = new TextEncoder().encode(JSON.stringify(submission));
    const sealed = await aesEncryptAsync(text, await getKey(), { additionalData: boundTo(entry) });
    await writeFile({ ...entry, sealed: await sealed.combined('base64') });
  },

  async read(id) {
    const { sealed, ...entry } = await readFile(id);
    const bytes = await aesDecryptAsync(AESSealedData.fromCombined(sealed), await getKey(), {
      additionalData: boundTo(entry),
    });
    return JSON.parse(new TextDecoder().decode(bytes));
  },

  async setProblem(id, problem) {
    await writeFile({ ...(await readFile(id)), problem });
  },

  async remove(id) {
    const file = fileOf(id);
    if (file.exists) file.delete();
  },
};
