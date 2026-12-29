import { StyleSheet } from 'react-native';
import { palette } from '@shared/palette';

/** The same colours as in the web app: ../../frontend/src/shared/palette.ts. */
export const colors = palette;

/** Distances between things: inside a group, between groups, between cards. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

/** Fields and panels, cards and dialogs, buttons and chips. */
export const radius = { field: 12, card: 20, pill: 999 } as const;

/** Headings and buttons, as in the web app. Part of the app and loaded in App.tsx. Without fontWeight, which Android would answer with another font. */
export const fonts = { button: 'Poppins_600SemiBold', heading: 'Poppins_700Bold', page: 'Poppins_800ExtraBold' } as const;
const display = { fontFamily: fonts.heading, color: palette.foreground } as const;

/** Every text size in the app. Line heights grow with the phone's text size. */
export const type = StyleSheet.create({
  page: { ...display, fontFamily: fonts.page, fontSize: 26, lineHeight: 35 },
  section: { ...display, fontSize: 19, lineHeight: 28 },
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
  shadowOpacity: 0.1,
  shadowRadius: 12,
  elevation: 2,
};
