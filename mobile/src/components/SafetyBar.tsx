import React, { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { helpIsReady, inLang, safeguarding, telLink } from '@shared/safeguarding';
import { useAuth } from '../auth';
import { useT } from '../i18n';
import { hide, useLock } from '../lock';
import { colors } from '../theme';
import { PrimaryButton, SecondaryButton, ui } from './ui';

/** All contacts and steps come from frontend/src/shared/safeguarding.json. */
function Help({ onClose }: { onClose: () => void }) {
  const { t, lang } = useT();
  return (
    <View style={styles.backdrop}>
      <View style={styles.sheet}>
        <ScrollView contentContainerStyle={styles.help}>
          <Text style={styles.title} accessibilityRole="header">{t('helpButton')}</Text>
          {helpIsReady(safeguarding) ? null : <Text style={styles.notReady}>{t('helpNotReady')}</Text>}
          <Text style={styles.heading} accessibilityRole="header">{t('helpContacts')}</Text>
          {safeguarding.contacts.map(({ name, phone, note }) => (
            <View key={name.en} style={styles.contact}>
              <Text style={styles.name}>{inLang(name, lang)}</Text>
              <Text style={styles.text}>{inLang(note, lang)}</Text>
              {phone.trim()
                ? <PrimaryButton label={t('helpCall', { phone })} busy={false} onPress={() => void Linking.openURL(telLink(phone))} />
                : <Text style={styles.text}>{t('helpNoNumber')}</Text>}
            </View>
          ))}
          <Text style={styles.heading} accessibilityRole="header">{t('helpSteps')}</Text>
          {safeguarding.steps.map((step, i) => <Text key={step.en} style={styles.text}>{i + 1}. {inLang(step, lang)}</Text>)}
          <SecondaryButton label={t('close')} onPress={onClose} />
        </ScrollView>
      </View>
    </View>
  );
}

/** At the top of every screen. */
export function SafetyBar() {
  const { t } = useT();
  const { user } = useAuth();
  const { locked } = useLock();
  const [helping, setHelping] = useState(false);
  const close = () => setHelping(false);
  return (
    <View style={styles.bar}>
      <Pressable style={[styles.button, styles.helpButton]} onPress={() => setHelping(true)} accessibilityRole="button">
        <Text style={ui.buttonText}>{t('helpButton')}</Text>
      </Pressable>
      {user ? (
        <Pressable style={[styles.button, styles.hideButton]} onPress={hide} accessibilityRole="button">
          <Text style={[ui.buttonText, { color: colors.inkForeground }]}>{t('hide')}</Text>
        </Pressable>
      ) : null}
      {/* A modal lies above everything, so it has to go when the app is covered. */}
      <Modal visible={helping && !(user && locked)} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
        <Help onClose={close} />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border },
  button: { minHeight: 48, justifyContent: 'center', borderRadius: 999, paddingHorizontal: 18 },
  helpButton: { flexShrink: 1, backgroundColor: colors.primary },
  hideButton: { backgroundColor: colors.ink },
  backdrop: { flex: 1, justifyContent: 'center', padding: 16, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { maxHeight: '90%', borderRadius: 20, backgroundColor: colors.card, overflow: 'hidden' },
  help: { padding: 18, gap: 12 },
  title: { fontSize: 24, fontWeight: '700', color: colors.foreground },
  notReady: { borderWidth: 2, borderColor: colors.destructive, borderRadius: 12, padding: 12, fontSize: 16, lineHeight: 23, fontWeight: '600', color: colors.foreground },
  heading: { fontSize: 18, fontWeight: '700', color: colors.foreground, marginTop: 4 },
  contact: { gap: 6, borderRadius: 14, padding: 14, backgroundColor: colors.muted },
  name: { fontSize: 16, fontWeight: '700', color: colors.foreground },
  text: { fontSize: 16, lineHeight: 23, color: colors.foreground },
});
