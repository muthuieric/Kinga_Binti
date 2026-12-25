import { Platform } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { createApi } from '@shared/api';
import { HttpError, createRequest, insecureAddress, type RequestFn } from '@shared/http';
import { fileForm } from '@shared/multipart';
import type { SessionResponse, UserProfile } from '@shared/types';

// Set in mobile/.env (see .env.example). Expo inlines it when the app is bundled.
const configured = process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/$/, '');

export const API_BASE =
  configured || (Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000');

const addressProblem = insecureAddress(API_BASE, __DEV__);

// Tokens are only here and in the phone's Keychain / Keystore, never in AsyncStorage.
type Tokens = { access: string; refresh: string };
const TOKENS_KEY = 'kinga-binti-tokens';
const PROFILE_KEY = 'kinga-binti-profile';
let tokens: Tokens | null = null;

async function saveTokens(session: SessionResponse) {
  if (!session.refresh_token) throw new Error('The server sent an incomplete reply.');
  tokens = { access: session.access_token, refresh: session.refresh_token };
  await SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(tokens), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

async function clearTokens() {
  tokens = null;
  await SecureStore.deleteItemAsync(TOKENS_KEY);
  await SecureStore.deleteItemAsync(PROFILE_KEY);
}

/** Remembers who is logged in, so that the app can record narratives when it starts offline. */
export const saveProfile = (user: UserProfile) =>
  SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify(user), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });

export async function loadProfile(): Promise<UserProfile | null> {
  const stored = await SecureStore.getItemAsync(PROFILE_KEY);
  return stored ? JSON.parse(stored) : null;
}

/** Loads the login of the last time the app ran. False if there is none. */
export async function restoreTokens(): Promise<boolean> {
  const stored = await SecureStore.getItemAsync(TOKENS_KEY);
  tokens = stored ? JSON.parse(stored) : null;
  return tokens !== null;
}

let onSignedOut = () => {};
/** Called when the login has ended. */
export const setSignedOutHandler = (handler: () => void) => { onSignedOut = handler; };

const connection = {
  baseUrl: API_BASE,
  // The phone would otherwise store the login cookies outside the secure store.
  credentials: 'omit' as const,
  defaultTimeoutMs: 15000,
  timeoutMessage: `Request timed out. Check backend at ${API_BASE} and that the device is on the same network.`,
  networkErrorMessage: `Cannot reach backend at ${API_BASE}. Check your connection and EXPO_PUBLIC_API_BASE_URL.`,
};

/** Refuses to send anything to an address that is not secure. */
const guarded = (request: RequestFn): RequestFn => async (...args) => {
  if (addressProblem) throw new Error(addressProblem);
  return request(...args);
};

const sessionApi = createApi(guarded(createRequest(connection)));

async function refresh(): Promise<boolean> {
  if (!tokens) return false;
  try {
    await saveTokens(await sessionApi.refresh(tokens.refresh));
    return true;
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) return false;
    throw e;
  }
}

const shared = createApi(guarded(createRequest({
  ...connection,
  auth: {
    headers: (): Record<string, string> => (tokens ? { Authorization: `Bearer ${tokens.access}` } : {}),
    refresh,
    onSignedOut: () => { void clearTokens(); onSignedOut(); },
  },
})));

export const api = {
  ...shared,
  /** Only our own server gets the recording. */
  transcribeAudio: (bytes: Uint8Array, language: string) => {
    const { body, contentType } = fileForm(
      { field: 'audio', name: 'recording.m4a', type: 'audio/mp4', bytes }, { language }, `kb-${randomUUID()}`,
    );
    return shared.transcribe({ method: 'POST', body, headers: { 'Content-Type': contentType } });
  },
};

export async function login(email: string, password: string) {
  const session = await sessionApi.login(email, password);
  await saveTokens(session);
  return session.user;
}

export async function changePassword(current: string, next: string) {
  const session = await api.changePassword(current, next);
  await saveTokens(session);
  return session.user;
}

/** Always logs out this phone; also ends the login on the server if that can be reached. */
export async function logout() {
  const token = tokens?.refresh;
  await clearTokens();
  if (token) await sessionApi.logout(token).catch(() => {});
}
