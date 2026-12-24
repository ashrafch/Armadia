import { Tabs } from 'expo-router';

import { TabBar, TABS } from '@/features/tab-bar';
import { colors } from '@/ui/theme';

export default function TabLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.cotton } }}>
      {TABS.map(({ name, title }) => <Tabs.Screen key={name} name={name} options={{ title }} />)}
    </Tabs>
  );
}
