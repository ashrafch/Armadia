import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/ui/icon';
import { colors, fonts } from '@/ui/theme';

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Oggi', icon: 'outfit' },
  { name: 'wardrobe', title: 'Capi', icon: 'hanger' },
  { name: 'spaces', title: 'Spazi', icon: 'drawers' },
  { name: 'looks', title: 'Outfit', icon: 'calendar' },
  { name: 'profile', title: 'Profilo', icon: 'person' },
];

const BAR_HEIGHT = 60;

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.plum,
        tabBarInactiveTintColor: colors.textSoft,
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
        tabBarStyle: { backgroundColor: colors.paper, borderTopColor: colors.mist, height: BAR_HEIGHT + bottom, paddingTop: 4 },
        sceneStyle: { backgroundColor: colors.cotton },
      }}
    >
      {TABS.map(({ name, title, icon }) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarIcon: ({ color }) => <Icon name={icon} color={color as string} /> }} />
      ))}
    </Tabs>
  );
}
