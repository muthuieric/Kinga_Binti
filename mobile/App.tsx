import React from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/auth';
import AppNavigator from './src/navigation/AppNavigator';
import { ChangePasswordScreen, LoginScreen, StartScreen } from './src/screens/LoginScreen';
import { useOutboxSync } from './src/outbox';
import { colors } from './src/theme';

/** The app's screens, or whatever has to happen before they may be shown. */
function Root() {
  const { user } = useAuth();
  const { top } = useSafeAreaInsets();
  useOutboxSync();
  // A new key per user, so that no screen keeps the previous user's data.
  if (user && !user.must_change_password) return <AppNavigator key={user.id} />;
  return (
    <View style={{ flex: 1, paddingTop: top, backgroundColor: colors.background }}>
      {user === undefined ? <StartScreen /> : user ? <ChangePasswordScreen /> : <LoginScreen />}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AuthProvider>
        <Root />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
