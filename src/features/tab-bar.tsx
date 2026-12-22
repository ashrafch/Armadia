import { router, type Tabs } from 'expo-router';
import { useEffect, useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressScale } from '@/ui/card';
import { Icon, type IconName } from '@/ui/icon';
import { tap, Type } from '@/ui/kit';
import { colors, radius, shadow, space } from '@/ui/theme';

export const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Oggi', icon: 'outfit' },
  { name: 'wardrobe', title: 'Capi', icon: 'hanger' },
  { name: 'spaces', title: 'Spazi', icon: 'drawers' },
  { name: 'looks', title: 'Outfit', icon: 'calendar' },
];

type Props = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const PILL = 64;

/** Floating bar: two tabs on each side of the button that adds things. */
export function TabBar({ state, emitter, navigateToTab }: Props) {
  const { bottom } = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const cell = width / (TABS.length + 1);
  const active = Math.max(0, TABS.findIndex((tab) => tab.name === state.routes[state.index].name));
  const target = cell * (active < 2 ? active : active + 1) + (cell - PILL) / 2;

  const tab = (index: number) => {
    const { name, title, icon } = TABS[index];
    const route = state.routes.find((item) => item.name === name);
    const focused = active === index;
    return (
      <Pressable
        key={name}
        accessibilityRole="tab"
        accessibilityLabel={title}
        accessibilityState={{ selected: focused }}
        style={styles.tab}
        onPress={() => {
          tap();
          if (!route) return;
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        }}
      >
        <Icon name={icon} color={focused ? colors.plum : colors.textSoft} />
        <Type variant="label" maxFontSizeMultiplier={1.15} color={focused ? colors.plum : colors.textSoft} style={styles.label}>{title}</Type>
      </Pressable>
    );
  };

  return (
    <View pointerEvents="box-none" style={[styles.dock, { paddingBottom: Math.max(bottom, space.m) }]}>
      <View accessibilityRole="tablist" style={styles.bar} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 ? <Pill key={width} target={target} /> : null}
        {tab(0)}
        {tab(1)}
        <View style={styles.tab}>
          <PressScale accessibilityLabel="Aggiungi" onPress={() => router.push('/add')} style={styles.add}>
            <Icon name="plus" color={colors.paper} size={26} />
          </PressScale>
        </View>
        {tab(2)}
        {tab(3)}
      </View>
    </View>
  );
}

/** Remounted when the bar changes width, so it only ever glides between tabs. */
function Pill({ target }: { target: number }) {
  const still = useReducedMotion();
  const x = useSharedValue(target);
  useEffect(() => {
    x.value = still ? target : withSpring(target, { damping: 20, stiffness: 220 });
  }, [still, target, x]);
  const glide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return <Animated.View style={[styles.pill, glide]} />;
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: space.l },
  bar: { width: '100%', maxWidth: 440, height: 68, borderRadius: radius.pill, backgroundColor: colors.paper, flexDirection: 'row', alignItems: 'center', ...shadow },
  tab: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 12, lineHeight: 15 },
  pill: { position: 'absolute', left: 0, top: 6, width: PILL, height: 56, borderRadius: radius.l, backgroundColor: colors.plumWash },
  add: { width: 52, height: 52, borderRadius: radius.pill, backgroundColor: colors.plum, alignItems: 'center', justifyContent: 'center' },
});
