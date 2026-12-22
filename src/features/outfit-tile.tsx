import { Pressable, View } from 'react-native';

import type { Outfit } from '@/domain/types';
import { useStore } from '@/data/store';
import { DressedModel } from '@/ui/dressed-model';
import { Type } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';

import { useGarments } from './hooks';

export function OutfitTile({ outfit, onPress }: { outfit: Outfit; onPress: () => void }) {
  const garments = useGarments(outfit.garmentIds);
  const body = useStore((state) => state.settings.body);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={outfit.name} onPress={onPress} style={({ pressed }) => [{ width: '50%', padding: 5 }, pressed && { opacity: 0.7 }]}>
      <View style={{ alignItems: 'center', backgroundColor: colors.paper, borderRadius: radius.m, paddingVertical: space.m, overflow: 'hidden' }}>
        <DressedModel body={body} garments={garments} height={220} />
      </View>
      <Type variant="strong" numberOfLines={1} style={{ marginTop: 6 }}>{outfit.name}</Type>
      <Type variant="small">{garments.length === 1 ? '1 capo' : `${garments.length} capi`}</Type>
    </Pressable>
  );
}
