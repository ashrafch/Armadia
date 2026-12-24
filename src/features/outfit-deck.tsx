import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { GARMENT_INFO } from '@/domain/catalog';
import type { Garment } from '@/domain/types';
import { artAspect, GarmentArt } from '@/ui/garment-art';
import { Palette } from '@/ui/figures';
import { Icon, type IconName } from '@/ui/icon';
import { tap, Type } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';
import { stageTone } from '@/ui/tone';

import type { Location } from './hooks';

export interface Look {
  id: string;
  garments: Garment[];
  /** Name of the colour harmony. */
  harmony: string;
}

interface Props {
  looks: Look[];
  onChange: (index: number) => void;
  locate: (garment: Garment) => Location | null;
  onPress: (garment: Garment) => void;
}

const LONGEST = 220;
const HOOK = 28;
const LABEL = 25;
const FLOOR = 92;

const isHung = (garment: Garment) => GARMENT_INFO[garment.type].layer !== 'feet' && garment.type !== 'bag';

/** Relative drop from the rail, so a coat hangs longer than a T-shirt. */
const drop = (garment: Garment) => Math.max(0.62, Math.min(1, (GARMENT_INFO[garment.type].hangCm || 60) / 110));

const columnWidth = (look: Look, width: number) => (width - space.l * 2) / Math.max(look.garments.filter(isHung).length, 1);

function garbSize(garment: Garment, maxWidth: number, maxHeight: number) {
  const aspect = artAspect(garment);
  const width = Math.min(maxWidth, maxHeight * aspect);
  return { width, height: width / aspect };
}

const hungSize = (garment: Garment, column: number) => garbSize(garment, column - 8, LONGEST * drop(garment));

/**
 * The outfits of the day on one brass rail. Swiping slides them along it: the clothes swing with
 * the finger and the backdrop turns to the colour that sets each outfit off best.
 */
export function OutfitDeck({ looks, onChange, locate, onPress }: Props) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const x = useSharedValue(0);
  const tones = looks.map((look) => stageTone(look.garments.map((garment) => garment.color)).wash);
  const stops = tones.map((_, position) => position * Math.max(width, 1));

  const backdrop = useAnimatedStyle(() => ({
    backgroundColor: tones.length > 1 ? interpolateColor(x.get(), stops, tones, 'LAB') : tones[0],
  }));
  const onScroll = useAnimatedScrollHandler((event) => { x.set(event.contentOffset.x); });
  const show = (next: number) => {
    tap();
    setIndex(next);
    onChange(next);
  };
  // Follows the position itself: the end-of-scroll events differ between platforms.
  const last = looks.length - 1;
  useAnimatedReaction(
    () => Math.max(0, Math.min(last, Math.round(x.get() / Math.max(width, 1)))),
    (next, before) => { if (before !== null && next !== before) scheduleOnRN(show, next); },
  );
  const list = useAnimatedRef<Animated.ScrollView>();
  const go = (next: number) => list.current?.scrollTo({ x: next * width, animated: true });
  const current = looks[Math.min(index, looks.length - 1)];
  // Every page is as tall as the longest garment, so nothing jumps while swiping.
  const height = Math.max(120, ...looks.flatMap((look) => look.garments.filter(isHung).map((garment) => hungSize(garment, columnWidth(look, width)).height))) + HOOK + LABEL;

  return (
    <Animated.View style={[styles.stage, backdrop]} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.caption}>
        <Type variant="label" color={colors.text} style={{ flex: 1 }}>{current.harmony}</Type>
        <Palette hexes={current.garments.map((garment) => garment.color)} />
      </View>
      <View style={styles.rail} />
      {width > 0 ? (
        <Animated.ScrollView
          horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={16} scrollEnabled={looks.length > 1}
          ref={list} onScroll={onScroll} style={{ marginTop: -7 }} contentContainerStyle={{ width: width * looks.length }}
        >
          {looks.map((look, position) => (
            <Hangers key={look.id} look={look} width={width} height={height} offset={position * width} x={x} locate={locate} onPress={onPress} />
          ))}
        </Animated.ScrollView>
      ) : <View style={{ height: LONGEST + FLOOR }} />}
      {looks.length > 1 ? (
        <View style={styles.pager}>
          <Step icon="back" label="Proposta precedente" disabled={index === 0} onPress={() => go(index - 1)} />
          <View style={styles.dots} accessible accessibilityLabel={`Proposta ${index + 1} di ${looks.length}`}>
            {looks.map((look, position) => <View key={look.id} style={[styles.dot, position === index && styles.dotOn]} />)}
          </View>
          <Step icon="next" label="Proposta successiva" disabled={index === last} onPress={() => go(index + 1)} />
        </View>
      ) : null}
    </Animated.View>
  );
}

