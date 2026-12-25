import React, { Component } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n';
import { colors, space, type } from '../theme';
import { PrimaryButton, ui } from './ui';

/** Says nothing about the error or about what was on the screen. */
function CrashScreen({ onRetry }: { onRetry: () => void }) {
  const { t } = useT();
  return (
    <View style={styles.screen}>
      <Text style={[type.page, styles.centred]} accessibilityRole="header">{t('appBroken')}</Text>
      <Text style={[ui.text, styles.centred]} accessibilityLiveRegion="polite">{t('appBrokenHint')}</Text>
      <PrimaryButton label={t('tryAgain')} busy={false} onPress={onRetry} />
    </View>
  );
}

/** Shows CrashScreen instead of an empty app when a screen fails. Trying again starts all of them anew. */
export class CrashGuard extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return <CrashScreen onRetry={() => this.setState({ failed: false })} />;
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', gap: space.xl, padding: space.xl, backgroundColor: colors.background },
  centred: { textAlign: 'center' },
});
