import React, { memo } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, StyleProp, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { colors, shadowSoft, shukaStripeColors } from '../theme';

export function ShukaStripe({ height }: { height: number }) {
  return (
    <View style={{ flexDirection: 'row', height }}>
      {shukaStripeColors.map((c, i) => (
        <View key={i} style={{ flex: i === 1 ? 0.5 : 1, backgroundColor: c }} />
      ))}
    </View>
  );
}

export function Card({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return <View style={[ui.card, style]}>{children}</View>;
}

export function ErrorText({ children }: { children: string }) {
  return children ? <Text style={ui.error}>{children}</Text> : null;
}

export function Field({ style, ...props }: TextInputProps) {
  return <TextInput style={[ui.input, style]} placeholderTextColor={colors.mutedForeground} {...props} />;
}

export function PrimaryButton({ label, busy, disabled = busy, onPress }: {
  label: string; busy: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Pressable style={[ui.button, disabled && ui.dimmed]} onPress={onPress} disabled={disabled} accessibilityRole="button">
      {busy ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={ui.buttonText}>{label}</Text>}
    </Pressable>
  );
}

export function SecondaryButton({ label, disabled = false, onPress, destructive = false }: {
  label: string; disabled?: boolean; onPress: () => void; destructive?: boolean;
}) {
  return (
    <Pressable
      style={[ui.button, ui.secondary, destructive && { borderColor: colors.destructive }, disabled && ui.dimmed]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
    >
      <Text style={[ui.buttonText, { color: destructive ? colors.destructive : colors.foreground }]}>{label}</Text>
    </Pressable>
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

/** Heading of a screen that loads data: title, Refresh button, spinner and error. */
export function LoaderHeader({ eyebrow, title, loading, error, onReload }: {
  eyebrow: string; title: string; loading: boolean; error: string; onReload: () => void;
}) {
  return (
    <>
      <Text style={ui.eyebrow}>{eyebrow}</Text>
      <View style={ui.headerRow}>
        <Text style={ui.h1}>{title}</Text>
        <Pressable onPress={onReload} style={ui.refresh}><Text style={ui.refreshText}>Refresh</Text></Pressable>
      </View>
      {loading && <ActivityIndicator color={colors.primary} />}
      <ErrorText>{error}</ErrorText>
    </>
  );
}

// A function, not a component: ScrollView and FlatList need the RefreshControl element itself.
export const refreshControl = (refreshing: boolean, onRefresh: () => void) => (
  <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />
);

export const ui = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  eyebrow: { color: colors.primary, fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', fontWeight: '700' },
  h1: { fontSize: 30, fontWeight: '700', color: colors.foreground },
  h2: { fontSize: 20, fontWeight: '700', color: colors.foreground },
  hint: { color: colors.mutedForeground, fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: 16, gap: 10, ...shadowSoft },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  refresh: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: colors.card },
  refreshText: { color: colors.foreground, fontSize: 13, fontWeight: '600' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.input, borderRadius: 14, minHeight: 48, padding: 12, fontSize: 16, color: colors.foreground },
  multiline: { textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 8 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, backgroundColor: colors.card },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.foreground, fontSize: 15 },
  chipTextActive: { color: colors.primaryForeground, fontWeight: '700' },
  button: { backgroundColor: colors.primary, borderRadius: 999, minHeight: 50, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  secondary: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.mutedForeground },
  buttonText: { color: colors.primaryForeground, fontWeight: '700', fontSize: 16, textAlign: 'center' },
  dimmed: { opacity: 0.6 },
  error: { color: colors.destructive, backgroundColor: '#F9E3DF', padding: 10, borderRadius: 10 },
});
