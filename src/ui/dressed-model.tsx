import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Defs, Ellipse, LinearGradient, Path, Stop } from 'react-native-svg';

import type { BodyModel, FitAdjustment, Garment } from '@/domain/types';
import { DEFAULT_ANCHORS, NO_ADJUSTMENT, placeGarment } from '@/imaging/body';
import { imageUri } from '@/imaging/files';

import { artAspect, GarmentArt } from './garment-art';
import { colors } from './theme';

const MANNEQUIN_ASPECT = 0.62;
// Drawn on the default anchors, so garments sit on it exactly like on a photo.
const MANNEQUIN =
  'M31 4c3 0 4.7 2.3 4.7 5.6 0 3-1.3 5.3-2.7 6.4v2.2c3 1 6.6 1.2 8.3 3 2 2.2 2.2 6 2.7 10.8.5 5.5 1.7 11 1.7 16.5 0 2.5-.3 5-1 6.5-.6 1.2-1.9 1-1.9-.3 0-2 .2-4-.2-6.2-.9-5-2.5-9.5-3.3-14.5l-.7-3.5c0 3.5-.9 6.5-1 9.5 0 4 2.2 7 2.4 12 .2 6-1 11.5-1.5 17-.4 5 .3 9-.2 13.5-.4 4-1.2 7-1.2 9.5 0 1.7 1.5 2.5 1.5 3.5h-5.3c-.5-1-.3-2.2-.2-3.5.2-3-.2-6-.3-10-.2-5 .3-9-.2-13.5-.4-5-1.2-10-1.6-15.5-.4 5.5-1.2 10.5-1.6 15.5-.5 4.5 0 8.5-.2 13.5-.1 4-.5 7-.3 10 .1 1.3.3 2.5-.2 3.5h-5.3c0-1 1.5-1.8 1.5-3.5 0-2.5-.8-5.5-1.2-9.5-.5-4.5.2-8.5-.2-13.5-.5-5.5-1.7-11-1.5-17 .2-5 2.4-8 2.4-12-.1-3-1-6-1-9.5l-.7 3.5c-.8 5-2.4 9.5-3.3 14.5-.4 2.2-.2 4.2-.2 6.2 0 1.3-1.3 1.5-1.9.3-.7-1.5-1-4-1-6.5 0-5.5 1.2-11 1.7-16.5.5-4.8.7-8.6 2.7-10.8 1.7-1.8 5.3-2 8.3-3V16c-1.4-1.1-2.7-3.4-2.7-6.4C26.3 6.3 28 4 31 4z';

interface Props {
  body: BodyModel | null;
  garments: Garment[];
  height: number;
  /** Lets the user drag and pinch one garment. */
  adjusting?: string | null;
  onAdjust?: (garmentId: string, fit: FitAdjustment) => void;
}

/** The user's cutout, or a mannequin, wearing the chosen garments. */
export function DressedModel({ body, garments, height, adjusting = null, onAdjust }: Props) {
  const aspect = body?.imageAspect ?? MANNEQUIN_ASPECT;
  const anchors = body?.anchors ?? DEFAULT_ANCHORS;
  const width = height * aspect;
  const placed = garments
    .map((garment) => ({
      garment, place: placeGarment(garment.type, artAspect(garment), anchors, aspect, garment.fit),
    }))
    .sort((a, b) => a.place.z - b.place.z);

  return (
    <View style={{ width, height }} accessible={!adjusting} accessibilityLabel={`Modello con ${garments.map((g) => g.name).join(', ') || 'nessun capo'}`}>
      {body ? (
        <Image source={{ uri: imageUri(body.image) }} style={StyleSheet.absoluteFill} contentFit="contain" />
      ) : (
        <Svg width={width} height={height} viewBox="0 0 62 100">
          <Defs>
            <LinearGradient id="linen" x1="0" x2="1" y1="0" y2="0.25">
              <Stop offset="0" stopColor={colors.paper} />
              <Stop offset="0.55" stopColor={colors.cotton} />
              <Stop offset="1" stopColor={colors.mist} />
            </LinearGradient>
          </Defs>
          <Ellipse cx={31} cy={97.2} rx={15} ry={1.5} fill={colors.plum} fillOpacity={0.13} />
          <Path d={MANNEQUIN} fill="url(#linen)" />
        </Svg>
      )}
      {placed.map(({ garment, place }) => (
        <PlacedGarment
          key={`${garment.id}:${garment.fit?.dx}:${garment.fit?.dy}:${garment.fit?.scale}`}
          garment={garment}
          frame={{ left: place.left * width, top: place.top * height, width: place.width * width, height: place.height * height }}
          stage={{ width, height }}
          active={adjusting === garment.id}
          onAdjust={onAdjust}
        />
      ))}
    </View>
  );
}

interface PlacedProps {
  garment: Garment;
  frame: { left: number; top: number; width: number; height: number };
  stage: { width: number; height: number };
  active: boolean;
  onAdjust?: (garmentId: string, fit: FitAdjustment) => void;
}

function PlacedGarment({ garment, frame, stage, active, onAdjust }: PlacedProps) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const zoom = useSharedValue(1);
  const [fit] = useState(garment.fit ?? NO_ADJUSTMENT);

  const commit = (dx: number, dy: number, factor: number) => {
    const scale = Math.max(0.4, Math.min(2.5, fit.scale * factor));
    // Scaling happens around the centre on screen but from the top edge in the layout.
    const shift = (frame.height * (1 - scale / fit.scale)) / 2;
    onAdjust?.(garment.id, { dx: fit.dx + dx / stage.width, dy: fit.dy + (dy + shift) / stage.height, scale });
  };
  // Drag and pinch can overlap: save once, when the last finger gesture ends.
  const running = useSharedValue(0);
  const begin = () => {
    'worklet';
    running.value += 1;
  };
  const finish = () => {
    'worklet';
    running.value -= 1;
    if (running.value === 0) scheduleOnRN(commit, x.value, y.value, zoom.value);
  };
  const gesture = Gesture.Simultaneous(
    Gesture.Pan().enabled(active).onStart(begin).onChange((event) => { x.value += event.changeX; y.value += event.changeY; }).onEnd(finish),
    Gesture.Pinch().enabled(active).onStart(begin).onChange((event) => { zoom.value *= event.scaleChange; }).onEnd(finish),
  );
  const moving = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: zoom.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        pointerEvents={active ? 'auto' : 'none'}
        style={[{ position: 'absolute', ...frame }, active && styles.active, moving]}
      >
        <GarmentArt garment={garment} style={{ width: '100%', height: '100%' }} />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  active: { borderWidth: 1.5, borderColor: colors.brass, borderRadius: 6 },
});
