import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { Icon } from './icon';
import { Type } from './kit';
import { colors, radius, space } from './theme';

/** Fills the screen while a photo is being worked on: a hanger that keeps swinging. */
export function Working({ label }: { label: string }) {
  const still = useReducedMotion();
  const angle = useSharedValue(-14);
  useEffect(() => {
    if (!still) angle.value = withRepeat(withTiming(14, { duration: 620, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [angle, still]);
  const swing = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }], transformOrigin: 'top' }));
  return (
    <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', backgroundColor: colors.brassWash, borderRadius: radius.l, paddingBottom: space.xxl, paddingHorizontal: space.xl, overflow: 'hidden' }}>
      <View style={{ height: 7, alignSelf: 'stretch', marginHorizontal: -space.xl, marginTop: space.xxl, backgroundColor: colors.brass }} />
      {still ? <ActivityIndicator size="large" color={colors.brassDark} style={{ marginVertical: space.xxl }} /> : (
        <Animated.View style={[{ marginTop: -14, marginBottom: space.xl }, swing]}><Icon name="hanger" size={112} color={colors.brassDark} /></Animated.View>
      )}
      <Type variant="heading" style={{ textAlign: 'center' }}>{label}</Type>
    </View>
  );
}
