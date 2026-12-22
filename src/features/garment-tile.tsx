import { Pressable, StyleSheet, View } from 'react-native';

import { STATUS_LABELS } from '@/domain/catalog';
import type { Garment } from '@/domain/types';
import { GarmentArt } from '@/ui/garment-art';
import { Icon } from '@/ui/icon';
import { Type } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';

interface Props {
  garment: Garment;
  caption?: string;
  selected?: boolean;
  onPress: () => void;
  width: `${number}%` | number;
}

export function GarmentTile({ garment, caption, selected = false, onPress, width }: Props) {
  const away = garment.status !== 'available';
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={garment.name} onPress={onPress} style={({ pressed }) => [{ width, padding: 5 }, pressed && { opacity: 0.7 }]}>
      <View style={[styles.frame, selected && styles.selected]}>
        <GarmentArt garment={garment} style={{ flex: 1, opacity: away ? 0.4 : 1 }} />
        {selected ? <View style={styles.badge}><Icon name="check" size={14} color={colors.paper} /></View> : null}
        {!selected && garment.favorite ? <View style={styles.heart}><Icon name="heart" size={16} color={colors.berry} filled /></View> : null}
      </View>
      <Type variant="label" color={colors.text} numberOfLines={1} style={{ marginTop: 6 }}>{garment.name}</Type>
      <Type variant="small" numberOfLines={1} style={{ fontSize: 13 }}>{away ? STATUS_LABELS[garment.status] : caption}</Type>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { aspectRatio: 0.86, backgroundColor: colors.paper, borderRadius: radius.m, padding: space.m, borderWidth: 2, borderColor: colors.paper },
  selected: { borderColor: colors.plum },
  badge: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.plum, alignItems: 'center', justifyContent: 'center' },
  heart: { position: 'absolute', top: 8, right: 8 },
});
