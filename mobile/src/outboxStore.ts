import { File } from 'expo-file-system';
import type { OutboxEntry, OutboxStore } from '@shared/outbox';
import { folder as openFolder, seal, unseal, writeJson } from './vault';

/** One encrypted file per waiting narrative. */
type StoredFile = OutboxEntry & { sealed: string };

const folder = () => openFolder('outbox');
const fileOf = (id: string) => new File(folder(), `${id}.json`);

/** Ties the text to its entry: a file with another user or time cannot be decrypted. */
const boundTo = (e: OutboxEntry) => `${e.id}|${e.user_id}|${e.queued_at}`;

const writeFile = (content: StoredFile) => writeJson(folder(), content.id, content);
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
    await writeFile({ ...entry, sealed: await seal(submission, boundTo(entry)) });
  },

  async read(id) {
    const { sealed, ...entry } = await readFile(id);
    return unseal(sealed, boundTo(entry));
  },

  async setProblem(id, problem) {
    await writeFile({ ...(await readFile(id)), problem });
  },

  async remove(id) {
    const file = fileOf(id);
    if (file.exists) file.delete();
  },
};
