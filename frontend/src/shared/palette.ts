/**
 * The colours of both apps. The web app has the same values in src/styles.css, and shared.test.ts
 * fails if they differ or if a text would be hard to read.
 */
export const palette = {
  background: "#FCF4E8",
  foreground: "#271610",
  card: "#FFFBF4",
  primary: "#AF2C1F",
  primaryForeground: "#FCF8F1",
  muted: "#F1E6D6",
  mutedForeground: "#6C594F",
  accent: "#E69C3A",
  accentForeground: "#271610",
  destructive: "#B3141F",
  destructiveForeground: "#FFFFFF",
  /** Behind error messages. */
  destructiveSoft: "#F9E3DF",
  success: "#1F6B37",
  /** For borders and dots only, never for text. */
  warning: "#B5670E",
  /** Behind words that the app noticed. The same for every topic: it is no measure of danger. */
  highlight: "#F6D9A8",
  ink: "#29140F",
  inkForeground: "#F6EDE0",
  border: "#E1D1C0",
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
