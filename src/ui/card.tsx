import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';

import { Icon, type IconName } from './icon';
import { Type, useAction, type Action } from './kit';
import { colors, GOLDEN, radius, space } from './theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface PressScaleProps extends Omit<PressableProps, 'style' | 'onPress' | 'children'> {
  onPress?: Action;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

/** Gives slightly under the finger, like cloth. */
export function PressScale({ onPress, style, children, ...props }: PressScaleProps) {
  const [, run] = useAction(onPress);
  const still = useReducedMotion();
  const scale = useSharedValue(1);
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const to = (value: number) => {
    if (!still) scale.set(withSpring(value, { damping: 18, stiffness: 320 }));
  };
  return (
    <AnimatedPressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      {...props}
      onPress={run}
      onPressIn={() => to(0.965)}
      onPressOut={() => to(1)}
      style={[style, pressed]}
    >
      {children}
    </AnimatedPressable>
  );
}

const TONES = {
  paper: { background: colors.paper, ink: colors.plumDeep },
  plum: { background: colors.plumWash, ink: colors.plumDeep },
  brass: { background: colors.brassWash, ink: colors.brassDark },
  petrol: { background: colors.petrolWash, ink: colors.petrolDark },
  dark: { background: colors.plum, ink: colors.plumLight },
} as const;

export type CardTone = keyof typeof TONES;

interface CardProps {
  title?: string;
  detail?: string;
  icon?: IconName;
  tone?: CardTone;
  /** Overrides the tone, for cards coloured by a garment. */
  background?: string;
  onPress?: Action;
  /** Sits on the right of the title. */
  aside?: ReactNode;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function Card({ title, detail, icon, tone = 'paper', background, onPress, aside, children, style }: CardProps) {
  const { background: fill, ink } = TONES[tone];
  const dark = tone === 'dark';
  const surface = [styles.card, { backgroundColor: background ?? fill }, style];
  const label = title ? [title, detail].filter(Boolean).join('. ') : undefined;
  const head = title || aside ? (
    <View style={styles.head}>
      <View style={{ flex: 1 }}>
        {title ? <Type variant="cardTitle" color={dark ? colors.paper : colors.text}>{title}</Type> : null}
        {detail ? <Type variant="small" color={dark ? colors.plumLight : colors.textSoft} style={{ marginTop: 2 }}>{detail}</Type> : null}
      </View>
      {aside}
    </View>
  ) : null;

  if (!onPress) return <View style={surface}>{icon ? <Icon name={icon} color={ink} size={26} /> : null}{head}{children}</View>;
  // Controls inside a pressable card would be unreachable for screen readers: only the heading opens it.
  if (head && children) return <View style={surface}><PressScale onPress={onPress} accessibilityLabel={label}>{head}</PressScale>{children}</View>;
  return (
    <PressScale onPress={onPress} accessibilityLabel={label} style={surface}>
      {icon ? <Icon name={icon} color={ink} size={26} /> : null}
      {icon && head ? <View style={styles.bottom}>{head}</View> : head}
      {children}
    </PressScale>
  );
}

/** Two cards side by side, equal or in the golden ratio. */
export function Pair({ children, golden = false }: { children: [ReactNode, ReactNode]; golden?: boolean }) {
  return (
    <View style={styles.pair}>
      <View style={{ flex: golden ? GOLDEN.major : 1 }}>{children[0]}</View>
      <View style={{ flex: 1 }}>{children[1]}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.l, padding: space.l, flexGrow: 1 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s },
  bottom: { marginTop: 'auto', paddingTop: space.l },
  pair: { flexDirection: 'row', gap: space.m },
});
