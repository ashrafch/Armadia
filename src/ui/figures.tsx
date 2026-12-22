import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';

import type { Harmony } from '@/domain/harmony';

import { Type } from './kit';
import { colors } from './theme';
import { oklch } from './tone';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface RingProps {
  /** 0 to 1; more than 1 means overfull. */
  value: number;
  size: number;
  color: string;
  track?: string;
  ink?: string;
  label: string;
}

/** Share of a whole, drawn once from zero when it appears. */
export function Ring({ value, size, color, track = colors.paper, ink = colors.text, label }: RingProps) {
  const still = useReducedMotion();
  const stroke = Math.max(5, size * 0.11);
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const share = Math.max(0, Math.min(1, value));
  const progress = useSharedValue(still ? share : 0);
  useEffect(() => {
    progress.value = still ? share : withTiming(share, { duration: 700, easing: Easing.out(Easing.cubic) });
  }, [progress, share, still]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.value) }));
  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel={label}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2} cy={size / 2} r={r} stroke={value > 1 ? colors.berry : color} strokeWidth={stroke} fill="none"
          strokeLinecap={share > 0 ? 'round' : 'butt'} strokeDasharray={`${length} ${length}`} animatedProps={animatedProps}
        />
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        <Type variant="strong" color={ink} maxFontSizeMultiplier={1} style={{ fontSize: size * 0.25, lineHeight: size * 0.32 }}>{Math.round(value * 100)}%</Type>
      </View>
    </View>
  );
}

const SEGMENTS = 36;
const HUES = Array.from({ length: SEGMENTS }, (_, index) => oklch(0.76, 0.12, (index * 360) / SEGMENTS));

/** Where the colours sit on the hue wheel; the shape they form is the harmony. */
export function HarmonyWheel({ harmony, size, shape = true }: { harmony: Harmony; size: number; shape?: boolean }) {
  const center = size / 2;
  const band = size * 0.075;
  const outer = center - 1;
  const inner = outer - band;
  const at = (angle: number, radius: number): [number, number] => {
    const turn = ((angle - 90) * Math.PI) / 180;
    return [center + Math.cos(turn) * radius, center + Math.sin(turn) * radius];
  };
  const segment = (index: number) => {
    const [from, to] = [(index * 360) / SEGMENTS, ((index + 1) * 360) / SEGMENTS + 0.6];
    const [a, b, c, d] = [at(from, outer), at(to, outer), at(to, inner), at(from, inner)];
    return `M${a}A${outer} ${outer} 0 0 1 ${b}L${c}A${inner} ${inner} 0 0 0 ${d}Z`;
  };
  const dot = size * 0.075;
  const reach = inner - dot - 3;
  // Neutrals have no real hue: they gather around the middle instead of claiming a place on the wheel.
  const neutrals = harmony.points.filter((point) => point.neutral);
  const dots = harmony.points.map((point) => {
    if (!point.neutral) return { point, spot: at(point.hue, reach) };
    const turn = (neutrals.indexOf(point) * 360) / neutrals.length;
    return { point, spot: neutrals.length === 1 ? at(0, 0) : at(turn, dot * Math.max(1.25, neutrals.length * 0.36)) };
  });
  const corners = dots.filter(({ point }) => shape && !point.neutral).map(({ spot }) => spot);
  return (
    <Svg width={size} height={size} accessibilityLabel={`Ruota dei colori: ${harmony.label}`}>
      {HUES.map((color, index) => <Path key={color + index} d={segment(index)} fill={color} />)}
      {corners.length > 1 ? <Polygon points={corners.map((corner) => corner.join()).join(' ')} fill={colors.plum} fillOpacity={0.07} stroke={colors.plum} strokeWidth={1.5} strokeLinejoin="round" /> : null}
      {corners.length === 1 ? <Path d={`M${center},${center}L${corners[0]}`} stroke={colors.plum} strokeWidth={1.5} /> : null}
      {dots.map(({ point, spot }, index) => <Circle key={index} cx={spot[0]} cy={spot[1]} r={dot} fill={point.hex} stroke={colors.paper} strokeWidth={2} />)}
    </Svg>
  );
}

interface PaletteProps {
  hexes: string[];
  size?: number;
}

/** Overlapping swatches, in the order the clothes are worn. */
export function Palette({ hexes, size = 22 }: PaletteProps) {
  return (
    <View style={{ flexDirection: 'row', paddingLeft: size * 0.28 }}>
      {hexes.map((hex, index) => (
        <View key={index} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: hex, borderWidth: 2, borderColor: colors.paper, marginLeft: -size * 0.28 }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
