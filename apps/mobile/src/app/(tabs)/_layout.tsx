import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../../components/Icon';
import { colors } from '../../lib/theme';

const tab = (title: string, icon: IconName, iconActive: IconName) => ({
  title,
  tabBarIcon: ({ color, focused }: { color: ColorValue; focused: boolean }) => (
    <Icon name={focused ? iconActive : icon} color={color as string} size={24} />
  ),
});

export default function TabLayout() {
  // Room for the phone's own navigation bar / home indicator, which the app is drawn behind.
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          height: 64 + bottom,
          paddingTop: 6,
          paddingBottom: 8 + bottom,
        },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ ...tab('Home', 'home-outline', 'home'), headerShown: false }} />
      <Tabs.Screen name="new" options={tab('New quote', 'camera-outline', 'camera')} />
      <Tabs.Screen name="quotes" options={tab('Quotes', 'document-text-outline', 'document-text')} />
      <Tabs.Screen name="settings" options={tab('Settings', 'settings-outline', 'settings')} />
    </Tabs>
  );
}
