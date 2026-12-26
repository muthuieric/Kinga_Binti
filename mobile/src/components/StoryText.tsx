import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n';
import { useReveal } from '../lock';
import { colors, radius, space, type } from '../theme';

export function RevealButton({ shown, onChange, code }: {
  shown: boolean; onChange: (shown: boolean) => void; /** Which story it is, for screen readers. */ code?: string;
}) {
  const { t } = useT();
  const label = t(shown ? 'storyMask' : 'storyShow');
  return (
    <Pressable
      onPress={() => onChange(!shown)}
      style={({ pressed }) => [styles.button, pressed && { opacity: 0.75 }]}
      accessibilityRole="button"
      accessibilityLabel={code ? `${label} ${code}` : label}
      accessibilityState={{ expanded: shown }}
    >
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

/** A narrator's words. Covered until someone asks for them, because others may see the screen. */
export function StoryText({ text, code, children }: {
  text: string; code: string; /** What repeats the narrator's words, so it is covered with them. */ children?: React.ReactNode;
}) {
  const { t } = useT();
  const [shown, setShown] = useReveal();
  return (
    <View style={{ gap: space.md }}>
      {shown ? <Text style={styles.text}>{text || t('textUnavailable')}</Text> : null}
      {shown ? children : null}
      <RevealButton shown={shown} onChange={setShown} code={code} />
    </View>
  );
}

const styles = StyleSheet.create({
  button: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', borderWidth: 1, borderColor: colors.mutedForeground, borderRadius: radius.pill, paddingVertical: space.sm, paddingHorizontal: 18 },
  label: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: colors.foreground },
  text: { ...type.body, borderRadius: radius.field, padding: space.lg, backgroundColor: colors.muted, overflow: 'hidden' },
});
