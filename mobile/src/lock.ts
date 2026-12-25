import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';

/**
 * Whether the app is covered by a neutral screen: after Hide, whenever the app leaves the screen,
 * and when it starts. Only opening it again uncovers it. A login counts as opening it.
 */
let state = {
  locked: true,
  /** How often it was covered. Texts that were shown before stay covered afterwards. */
  hides: 0,
};
const listeners = new Set<() => void>();
const update = (next: typeof state) => {
  state = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const useLock = () => useSyncExternalStore(subscribe, () => state);

export const isCovered = () => state.locked;

export const hide = () => { if (!state.locked) update({ locked: true, hides: state.hides + 1 }); };
export const open = () => { if (state.locked) update({ ...state, locked: false }); };

// Android also reports "background" while a question of the system is on the screen.
let systemDialogs = 0;
AppState.addEventListener('change', (next) => {
  if (next !== 'active' && !systemDialogs) hide();
});

/** The answer can arrive a moment before the app is active again. */
const untilActive = () => new Promise<void>((resolve) => {
  if (AppState.currentState === 'active') return resolve();
  const done = () => { clearTimeout(timer); change.remove(); resolve(); };
  const timer = setTimeout(done, 1500);
  const change = AppState.addEventListener('change', (next) => { if (next === 'active') done(); });
});

/** For questions of the system that this app causes, e.g. for the microphone. */
export async function duringSystemDialog<T>(work: () => Promise<T>): Promise<T> {
  systemDialogs++;
  try {
    return await work();
  } finally {
    await untilActive();
    systemDialogs--;
    // The user went somewhere else instead of answering.
    if (AppState.currentState !== 'active' && !systemDialogs) hide();
  }
}

/** Whether the phone itself has a PIN, pattern, password, fingerprint or face to ask for. */
export const hasScreenLock = async () => {
  const level = await LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE);
  return level !== LocalAuthentication.SecurityLevel.NONE;
};

export async function askToUnlock(promptMessage: string): Promise<boolean> {
  const { success } = await duringSystemDialog(() => LocalAuthentication.authenticateAsync({ promptMessage }));
  if (success) open();
  return success;
}

/** Whether a text is shown. Covering the app covers it again. */
export function useReveal(initial = false) {
  const { hides } = useLock();
  const [shownAt, setShownAt] = useState(initial ? hides : -1);
  const setShown = useCallback((shown: boolean) => setShownAt(shown ? hides : -1), [hides]);
  return [shownAt === hides, setShown] as const;
}

/** Runs `action` whenever the app is covered. */
export function useOnHide(action: () => void) {
  const { hides } = useLock();
  const latest = useRef(action);
  const seen = useRef(hides);
  useEffect(() => { latest.current = action; });
  useEffect(() => {
    if (seen.current === hides) return;
    seen.current = hides;
    latest.current();
  }, [hides]);
}
