import React, { memo, useState } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, StyleProp, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { useT } from '../i18n';
import { colors, fonts, radius, shadowSoft, space, type } from '../theme';

export function Card({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return <View style={[ui.card, style]}>{children}</View>;
}

export function ErrorText({ children }: { children: string }) {
  return children ? <Text style={ui.error} accessibilityRole="alert">{children}</Text> : null;
}

/** A question and its answer, closer to each other than to the next question. */
export function Group({ children }: { children: React.ReactNode }) {
  return <View style={ui.group}>{children}</View>;
}

/** Where a list would be. */
export function EmptyState({ glyph, children }: { glyph: string; children: string }) {
  return (
    <Card style={ui.empty}>
      <View style={ui.emptyMark} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text allowFontScaling={false} style={ui.emptyGlyph}>{glyph}</Text>
      </View>
      <Text style={[ui.text, { textAlign: 'center' }]}>{children}</Text>
    </Card>
  );
}

/** The shape of the cards that are being loaded. */
function Skeletons() {
  const { t } = useT();
  return (
    <View style={{ gap: space.lg }} accessible accessibilityLabel={t('loading')}>
      {[0, 1, 2].map((i) => (
        <Card key={i}>
          <View style={[ui.bone, { width: '45%' }]} />
          <View style={[ui.bone, { width: '80%' }]} />
          <View style={[ui.bone, { width: '60%' }]} />
        </Card>
      ))}
    </View>
  );
}

export function Field({ style, ...props }: TextInputProps) {
  return <TextInput style={[ui.input, style]} placeholderTextColor={colors.mutedForeground} {...props} />;
}

/** Covered until "Show password" is pressed, so that a typing mistake can be found. */
export function PasswordField(props: TextInputProps) {
  const { t } = useT();
  const [shown, setShown] = useState(false);
  return (
    <View>
      <Field secureTextEntry={!shown} autoCapitalize="none" autoCorrect={false} spellCheck={false} maxLength={128} {...props} />
      <Pressable style={({ pressed }) => [ui.showPassword, pressed && ui.pressed]} onPress={() => setShown(!shown)} accessibilityRole="button">
        <Text style={ui.label}>{t(shown ? 'passwordHide' : 'passwordShow')}</Text>
      </Pressable>
    </View>
  );
}

export function PrimaryButton({ label, busy, disabled = busy, onPress }: {
  label: string; busy: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Pressable style={({ pressed }) => [ui.button, disabled && ui.dimmed, pressed && ui.pressed]} onPress={onPress} disabled={disabled} accessibilityRole="button">
      {busy ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={ui.buttonText}>{label}</Text>}
    </Pressable>
  );
}

export function SecondaryButton({ label, disabled = false, onPress, destructive = false, hint }: {
  label: string; disabled?: boolean; onPress: () => void; destructive?: boolean; /** For screen readers. */ hint?: string;
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        ui.button, ui.secondary, destructive && { borderColor: colors.destructive }, disabled && ui.dimmed, pressed && ui.pressed,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      accessibilityRole="button"
    >
      <Text style={[ui.buttonText, { color: destructive ? colors.destructive : colors.foreground }]}>{label}</Text>
    </Pressable>
  );
}

/** Opens something else: one line of a list, as wide as its card. */
export function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [ui.linkRow, pressed && ui.pressed]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={[ui.label, { flex: 1 }]}>{label}</Text>
      <Text style={ui.chevron} importantForAccessibility="no" accessibilityElementsHidden>›</Text>
    </Pressable>
  );
}

/** A name and its value, as one line of a list. */
export function Row({ name, value, note, first = false }: { name: string; value: string | number; note?: string; first?: boolean }) {
  return (
    <View style={[ui.valueRow, !first && ui.divided]} accessible>
      <View style={ui.valueLine}>
        <Text style={[ui.text, { flexGrow: 1, flexShrink: 1 }]}>{name}</Text>
        <Text style={typeof value === 'number' ? ui.count : ui.value}>{value}</Text>
      </View>
      {note ? <Text style={ui.hint}>{note}</Text> : null}
    </View>
  );
}

/** Below a list that has more pages. */
export function LoadMore({ error, busy, onPress }: { error: string; busy: boolean; onPress: () => void }) {
  const { t } = useT();
  return (
    <View style={{ gap: space.lg }}>
      <ErrorText>{error}</ErrorText>
      <PrimaryButton label={t('loadMore')} busy={busy} onPress={onPress} />
    </View>
  );
}

