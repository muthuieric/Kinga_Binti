/**
 * The colours of both apps. The web app has the same values in src/styles.css, and shared.test.ts
 * fails if they differ or if a text would be hard to read.
 */
export const palette = {
  background: "#F8FAFC",
  foreground: "#0F172A",
  card: "#FFFFFF",
  primary: "#0F7A37",
  primaryForeground: "#FFFFFF",
  /** For icons and decoration only: too light for small text. */
  primaryBright: "#16A34A",
  /** Behind labels, icons and whatever is chosen. */
  primarySoft: "#DCFCE7",
  muted: "#F1F5F9",
  mutedForeground: "#526172",
  accent: "#F59E0B",
  accentForeground: "#0F172A",
  destructive: "#B91C1C",
  destructiveForeground: "#FFFFFF",
  /** Behind error messages. */
  destructiveSoft: "#FEE2E2",
  success: "#0F7A37",
  /** For borders and dots only, never for text. */
  warning: "#C2660A",
  /** Behind words that the app noticed. The same for every topic: it is no measure of danger. */
  highlight: "#FEF3C7",
  ink: "#0B1220",
  inkForeground: "#CBD5E1",
  border: "#E2E8F0",
} as const;

type Name = keyof typeof palette;
/** Texts and what they are shown on. */
export const TEXT_ON: readonly (readonly [text: Name, on: Name])[] = [
  ["foreground", "background"],
  ["foreground", "card"],
  ["foreground", "muted"],
  ["foreground", "highlight"],
  ["mutedForeground", "background"],
  ["mutedForeground", "card"],
  ["mutedForeground", "muted"],
  ["primary", "background"],
  ["primary", "card"],
  ["primary", "muted"],
  ["primary", "primarySoft"],
  ["foreground", "primarySoft"],
  ["primaryForeground", "primary"],
  ["accentForeground", "accent"],
  ["destructive", "background"],
  ["destructive", "card"],
  ["destructive", "muted"],
  ["destructive", "destructiveSoft"],
  ["destructiveForeground", "destructive"],
  ["success", "card"],
  ["inkForeground", "ink"],
  ["accent", "ink"],
];
