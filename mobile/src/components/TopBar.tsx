import React, { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { helpIsReady, inLang, safeguarding, telLink } from '@shared/safeguarding';
import { useAuth } from '../auth';
import { useT } from '../i18n';
import { hide, useLock } from '../lock';
import { colors, radius, space, type } from '../theme';
import { useOutbox } from '../outbox';
import { Group, PrimaryButton, SecondaryButton, ui } from './ui';

/** All contacts and steps come from frontend/src/shared/safeguarding.json. */
function Help({ onClose }: { onClose: () => void }) {
  const { t, lang } = useT();
  const { top, bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.backdrop, { paddingTop: top + space.lg, paddingBottom: bottom + space.lg }]}>
      <View style={styles.sheet}>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={styles.help}>
          <Text style={type.page} accessibilityRole="header">{t('helpButton')}</Text>
          {helpIsReady(safeguarding) ? null : <Text style={styles.notReady}>{t('helpNotReady')}</Text>}
          <Group>
            <Text style={ui.h2} accessibilityRole="header">{t('helpContacts')}</Text>
            {safeguarding.contacts.map(({ name, phone, note }) => (
              <View key={name.en} style={[ui.panel, { gap: space.sm }]}>
                <Text style={ui.label}>{inLang(name, lang)}</Text>
                <Text style={ui.text}>{inLang(note, lang)}</Text>
                {phone.trim()
                  ? <PrimaryButton label={t('helpCall', { phone })} busy={false} onPress={() => void Linking.openURL(telLink(phone))} />
                  : <Text style={ui.text}>{t('helpNoNumber')}</Text>}
              </View>
            ))}
          </Group>
          <Group>
            <Text style={ui.h2} accessibilityRole="header">{t('helpSteps')}</Text>
            {safeguarding.steps.map((step, i) => <Text key={step.en} style={ui.text}>{i + 1}. {inLang(step, lang)}</Text>)}
          </Group>
        </ScrollView>
        {/* Always in sight, however long the steps are. */}
        <View style={styles.close}><SecondaryButton label={t('close')} onPress={onClose} /></View>
      </View>
    </View>
  );
}

/** Takes up space only while something is unusual: no connection, or stories that wait. */
function StatusStrip() {
  const { t } = useT();
  const { offline } = useAuth();
  const waiting = useOutbox().entries.length;
  if (!offline && !waiting) return null;
  return (
    <Text style={[styles.status, offline && styles.offline]} accessibilityLiveRegion="polite">
      {[offline && t('offline'), waiting > 0 && `${waiting} ${t('queued')}`].filter(Boolean).join(' · ')}
    </Text>
  );
}

/** At the top of every screen: the same mark as in the web app, Help and Hide. */
export function TopBar() {
  const { t } = useT();
  const { user } = useAuth();
  const { locked } = useLock();
  const [helping, setHelping] = useState(false);
  const close = () => setHelping(false);
  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        <View style={styles.mark} accessible accessibilityLabel="Kinga Binti"><Text allowFontScaling={false} style={styles.markText}>K</Text></View>
        <View style={{ flexGrow: 1 }} />
        <Pressable style={({ pressed }) => [styles.button, styles.helpButton, pressed && ui.pressed]} onPress={() => setHelping(true)} accessibilityRole="button" accessibilityLabel={t('helpButton')}>
          <Text style={ui.buttonText}>{t('helpShort')}</Text>
        </Pressable>
        {user ? (
          <Pressable style={({ pressed }) => [styles.button, styles.hideButton, pressed && ui.pressed]} onPress={hide} accessibilityRole="button">
            <Text style={[ui.buttonText, { color: colors.inkForeground }]}>{t('hide')}</Text>
          </Pressable>
        ) : null}
      </View>
      <StatusStrip />
      {/* A modal lies above everything, so it has to go when the app is covered. */}
      <Modal visible={helping && !(user && locked)} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
        <Help onClose={close} />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  mark: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  markText: { ...type.section, color: colors.primaryForeground },
  status: { paddingHorizontal: space.lg, paddingVertical: space.sm, fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.foreground, backgroundColor: colors.muted },
  // Light on dark, to be readable in the sun.
  offline: { color: colors.inkForeground, backgroundColor: colors.ink },
  button: { minHeight: 48, justifyContent: 'center', borderRadius: radius.pill, paddingVertical: space.sm, paddingHorizontal: 18 },
  helpButton: { flexShrink: 1, backgroundColor: colors.primary },
  hideButton: { backgroundColor: colors.ink },
  backdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: space.lg, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '100%', alignSelf: 'center', borderRadius: radius.card, backgroundColor: colors.card, overflow: 'hidden' },
  help: { padding: space.xl, gap: space.xl },
  close: { paddingHorizontal: space.xl, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  notReady: { ...type.label, borderWidth: 2, borderColor: colors.destructive, borderRadius: radius.field, padding: 14 },
});
