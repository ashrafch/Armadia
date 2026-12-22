import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { useStore } from '@/data/store';
import { instructionsFor, usedCapacity } from '@/domain/storage';
import { FurnitureView } from '@/features/furniture-view';
import { GarmentTile } from '@/features/garment-tile';
import { confirm } from '@/ui/dialogs';
import { Button, Empty, goBack, Screen, Section, Type } from '@/ui/kit';
import { colors, MAX_WIDTH, space } from '@/ui/theme';

export default function FurnitureScreen() {
  const { id, slot: initial } = useLocalSearchParams<{ id: string; slot?: string }>();
  const { furniture, slots, garments, removeFurniture } = useStore();
  const [selected, setSelected] = useState<string | null>(initial ?? null);
  const { width } = useWindowDimensions();
  const item = furniture.find((other) => other.id === id);
  if (!item) return <Screen title="Mobile" back><Empty title="Questo mobile non c’è più" text="Potresti averlo eliminato da un’altra schermata." /></Screen>;

  const own = slots.filter((slot) => slot.furnitureId === item.id);
  const shown = selected ? own.filter((slot) => slot.id === selected) : own;

  const remove = async () => {
    if (!(await confirm(`Elimina ${item.name}`, 'I capi restano, ma perdono il loro posto.', 'Elimina'))) return;
    goBack();
    await removeFurniture(item.id);
  };

  return (
    <Screen title={item.name} subtitle={item.room || undefined} back>
      <FurnitureView furniture={item} slots={own} highlighted={selected ? [selected] : []} onPressSlot={(slotId) => setSelected(slotId === selected ? null : slotId)} height={420} maxWidth={Math.min(width, MAX_WIDTH) - space.l * 2} />
      <View style={{ gap: space.s, marginTop: space.l }}>
        <Button label="Organizza i capi" icon="sparkle" onPress={() => router.push('/organize')} />
        {selected ? <Button kind="quiet" label="Mostra tutti gli scomparti" onPress={() => setSelected(null)} /> : null}
      </View>
      {shown.map((slot) => {
        const inside = garments.filter((garment) => garment.slotId === slot.id);
        const over = usedCapacity(inside) > slot.capacity;
        return (
          <Section key={slot.id} title={slot.label} action={<Type variant="small" color={over ? colors.berry : colors.textSoft}>{over ? 'Troppo pieno' : `${Math.round((usedCapacity(inside) / slot.capacity) * 100)}% pieno`}</Type>}>
            {inside.length === 0 ? <Type color={colors.textSoft}>Vuoto.</Type> : (
              <>
                {selected ? instructionsFor(slot.kind, inside).map((tip) => <Type key={tip} color={colors.textSoft} style={{ marginBottom: space.s }}>{tip}</Type>) : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, rowGap: space.m }}>
                  {inside.map((garment) => <GarmentTile key={garment.id} garment={garment} width="25%" onPress={() => router.push(`/garment/${garment.id}`)} />)}
                </View>
              </>
            )}
          </Section>
        );
      })}
      <View style={{ marginTop: space.xxl, gap: space.s }}>
        <Button kind="secondary" label="Modifica mobile" icon="edit" onPress={() => router.push(`/furniture/new?id=${item.id}`)} />
        <Button kind="danger" label="Elimina mobile" icon="trash" onPress={() => remove()} />
      </View>
    </Screen>
  );
}
