import React, { useEffect, useState } from 'react';
import { BackHandler, Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { enableAppSwitcherProtectionAsync, usePreventScreenCapture } from 'expo-screen-capture';
import { useAuth } from '../auth';
import { useT } from '../i18n';
import { askToUnlock, hasScreenLock, open, useLock } from '../lock';

const time = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Says nothing about the app. */
function NeutralScreen() {
  const { t } = useT();
  const { retry } = useAuth();
  const [now, setNow] = useState(time);
  const [note, setNote] = useState('');
  const [noScreenLock, setNoScreenLock] = useState(false);

  useEffect(() => {
    Keyboard.dismiss();
    const timer = setInterval(() => setNow(time()), 5000);
    // Back must not move the covered screens.
    const back = BackHandler.addEventListener('hardwareBackPress', () => { BackHandler.exitApp(); return true; });
    return () => { clearInterval(timer); back.remove(); };
  }, []);

  const unlock = async () => {
    setNote('');
    if (await hasScreenLock()) {
      if (!(await askToUnlock(t('unlockPrompt')))) setNote(t('unlockFailed'));
    } else if (noScreenLock) {
      retry(); // at least the login has to be valid still
      open();
    } else setNoScreenLock(true);
  };

  return (
    <View style={styles.screen} accessibilityViewIsModal>
      <Text style={styles.time}>{now}</Text>
      <Pressable style={styles.button} onPress={unlock} accessibilityRole="button">
        <Text style={styles.buttonText}>{t('open')}</Text>
      </Pressable>
      <Text style={styles.note} accessibilityLiveRegion="polite">{noScreenLock ? t('unlockHint') : note}</Text>
    </View>
  );
}

/**
 * Around everything that a logged-in user sees. Also forbids screenshots and recordings of the
 * screen, which on Android empties the picture in the list of open apps too.
 */
export function PrivateScreens({ children }: { children: React.ReactNode }) {
  const { locked } = useLock();
  usePreventScreenCapture('private');
  useEffect(() => {
    if (Platform.OS === 'ios') void enableAppSwitcherProtectionAsync(1).catch(() => {});
  }, []);
  return (
    <View style={{ flex: 1 }}>
      {/* Kept as it is, so that nothing that was being entered is lost. */}
      <View
        style={[{ flex: 1 }, locked && { opacity: 0 }]}
        pointerEvents={locked ? 'none' : 'auto'}
        accessibilityElementsHidden={locked}
        importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {locked ? <NeutralScreen /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, zIndex: 100, elevation: 100, backgroundColor: '#F3F3F3', alignItems: 'center', justifyContent: 'center', gap: 32, padding: 24 },
  time: { fontSize: 60, fontWeight: '300', color: '#333333' },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 36, borderRadius: 999, borderWidth: 1, borderColor: '#666666' },
  buttonText: { fontSize: 16, color: '#333333' },
  note: { fontSize: 15, lineHeight: 22, color: '#333333', textAlign: 'center', minHeight: 66 },
});
