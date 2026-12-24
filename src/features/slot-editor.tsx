import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import type { Furniture, Slot } from '@/domain/types';
import { colors } from '@/ui/theme';

import { FurnitureView } from './furniture-view';

interface Props {
  furniture: Pick<Furniture, 'image' | 'imageAspect' | 'name'>;
  slots: Slot[];
  selected: string | null;
  height: number;
  maxWidth: number;
  onSelect: (id: string) => void;
  onChange: (slot: Slot) => void;
}

const MIN = 0.06;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Lets the user move and resize compartments directly on the photo. */
export function SlotEditor({ furniture, slots, selected, height, maxWidth, onSelect, onChange }: Props) {
  const width = Math.min(maxWidth, height * furniture.imageAspect);
  const stage = { width, height: width / furniture.imageAspect };
  const slot = slots.find((item) => item.id === selected);

  return (
    <View style={{ ...stage, alignSelf: 'center' }}>
      <FurnitureView furniture={furniture} slots={slots} height={height} maxWidth={maxWidth} highlighted={selected ? [selected] : []} onPressSlot={onSelect} />
      {slot ? <Handles key={slot.id} slot={slot} stage={stage} onChange={onChange} /> : null}
    </View>
  );
}

function Handles({ slot, stage, onChange }: { slot: Slot; stage: { width: number; height: number }; onChange: (slot: Slot) => void }) {
  /** Position when the finger went down; gestures report the distance from there. */
  const [start, setStart] = useState<Slot | null>(null);
  const from = start ?? slot;
  const remember = () => setStart(slot);
  const forget = () => setStart(null);

  const move = Gesture.Pan().runOnJS(true).minDistance(3).onStart(remember).onFinalize(forget).onUpdate((event) => {
    onChange({
      ...slot,
      x: clamp(from.x + event.translationX / stage.width, 0, 1 - from.w),
      y: clamp(from.y + event.translationY / stage.height, 0, 1 - from.h),
    });
  });
  const resize = (left: boolean, top: boolean) => Gesture.Pan().runOnJS(true).minDistance(1).onStart(remember).onFinalize(forget).onUpdate((event) => {
    const dx = event.translationX / stage.width;
    const dy = event.translationY / stage.height;
    const x1 = left ? clamp(from.x + dx, 0, from.x + from.w - MIN) : from.x;
    const y1 = top ? clamp(from.y + dy, 0, from.y + from.h - MIN) : from.y;
    const x2 = left ? from.x + from.w : clamp(from.x + from.w + dx, from.x + MIN, 1);
    const y2 = top ? from.y + from.h : clamp(from.y + from.h + dy, from.y + MIN, 1);
    onChange({ ...slot, x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
  });

  const box = { left: slot.x * stage.width, top: slot.y * stage.height, width: slot.w * stage.width, height: slot.h * stage.height };
  return (
    <>
      <GestureDetector gesture={move}><View style={[styles.box, box]} /></GestureDetector>
      <GestureDetector gesture={resize(true, true)}>
        <View style={[styles.handle, { left: box.left - 18, top: box.top - 18 }]}><View style={styles.dot} /></View>
      </GestureDetector>
      <GestureDetector gesture={resize(false, false)}>
        <View style={[styles.handle, { left: box.left + box.width - 18, top: box.top + box.height - 18 }]}><View style={styles.dot} /></View>
      </GestureDetector>
    </>
  );
}

const styles = StyleSheet.create({
  box: { position: 'absolute' },
  handle: { position: 'absolute', width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.brass, borderWidth: 2.5, borderColor: colors.paper },
});
