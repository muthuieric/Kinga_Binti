import React from 'react';
import { View } from 'react-native';
// One by one: the package's index would put all its 18 fonts into the app.
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins/600SemiBold';
import { Poppins_700Bold } from '@expo-google-fonts/poppins/700Bold';
import { Poppins_800ExtraBold } from '@expo-google-fonts/poppins/800ExtraBold';
import { useFonts } from '@expo-google-fonts/poppins/useFonts';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/auth';
import { CrashGuard } from './src/components/CrashScreen';
import { PrivateScreens } from './src/components/LockScreen';
import { TopBar } from './src/components/TopBar';
import { I18nProvider } from './src/i18n';
import AppNavigator from './src/navigation/AppNavigator';
import { ChangePasswordScreen, LoginScreen, StartScreen } from './src/screens/LoginScreen';
import { useOutboxSync } from './src/outbox';
import { colors } from './src/theme';

/** The app's screens, or whatever has to happen before they may be shown. */
function Root() {
  const { user } = useAuth();
  const { top, bottom } = useSafeAreaInsets();
  useOutboxSync();
  // A new key per user, so that no screen keeps the previous user's data.
  if (user && !user.must_change_password) return <PrivateScreens><AppNavigator key={user.id} /></PrivateScreens>;
  const start = (
    <View style={{ flex: 1, paddingBottom: bottom, backgroundColor: colors.background }}>
      <View style={{ paddingTop: top, backgroundColor: colors.card }}><TopBar /></View>
      {user === undefined ? <StartScreen /> : user ? <ChangePasswordScreen /> : <LoginScreen />}
    </View>
  );
  return user ? <PrivateScreens>{start}</PrivateScreens> : start;
}

export default function App() {
  // Part of the app, not downloaded. If they fail, the phone's own font is used.
  const [loaded, failed] = useFonts({ Poppins_600SemiBold, Poppins_700Bold, Poppins_800ExtraBold });
  if (!loaded && !failed) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <I18nProvider>
        <CrashGuard>
          <AuthProvider>
            <Root />
          </AuthProvider>
        </CrashGuard>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
