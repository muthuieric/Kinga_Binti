import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

/**
 * Files in the app's private folder, encrypted with AES-256-GCM. The key is in the phone's
 * Keychain / Keystore, so the files are useless in a backup or on another phone.
 */
const KEY_NAME = 'kinga-binti-outbox-key';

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

/** `boundTo` ties the content to its owner and time: with another one it cannot be decrypted. */
export async function seal(content: unknown, boundTo: string): Promise<string> {
  const text = new TextEncoder().encode(JSON.stringify(content));
  const sealed = await aesEncryptAsync(text, await getKey(), { additionalData: new TextEncoder().encode(boundTo) });
  return sealed.combined('base64');
}

export async function unseal<T>(sealed: string, boundTo: string): Promise<T> {
  const bytes = await aesDecryptAsync(AESSealedData.fromCombined(sealed), await getKey(), {
    additionalData: new TextEncoder().encode(boundTo),
  });
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function folder(name: string): Directory {
  const dir = new Directory(Paths.document, name);
  if (!dir.exists) dir.create();
  return dir;
}

export async function writeJson(dir: Directory, name: string, content: unknown) {
  // Renamed at the end, so that a crash never leaves half a file under the real name.
  const draft = new File(dir, `${name}.tmp`);
  if (draft.exists) draft.delete();
  draft.create();
  await draft.write(JSON.stringify(content));
  await draft.move(new File(dir, `${name}.json`), { overwrite: true });
}
