import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import { useStore } from '@/data/store';
import { GARMENT_INFO } from '@/domain/catalog';
import type { Layer } from '@/domain/types';
import { DressedModel } from '@/ui/dressed-model';
import { Button, Type } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';

import { GarmentTile } from './garment-tile';
import { useGarments } from './hooks';

interface Props {
  selected: string[];
  onChange: (ids: string[]) => void;
}

const LAYERS: { layer: Layer; label: string; single: boolean }[] = [
  { layer: 'base', label: 'Sopra', single: true },
  { layer: 'bottom', label: 'Sotto', single: true },
  { layer: 'full', label: 'Vestiti', single: true },
  { layer: 'mid', label: 'Maglie e blazer', single: false },
  { layer: 'outer', label: 'Capispalla', single: true },
  { layer: 'feet', label: 'Scarpe', single: true },
  { layer: 'accessory', label: 'Accessori', single: false },
];

/** Layers that cannot be worn together. */
const CONFLICTS: Partial<Record<Layer, Layer[]>> = { full: ['base', 'bottom'], base: ['full'], bottom: ['full'] };

/** Fitting room: the model on top, the wardrobe to pick from below. */
export function OutfitStudio({ selected, onChange }: Props) {
  const { garments, settings, putGarment } = useStore();
  const worn = useGarments(selected);
  const { height } = useWindowDimensions();
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const target = worn.find((garment) => garment.id === adjusting);

  const toggle = (id: string, layer: Layer, single: boolean) => {
    setAdjusting(null);
    if (selected.includes(id)) return onChange(selected.filter((other) => other !== id));
    const replaced = [...(single ? [layer] : []), ...(CONFLICTS[layer] ?? [])];
    const kept = worn.filter((garment) => !replaced.includes(GARMENT_INFO[garment.type].layer)).map((garment) => garment.id);
    onChange([...kept, id]);
  };

  return (
    <View>
      <View style={{ alignItems: 'center', backgroundColor: colors.paper, borderRadius: radius.l, paddingVertical: space.l, overflow: 'hidden' }}>
        <DressedModel
          body={settings.body}
          garments={worn}
          height={Math.max(360, Math.min(560, height * 0.56))}
          adjusting={adjusting}
          onAdjust={(id, fit) => {
            const garment = garments.find((item) => item.id === id);
            if (garment) void putGarment({ ...garment, fit });
          }}
        />
      </View>
      {target ? (
        <View style={{ marginTop: space.s }}>
          <Type variant="small" style={{ textAlign: 'center' }}>Trascina {target.name} per spostarlo, pizzica per ridimensionarlo.</Type>
          <View style={{ flexDirection: 'row' }}>
            <Button style={{ flex: 1 }} kind="quiet" label="Ripristina" onPress={() => putGarment({ ...target, fit: null })} />
            <Button style={{ flex: 1 }} kind="quiet" label="Fatto" onPress={() => setAdjusting(null)} />
          </View>
        </View>
      ) : worn.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s, alignItems: 'center' }}>
          <Type variant="small">Regola</Type>
          {worn.map((garment) => <Button key={garment.id} kind="quiet" label={garment.name} onPress={() => setAdjusting(garment.id)} style={{ paddingHorizontal: space.s }} />)}
        </ScrollView>
      ) : null}

      {LAYERS.map(({ layer, label, single }) => {
        const options = garments.filter((garment) => GARMENT_INFO[garment.type].layer === layer);
        if (options.length === 0) return null;
        return (
          <View key={layer} style={{ marginTop: space.l }}>
            <Type variant="heading" style={{ marginBottom: space.s }}>{label}</Type>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.l }} contentContainerStyle={{ paddingHorizontal: space.l - 5 }}>
              {options.map((garment) => (
                <GarmentTile key={garment.id} garment={garment} width={112} selected={selected.includes(garment.id)} onPress={() => toggle(garment.id, layer, single)} />
              ))}
            </ScrollView>
          </View>
        );
      })}
    </View>
  );
}
