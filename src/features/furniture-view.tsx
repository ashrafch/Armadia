import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';

import type { SlotDraft } from '@/domain/storage';
import type { Furniture } from '@/domain/types';
import { imageUri } from '@/imaging/files';
import { Type } from '@/ui/kit';
import { colors } from '@/ui/theme';

type SlotLike = SlotDraft & { id: string };

interface Props {
  furniture: Pick<Furniture, 'image' | 'imageAspect' | 'name'>;
  slots: SlotLike[];
  height: number;
  maxWidth: number;
  highlighted?: string[];
  onPressSlot?: (id: string) => void;
  showLabels?: boolean;
  /** Small picture: marks compartments without naming them. */
  compact?: boolean;
}

/** The furniture photo, or a drawing of it, with its compartments marked. */
export function FurnitureView({ furniture, slots, height, maxWidth, highlighted, onPressSlot, showLabels = true, compact = false }: Props) {
  const width = Math.min(maxWidth, height * furniture.imageAspect);
  const fitted = width / furniture.imageAspect;
  return (
    <View style={{ width, height: fitted, borderRadius: compact ? 12 : 16, overflow: 'hidden', alignSelf: 'center' }}>
      {furniture.image ? (
        <Image source={{ uri: imageUri(furniture.image) }} style={StyleSheet.absoluteFill} contentFit="fill" accessibilityLabel={`Foto di ${furniture.name}`} />
      ) : (
        <FurnitureDrawing slots={slots} />
      )}
      {slots.map((slot) => {
        const on = highlighted?.includes(slot.id) ?? false;
        const dimmed = Boolean(highlighted?.length) && !on;
        return (
          <Pressable
            key={slot.id}
            accessibilityRole={onPressSlot ? 'button' : 'text'}
            accessibilityLabel={on ? `${slot.label}, evidenziato` : slot.label}
            accessibilityState={{ selected: on }}
            disabled={!onPressSlot}
            onPress={() => onPressSlot?.(slot.id)}
            style={[
              styles.slot,
              { left: `${slot.x * 100}%`, top: `${slot.y * 100}%`, width: `${slot.w * 100}%`, height: `${slot.h * 100}%` },
              furniture.image && !dimmed ? styles.onPhoto : null,
              dimmed && styles.dimmed,
              on && styles.on,
            ]}
          >
            {showLabels || (on && !compact) ? (
              <View style={[styles.tag, on && { backgroundColor: colors.plum }]}>
                <Type variant="label" numberOfLines={1} color={on ? colors.paper : colors.text} style={{ fontSize: 12, lineHeight: 16 }}>{slot.label}</Type>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function FurnitureDrawing({ slots }: { slots: SlotLike[] }) {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
      <Rect x={0} y={0} width={100} height={100} fill="#D9C9DC" />
      {slots.map((slot) => {
        const box = { x: slot.x * 100, y: slot.y * 100, width: slot.w * 100, height: slot.h * 100 };
        const middle = box.x + box.width / 2;
        const drawer = slot.kind === 'drawer';
        return [
          <Rect key={slot.id} {...box} fill={drawer ? '#E6DDEA' : '#F7F4F9'} stroke="#A993B1" strokeWidth={0.5} />,
          slot.kind === 'rail' ? (
            <Line key={`${slot.id}-rail`} x1={box.x} x2={box.x + box.width} y1={box.y + box.height * 0.14} y2={box.y + box.height * 0.14} stroke={colors.brass} strokeWidth={1.2} />
          ) : null,
          drawer ? <Line key={`${slot.id}-pull`} x1={middle - 6} x2={middle + 6} y1={box.y + box.height * 0.8} y2={box.y + box.height * 0.8} stroke={colors.brass} strokeWidth={1.2} strokeLinecap="round" /> : null,
          slot.kind === 'hooks' ? [0.25, 0.5, 0.75].map((share) => (
            <Circle key={`${slot.id}-${share}`} cx={box.x + box.width * share} cy={box.y + box.height * 0.2} r={1} fill={colors.brass} />
          )) : null,
        ];
      })}
    </Svg>
  );
}

const styles = StyleSheet.create({
  slot: { position: 'absolute', borderRadius: 4, justifyContent: 'center', alignItems: 'center' },
  onPhoto: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.9)' },
  dimmed: { backgroundColor: 'rgba(41,24,44,0.42)' },
  on: { borderWidth: 3, borderColor: colors.brass },
  tag: { backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, maxWidth: '96%' },
});
