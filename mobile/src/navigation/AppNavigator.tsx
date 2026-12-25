import React from 'react';
import { NavigationContainer, DefaultTheme, RouteProp } from '@react-navigation/native';
import { BottomTabNavigationOptions, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';
import HomeScreen from '../screens/HomeScreen';
import BrandHeader from '../components/BrandHeader';
import { SafetyBar } from '../components/SafetyBar';
import { colors } from '../theme';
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

const ICONS: Record<keyof TabParamList, string> = {
  Home: '⌂', Capture: '✎', Translate: '⇄', Narratives: '☰', Stats: '◔',
};

// Only Home loads at startup; the other screens are evaluated when first opened.
const getCapture = () => require('../screens/CaptureScreen').default;
const getTranslate = () => require('../screens/TranslateScreen').default;
const getNarratives = () => require('../screens/NarrativesScreen').default;
const getStats = () => require('../screens/StatsScreen').default;

function TabIcon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return (
    <View style={[styles.icon, focused && styles.iconFocused]}>
      <Text style={[styles.glyph, focused && styles.glyphFocused]}>{glyph}</Text>
    </View>
  );
}

// Android draws the app behind the status and navigation bars, so both ends keep clear of them.
const screenOptions = ({ top, bottom }: EdgeInsets) =>
  ({ route }: { route: RouteProp<TabParamList> }): BottomTabNavigationOptions => ({
    header: () => (
      <View style={{ paddingTop: top, backgroundColor: colors.card }}>
        <SafetyBar />
        <BrandHeader subtitle={route.name === 'Home' ? 'Narok & Kajiado, Kenya' : undefined} />
      </View>
    ),
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.mutedForeground,
    tabBarStyle: [styles.tabBar, { height: 62 + bottom, paddingBottom: 8 + bottom }],
    tabBarLabelStyle: styles.tabLabel,
    tabBarIcon: ({ focused }) => <TabIcon glyph={ICONS[route.name]} focused={focused} />,
  });

export default function AppNavigator() {
  const insets = useSafeAreaInsets();
  return (
    <NavigationContainer theme={theme}>
      <Tab.Navigator screenOptions={screenOptions(insets)}>
        <Tab.Screen name="Home" component={HomeScreen} />
        <Tab.Screen name="Capture" getComponent={getCapture} />
        <Tab.Screen name="Translate" getComponent={getTranslate} />
        <Tab.Screen name="Narratives" getComponent={getNarratives} options={{ title: 'Archive' }} />
        <Tab.Screen name="Stats" getComponent={getStats} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  tabBar: { backgroundColor: colors.card, borderTopColor: colors.border, paddingTop: 6 },
  tabLabel: { fontSize: 11, fontWeight: '600' },
  icon: { minWidth: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  iconFocused: { backgroundColor: colors.primary },
  glyph: { color: colors.mutedForeground, fontSize: 14, fontWeight: '700' },
  glyphFocused: { color: colors.primaryForeground },
});
