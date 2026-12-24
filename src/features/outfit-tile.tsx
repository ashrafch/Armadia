import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useStore } from '@/data/store';
import type { Outfit } from '@/domain/types';
import { PressScale } from '@/ui/card';
import { DressedModel } from '@/ui/dressed-model';
import { Palette } from '@/ui/figures';
import { Icon } from '@/ui/icon';
import { Type } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';
import { stageTone } from '@/ui/tone';

import { useGarments } from './hooks';

export const OutfitTile = memo(function OutfitTile({ outfit, onPress }: { outfit: Outfit; onPress: () => void }) {
  const garments = useGarments(outfit.garmentIds);
  const body = useStore((state) => state.settings.body);
  const shades = garments.map((garment) => garment.color);
  return (
    <View style={{ width: '50%', padding: 6 }}>
      <PressScale accessibilityLabel={`${outfit.name}, ${garments.length === 1 ? '1 capo' : `${garments.length} capi`}`} onPress={onPress} style={[styles.card, { backgroundColor: stageTone(shades).wash }]}>
        <DressedModel body={body} garments={garments} height={210} />
        <View style={styles.foot}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}><Palette hexes={shades.slice(0, 5)} size={18} /></View>
            {outfit.favorite ? <Icon name="heart" size={16} color={colors.berry} filled /> : null}
          </View>
          <Type variant="strong" numberOfLines={2} style={{ marginTop: space.s }}>{outfit.name}</Type>
        </View>
      </PressScale>
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: radius.l, alignItems: 'center', paddingTop: space.l, overflow: 'hidden', flexGrow: 1 },
  foot: { alignSelf: 'stretch', flexGrow: 1, backgroundColor: colors.paper, padding: space.m, marginTop: space.m },
});
