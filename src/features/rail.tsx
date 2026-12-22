import { useWindowDimensions, View, StyleSheet, Pressable } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useEffect } from 'react';

import { GARMENT_INFO } from '@/domain/catalog';
import type { Garment } from '@/domain/types';
import { artAspect, GarmentArt } from '@/ui/garment-art';
import { Type } from '@/ui/kit';
import { colors, MAX_WIDTH, space } from '@/ui/theme';

import type { Location } from './hooks';

interface Props {
  garments: Garment[];
  locate: (garment: Garment) => Location | null;
  onPress: (garment: Garment) => void;
}

const isHung = (garment: Garment) => GARMENT_INFO[garment.type].layer !== 'feet' && garment.type !== 'bag';

/** Relative drop from the rail, so a coat hangs longer than a T-shirt. */
const drop = (garment: Garment) => Math.max(0.5, Math.min(1, (GARMENT_INFO[garment.type].hangCm || 60) / 120));

/** Today's clothes on a brass rail, shoes and bag on the floor, each with the place it is kept. */
export function Rail({ garments, locate, onPress }: Props) {
  const { width: screen } = useWindowDimensions();
  const width = Math.min(screen, MAX_WIDTH) - space.l * 2;
  const hung = garments.filter(isHung);
  const floor = garments.filter((garment) => !isHung(garment));
  const column = width / Math.max(hung.length, 1);
  const longest = Math.min(250, width * 0.62);

  return (
    <View accessibilityRole="list">
      <View style={styles.rail} />
      <View style={styles.hung}>
        {hung.map((garment, index) => (
          <Hanging key={garment.id} index={index}>
            <Pressable accessibilityRole="button" accessibilityLabel={describe(garment, locate(garment))} onPress={() => onPress(garment)} style={{ width: column, alignItems: 'center' }}>
              <Svg width={34} height={26} viewBox="0 0 34 26">
                <Path d="M17 15v-3.5a4.2 4.2 0 1 0-4.2-4.2M17 15 3 25M17 15l14 10" stroke={colors.brassDark} strokeWidth={1.8} fill="none" strokeLinecap="round" />
              </Svg>
              <Garb garment={garment} maxWidth={column - 10} maxHeight={longest * drop(garment)} align="top" />
              <Place location={locate(garment)} />
            </Pressable>
          </Hanging>
        ))}
      </View>
      {floor.length > 0 ? (
        <View style={styles.floor}>
          {floor.map((garment) => (
            <Pressable key={garment.id} accessibilityRole="button" accessibilityLabel={describe(garment, locate(garment))} onPress={() => onPress(garment)} style={styles.floorItem}>
              <Garb garment={garment} maxWidth={104} maxHeight={64} align="bottom" />
              <View style={{ flexShrink: 1 }}>
                <Type variant="strong" numberOfLines={1}>{garment.name}</Type>
                <Place location={locate(garment)} inline />
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const describe = (garment: Garment, location: Location | null) =>
  location ? `${garment.name}, in ${location.slot.label}, ${location.furniture.name}` : `${garment.name}, posto non indicato`;

function Garb({ garment, maxWidth, maxHeight, align }: { garment: Garment; maxWidth: number; maxHeight: number; align: 'top' | 'bottom' }) {
  const aspect = artAspect(garment);
  const width = Math.min(maxWidth, maxHeight * aspect);
  return <GarmentArt garment={garment} align={align} style={{ width, height: width / aspect, marginTop: align === 'top' ? -7 : 0 }} />;
}

function Place({ location, inline = false }: { location: Location | null; inline?: boolean }) {
  return (
    <View style={{ marginTop: inline ? 0 : space.s, paddingHorizontal: inline ? 0 : 4 }}>
      <Type variant="label" color={location ? colors.brassDark : colors.textSoft} numberOfLines={2} style={{ textAlign: inline ? 'left' : 'center', fontSize: 13, lineHeight: 17 }}>
        {location ? location.slot.label : 'Senza posto'}
      </Type>
      {location ? <Type variant="small" numberOfLines={1} style={{ textAlign: inline ? 'left' : 'center', fontSize: 12, lineHeight: 16 }}>{location.furniture.name}</Type> : null}
    </View>
  );
}

/** Settles with a short swing, as if just put on the rail. */
function Hanging({ index, children }: { index: number; children: React.ReactNode }) {
  const still = useReducedMotion();
  const angle = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    angle.value = withDelay(index * 70, withSequence(withTiming(3.2, { duration: 160 }), withSpring(0, { damping: 5, stiffness: 60 })));
  }, [angle, index, still]);
  const swing = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }], transformOrigin: 'top' }));
  return <Animated.View style={swing}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  rail: { height: 7, borderRadius: 4, backgroundColor: colors.brass, marginHorizontal: -space.s, zIndex: 1 },
  hung: { flexDirection: 'row', marginTop: -7 },
  floor: { marginTop: space.l, paddingTop: space.m, borderTopWidth: 1, borderColor: colors.mist, flexDirection: 'row', flexWrap: 'wrap', gap: space.l },
  floorItem: { flexDirection: 'row', alignItems: 'center', gap: space.m, minWidth: 200, flexShrink: 1 },
});
