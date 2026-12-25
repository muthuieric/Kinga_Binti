import { Platform, StyleSheet } from 'react-native';
import { palette } from '@shared/palette';

/** The same colours as in the web app: ../../frontend/src/shared/palette.ts. */
export const colors = palette;

/** Distances between things: inside a group, between groups, between cards. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

/** Fields and panels, cards and dialogs, buttons and chips. */
export const radius = { field: 14, card: 20, pill: 999 } as const;

// The phone's own serif stands in for the web app's headings, so that no font has to be downloaded.
const display = { fontFamily: Platform.select({ ios: 'Georgia', default: 'serif' }), fontWeight: '700', color: palette.foreground } as const;

/** Every text size in the app. Line heights grow with the phone's text size. */
export const type = StyleSheet.create({
  page: { ...display, fontSize: 28, lineHeight: 35 },
  section: { ...display, fontSize: 21, lineHeight: 28 },
  figure: { ...display, fontSize: 38, lineHeight: 46, fontVariant: ['tabular-nums'] },
  body: { fontSize: 16, lineHeight: 25, color: palette.foreground },
  /** What has to be read aloud, often outdoors. */
  script: { fontSize: 18, lineHeight: 28, color: palette.foreground },
  label: { fontSize: 16, lineHeight: 23, fontWeight: '600', color: palette.foreground },
  meta: { fontSize: 15, lineHeight: 22, color: palette.mutedForeground },
});

export const shadowSoft = {
  shadowColor: palette.ink,
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.08,
  shadowRadius: 12,
  elevation: 2,
};
