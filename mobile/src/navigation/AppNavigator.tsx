import React from 'react';
import { NavigationContainer, DefaultTheme, RouteProp } from '@react-navigation/native';
import { BottomTabNavigationOptions, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';
import { can } from '@shared/auth';
import type { Key, Translate } from '@shared/i18n';
import HomeScreen from '../screens/HomeScreen';
import { useAuth } from '../auth';
import { TopBar } from '../components/TopBar';
import { useT } from '../i18n';
import { colors } from '../theme';
import { PAGES, type PageName } from './pages';
import type { TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();

const theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.background,
    card: colors.card,
    text: colors.foreground,
    border: colors.border,
    primary: colors.primary,
  },
};

const TABS: Record<keyof TabParamList, { icon: string; label: Key }> = {
  Home: { icon: '⌂', label: 'home' },
  Capture: { icon: '✎', label: 'tabRecord' },
  Narratives: { icon: '☰', label: 'explorer' },
  Stats: { icon: '◔', label: 'dashboard' },
  More: { icon: '⋯', label: 'more' },
  ...(Object.fromEntries(PAGES.map(({ screen, label }) => [screen, { icon: '', label }])) as Record<PageName, { icon: string; label: Key }>),
};

// Only Home loads at startup; the other screens are evaluated when first opened.
const getCapture = () => require('../screens/CaptureScreen').default;
const getNarratives = () => require('../screens/NarrativesScreen').default;
const getStats = () => require('../screens/StatsScreen').default;
const getMore = () => require('../screens/MoreScreen').default;
const PAGE: Record<PageName, () => React.ComponentType> = {
  Review: () => require('../screens/ReviewScreen').default,
  Signals: () => require('../screens/SignalsScreen').default,
  Accuracy: () => require('../screens/AccuracyScreen').default,
  Consent: () => require('../screens/ConsentScreen').default,
  Users: () => require('../screens/UsersScreen').default,
  Translate: () => require('../screens/TranslateScreen').default,
};

function TabIcon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return (
    <View style={[styles.icon, focused && styles.iconFocused]}>
      <Text allowFontScaling={false} style={[styles.glyph, focused && styles.glyphFocused]}>{glyph}</Text>
    </View>
  );
}

// Android draws the app behind the status and navigation bars, so both ends keep clear of them.
const screenOptions = ({ top, bottom }: EdgeInsets, t: Translate) =>
  ({ route }: { route: RouteProp<TabParamList> }): BottomTabNavigationOptions => ({
    header: () => <View style={{ paddingTop: top, backgroundColor: colors.card }}><TopBar /></View>,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.mutedForeground,
    tabBarStyle: [styles.tabBar, { height: 72 + bottom, paddingBottom: 8 + bottom }],
    tabBarLabelStyle: styles.tabLabel,
    // Larger letters would not fit under the icons. All other texts follow the phone's setting.
    tabBarAllowFontScaling: false,
    tabBarLabel: t(TABS[route.name].label),
    tabBarIcon: ({ focused }) => <TabIcon glyph={TABS[route.name].icon} focused={focused} />,
  });

export default function AppNavigator() {
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const role = useAuth().user?.role;
  return (
    <NavigationContainer theme={theme}>
      <Tab.Navigator screenOptions={screenOptions(insets, t)} backBehavior="history">
        <Tab.Screen name="Home" component={HomeScreen} />
        <Tab.Screen name="Capture" getComponent={getCapture} />
        <Tab.Screen name="Narratives" getComponent={getNarratives} />
        <Tab.Screen name="Stats" getComponent={getStats} />
        <Tab.Screen name="More" getComponent={getMore} />
        {/* What they show does not stay in memory after they are left. */}
        {PAGES.filter(({ action }) => !action || can(role, action)).map(({ screen }) => (
          <Tab.Screen key={screen} name={screen} getComponent={PAGE[screen]} options={{ tabBarItemStyle: { display: 'none' }, unmountOnBlur: screen !== 'Translate' }} />
        ))}
      </Tab.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  tabBar: { backgroundColor: colors.card, borderTopColor: colors.border, paddingTop: 6 },
  tabLabel: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  icon: { width: 52, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  iconFocused: { backgroundColor: colors.primary },
  glyph: { color: colors.mutedForeground, fontSize: 16, fontWeight: '700' },
  glyphFocused: { color: colors.primaryForeground },
});