/** Single-choice chips. Memoised: pass a stable `options` and `onChange` to skip re-renders while typing. */
function ChipGroupInner<T extends string>({ options, value, onChange, format }: {
  options: readonly T[];
  /** What to show for an option. */
  format?: (option: T) => string;
  /** "" while nothing is chosen. */
  value: T | '';
  onChange: (value: T) => void;
}) {
  return (
    <>
      {options.map((o) => {
        const active = o === value;
        return (
          <Pressable
            key={o}
            onPress={() => onChange(o)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            style={[ui.chip, active && ui.chipActive]}
          >
            <Text style={[ui.chipText, active && ui.chipTextActive]}>{format ? format(o) : o}</Text>
          </Pressable>
        );
      })}
    </>
  );
}
export const ChipGroup = memo(ChipGroupInner) as typeof ChipGroupInner;

/** Details that most people do not need. Closed at first, and not rendered until it is opened. */
export function Collapsible({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={ui.group}>
      <Pressable style={ui.summary} onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={ui.label}>{open ? '▾' : '▸'} {title}</Text>
      </Pressable>
      {open ? children : null}
    </View>
  );
}

/** Heading of a screen that loads data: title, Refresh button and error. `empty` while there is nothing to show yet. */
export function LoaderHeader({ title, loading, empty, error, onReload }: {
  title: string; loading: boolean; empty: boolean; error: string; onReload: () => void;
}) {
  const { t } = useT();
  return (
    <>
      <View style={ui.headerRow}>
        <Text style={[ui.h1, { flexShrink: 1 }]} accessibilityRole="header">{title}</Text>
        <Pressable
          onPress={onReload}
          style={({ pressed }) => [ui.refresh, pressed && ui.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('refresh')}
          accessibilityState={{ busy: loading }}
        >
          {/* The spinner takes the place of the word, so that nothing below moves. */}
          <Text style={[ui.refreshText, loading && { opacity: 0 }]}>{t('refresh')}</Text>
          {loading ? <ActivityIndicator style={StyleSheet.absoluteFill} color={colors.primary} /> : null}
        </Pressable>
      </View>
      <ErrorText>{error}</ErrorText>
      {loading && empty ? <Skeletons /> : null}
    </>
  );
}

// A function, not a component: ScrollView and FlatList need the RefreshControl element itself.
export const refreshControl = (refreshing: boolean, onRefresh: () => void) => (
  <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />
);

export const ui = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  // Not wider than a line that is easy to read, for tablets.
  container: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: space.lg, paddingTop: space.xl, gap: space.lg, paddingBottom: 40 },
  h1: type.page,
  h2: type.section,
  hint: type.meta,
  text: type.body,
  label: type.label,
  showPassword: { alignSelf: 'flex-end', minHeight: 48, justifyContent: 'center', paddingHorizontal: space.sm },
  head: { gap: space.xs },
  group: { gap: space.sm },
  notice: { ...type.body, borderWidth: 1.5, borderColor: colors.warning, borderRadius: radius.field, paddingVertical: space.md, paddingHorizontal: 14 },
  panel: { gap: space.xs, borderRadius: radius.field, padding: space.lg, backgroundColor: colors.muted },
  summary: { minHeight: 48, justifyContent: 'center' },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.xl, gap: space.lg, ...shadowSoft },
  /** A card whose rows bring their own padding. */
  list: { paddingVertical: space.xs, gap: 0 },
  divided: { borderTopWidth: 1, borderTopColor: colors.border },
  /** Around rows, which bring their own padding. */
  rows: { marginVertical: -space.sm },
  valueRow: { minHeight: 48, justifyContent: 'center', paddingVertical: space.md },
  valueLine: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  count: { ...type.label, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  value: { ...type.label, maxWidth: '60%', textAlign: 'right' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.md },
  chevron: { fontSize: 22, lineHeight: 26, color: colors.mutedForeground },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: space.md },
  refresh: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, minHeight: 48, justifyContent: 'center', paddingHorizontal: 18, backgroundColor: colors.card },
  refreshText: { color: colors.foreground, fontSize: 15, fontWeight: '600' },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.mutedForeground, borderRadius: radius.field, minHeight: 52, paddingVertical: space.md, paddingHorizontal: 14, fontSize: 16, color: colors.foreground },
  multiline: { textAlignVertical: 'top', lineHeight: 25 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  /** Two of these share a row, or stand below each other when large letters need the width. */
  half: { flexGrow: 1, flexBasis: 120 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, minHeight: 48, justifyContent: 'center', paddingVertical: space.sm, paddingHorizontal: 18, backgroundColor: colors.card },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.foreground, fontSize: 15, lineHeight: 21, fontWeight: '500' },
  chipTextActive: { color: colors.primaryForeground, fontWeight: '700' },
  button: { backgroundColor: colors.primary, borderRadius: radius.pill, minHeight: 52, paddingVertical: space.md, paddingHorizontal: space.xl, alignItems: 'center', justifyContent: 'center' },
  secondary: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.mutedForeground },
  buttonText: { color: colors.primaryForeground, fontFamily: fonts.button, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  dimmed: { opacity: 0.6 },
  pressed: { opacity: 0.75 },
  error: { ...type.meta, color: colors.destructive, backgroundColor: colors.destructiveSoft, fontWeight: '500', paddingVertical: space.md, paddingHorizontal: 14, borderRadius: radius.field, overflow: 'hidden' },
  empty: { alignItems: 'center', paddingVertical: 36 },
  emptyMark: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  emptyGlyph: { fontSize: 24, color: colors.primary },
  bone: { height: 16, borderRadius: 8, backgroundColor: colors.muted },
});
