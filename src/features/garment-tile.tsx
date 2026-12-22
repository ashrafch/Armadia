import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { STATUS_LABELS } from '@/domain/catalog';
import type { Garment } from '@/domain/types';
import { PressScale } from '@/ui/card';
import { GarmentArt } from '@/ui/garment-art';
import { Icon } from '@/ui/icon';
import { Type } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';
import { garmentWash } from '@/ui/tone';

interface Props {
  garment: Garment;
  caption?: string;
  selected?: boolean;
  onPress: () => void;
  width: `${number}%` | number;
}

export const GarmentTile = memo(function GarmentTile({ garment, caption, selected = false, onPress, width }: Props) {
  const away = garment.status !== 'available';
  const note = away ? STATUS_LABELS[garment.status] : caption;
  return (
    <View style={{ width, padding: 6 }}>
      <PressScale accessibilityState={{ selected }} accessibilityLabel={[garment.name, note].filter(Boolean).join(', ')} onPress={onPress}>
        <View style={[styles.frame, { backgroundColor: garmentWash(garment.color) }, selected && styles.selected]}>
          <GarmentArt garment={garment} style={{ flex: 1, opacity: away ? 0.4 : 1 }} />
          {selected ? <View style={styles.badge}><Icon name="check" size={14} color={colors.paper} /></View> : null}
          {!selected && garment.favorite ? <View style={styles.heart}><Icon name="heart" size={16} color={colors.berry} filled /></View> : null}
        </View>
        <Type variant="label" color={colors.text} numberOfLines={1} style={{ marginTop: space.s, marginLeft: space.xs }}>{garment.name}</Type>
        {note ? <Type variant="small" numberOfLines={1} style={{ fontSize: 13, marginLeft: space.xs }}>{note}</Type> : null}
      </PressScale>
    </View>
  );
});

const styles = StyleSheet.create({
  frame: { aspectRatio: 0.84, borderRadius: radius.l - 6, padding: space.m, borderWidth: 2.5, borderColor: 'transparent' },
  selected: { borderColor: colors.plum },
  badge: { position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.plum, alignItems: 'center', justifyContent: 'center' },
  heart: { position: 'absolute', top: 10, right: 10 },
});
