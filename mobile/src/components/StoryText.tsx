import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n';
import { useReveal } from '../lock';
import { colors } from '../theme';

export function RevealButton({ shown, onChange, code }: {
  shown: boolean; onChange: (shown: boolean) => void; /** Which story it is, for screen readers. */ code?: string;
}) {
  const { t } = useT();
  const label = t(shown ? 'storyMask' : 'storyShow');
  return (
    <Pressable
      onPress={() => onChange(!shown)}
      style={styles.button}
      accessibilityRole="button"
      accessibilityLabel={code ? `${label} ${code}` : label}
      accessibilityState={{ expanded: shown }}
    >
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

/** A narrator's words. Covered until someone asks for them, because others may see the screen. */
export function StoryText({ text, code }: { text: string; code: string }) {
  const { t } = useT();
  const [shown, setShown] = useReveal();
  return (
    <View style={{ gap: 8 }}>
      {shown ? <Text style={styles.text}>{text || t('textUnavailable')}</Text> : null}
      <RevealButton shown={shown} onChange={setShown} code={code} />
    </View>
  );
}

const styles = StyleSheet.create({
  button: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', borderWidth: 1, borderColor: colors.mutedForeground, borderRadius: 999, paddingHorizontal: 18 },
  label: { fontSize: 15, fontWeight: '600', color: colors.foreground },
  text: { fontSize: 16, lineHeight: 24, color: colors.foreground },
});