function Step({ icon, label, disabled, onPress }: { icon: IconName; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} hitSlop={6} onPress={onPress} style={[styles.step, disabled && { opacity: 0.35 }]}>
      <Icon name={icon} size={20} color={colors.plum} />
    </Pressable>
  );
}

interface HangersProps {
  look: Look;
  width: number;
  height: number;
  offset: number;
  x: SharedValue<number>;
  locate: Props['locate'];
  onPress: Props['onPress'];
}

function Hangers({ look, width, height, offset, x, locate, onPress }: HangersProps) {
  const still = useReducedMotion();
  const swing = useAnimatedStyle(() => {
    const away = Math.max(-1, Math.min(1, (x.get() - offset) / width));
    return { transform: [{ rotate: `${still ? 0 : away * 16}deg` }], transformOrigin: 'top' };
  });
  const hung = look.garments.filter(isHung);
  const floor = look.garments.filter((garment) => !isHung(garment));
  const column = columnWidth(look, width);

  return (
    <View style={{ width, paddingHorizontal: space.l }}>
      <View style={{ flexDirection: 'row', height }}>
        {hung.map((garment) => (
          <Animated.View key={garment.id} style={swing}>
            <Pressable accessibilityRole="button" accessibilityLabel={describe(garment, locate(garment))} onPress={() => onPress(garment)} style={{ width: column, alignItems: 'center' }}>
              <Svg width={36} height={HOOK} viewBox="0 0 34 26">
                <Path d="M17 15v-3.5a4.2 4.2 0 1 0-4.2-4.2M17 15 3 25M17 15l14 10" stroke={colors.brassDark} strokeWidth={1.8} fill="none" strokeLinecap="round" />
              </Svg>
              <GarmentArt garment={garment} align="top" style={[hungSize(garment, column), { marginTop: -8 }]} />
              <Place location={locate(garment)} />
            </Pressable>
          </Animated.View>
        ))}
      </View>
      <View style={styles.floor}>
        {floor.map((garment) => (
          <Pressable key={garment.id} accessibilityRole="button" accessibilityLabel={describe(garment, locate(garment))} onPress={() => onPress(garment)} style={{ alignItems: 'center' }}>
            <GarmentArt garment={garment} align="bottom" style={garbSize(garment, 112, FLOOR - LABEL - space.s)} />
            <Place location={locate(garment)} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const describe = (garment: Garment, location: Location | null) =>
  location ? `${garment.name}, in ${location.slot.label}, ${location.furniture.name}` : `${garment.name}, posto non indicato`;

function Place({ location }: { location: Location | null }) {
  return (
    <View style={styles.place}>
      <Icon name="pin" size={13} color={location ? colors.petrolDark : colors.textSoft} />
      <Type variant="label" color={location ? colors.petrolDark : colors.textSoft} numberOfLines={1} style={styles.placeText}>
        {location ? location.slot.label : 'Senza posto'}
      </Type>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { borderRadius: radius.l, overflow: 'hidden', paddingBottom: space.m },
  caption: { flexDirection: 'row', alignItems: 'center', padding: space.l },
  rail: { height: 7, backgroundColor: colors.brass, zIndex: 1 },
  floor: { flexDirection: 'row', height: FLOOR, alignItems: 'flex-end', justifyContent: 'center', gap: space.xl },
  place: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: space.s, maxWidth: '100%' },
  placeText: { fontSize: 13, lineHeight: 17, flexShrink: 1 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.m, marginTop: space.s },
  step: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: 'rgba(255, 255, 255, 0.65)', alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(41, 24, 44, 0.22)' },
  dotOn: { width: 22, backgroundColor: colors.plum },
});
