import { File } from 'expo-file-system';
import type { Draft, DraftStore } from '@shared/draft';
import { folder, seal, unseal, writeJson } from './vault';

/** One encrypted file per user. */
type StoredDraft = { saved_at: string; sealed: string };

const fileOf = (userId: string) => new File(folder('drafts'), `${userId}.json`);
const boundTo = (userId: string, savedAt: string) => `draft|${userId}|${savedAt}`;
const load = async (userId: string): Promise<StoredDraft> => JSON.parse(await fileOf(userId).text());

export const draftStore: DraftStore = {
  async find(userId) {
    if (!fileOf(userId).exists) return null;
    // A damaged one is shown too, so that it can be deleted.
    return load(userId).then((d) => d.saved_at, () => new Date(0).toISOString());
  },

  async write(userId, draft) {
    const saved_at = new Date().toISOString();
    await writeJson(folder('drafts'), userId, { saved_at, sealed: await seal(draft, boundTo(userId, saved_at)) } satisfies StoredDraft);
  },

  async read(userId) {
    const { saved_at, sealed } = await load(userId);
    return unseal<Draft>(sealed, boundTo(userId, saved_at));
  },

  async remove(userId) {
    const file = fileOf(userId);
    if (file.exists) file.delete();
  },
};
