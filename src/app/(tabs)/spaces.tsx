import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useStore } from '@/data/store';
import { usedCapacity } from '@/domain/storage';
import { FurnitureView } from '@/features/furniture-view';
import { Card } from '@/ui/card';
import { Ring } from '@/ui/figures';
import { Button, IconButton, Screen, Type } from '@/ui/kit';
import { colors, space } from '@/ui/theme';

const count = (total: number) => (total === 1 ? '1 capo' : `${total} capi`);

export default function SpacesScreen() {
  const { furniture, slots, garments } = useStore();
  const homeless = garments.filter((garment) => !garment.slotId).length;

  if (furniture.length === 0) {
    return (
      <Screen title="Spazi" subtitle="Ogni capo al suo posto">
        <Card tone="petrol" title="Fotografa un armadio o una cassettiera" detail="Aprilo e inquadralo tutto, da davanti. Segni gli scomparti e ti dico cosa mettere dove, come piegarlo e dove ritrovarlo.">
          <Button label="Aggiungi un mobile" icon="plus" onPress={() => router.push('/furniture/new')} style={{ marginTop: space.xl }} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen title="Spazi" subtitle="Ogni capo al suo posto" action={<IconButton icon="plus" label="Aggiungi un mobile" onPress={() => router.push('/furniture/new')} />}>
      <View style={{ gap: space.m }}>
        <Card
          tone="dark"
          title={homeless === 0 ? 'Tutto ha un posto' : homeless === 1 ? 'Un capo aspetta un posto' : `${homeless} capi aspettano un posto`}
          detail={homeless === 0 ? 'Puoi rifare l’ordine quando cambia la stagione' : 'Ti guido uno scomparto alla volta'}
          aside={<Ring value={garments.length ? 1 - homeless / garments.length : 0} size={68} color={colors.petrolLight} track={colors.plumDeep} ink={colors.paper} label="Capi che hanno un posto" />}
        >
          <Button kind="light" icon="sparkle" label={homeless === 0 ? 'Riorganizza' : 'Organizza i capi'} onPress={() => router.push('/organize')} style={{ marginTop: space.l }} />
        </Card>
        {furniture.map((item) => {
          const own = slots.filter((slot) => slot.furnitureId === item.id);
          const ids = new Set(own.map((slot) => slot.id));
          const inside = garments.filter((garment) => garment.slotId && ids.has(garment.slotId));
          const capacity = own.reduce((sum, slot) => sum + slot.capacity, 0);
          const wide = item.imageAspect > 1;
          return (
            <Card key={item.id} title={item.name} detail={[item.room, count(inside.length)].filter(Boolean).join(', ')} onPress={() => router.push(`/furniture/${item.id}`)}
              aside={<Ring value={capacity > 0 ? usedCapacity(inside) / capacity : 0} size={60} color={colors.petrol} track={colors.petrolWash} label={`Spazio usato in ${item.name}`} />}>
              <View style={[styles.body, wide && { flexDirection: 'column' }]}>
                <FurnitureView furniture={item} slots={own} height={wide ? 200 : 230} maxWidth={wide ? 300 : 150} showLabels={false} onPressSlot={(slotId) => router.push(`/furniture/${item.id}?slot=${slotId}`)} />
                <View style={{ flex: 1, gap: space.m }}>
                  {own.map((slot) => {
                    const kept = inside.filter((garment) => garment.slotId === slot.id);
                    const share = slot.capacity > 0 ? usedCapacity(kept) / slot.capacity : 0;
                    return (
                      <View key={slot.id}>
                        <View style={{ flexDirection: 'row', gap: space.s }}>
                          <Type variant="label" color={colors.text} numberOfLines={1} style={{ flex: 1 }}>{slot.label}</Type>
                          <Type variant="small">{kept.length}</Type>
                        </View>
                        <View style={styles.track}>
                          <View style={[styles.fill, { width: `${Math.min(100, share * 100)}%` }, share > 1 && { backgroundColor: colors.berry }]} />
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flexDirection: 'row', gap: space.l, marginTop: space.l },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.petrolWash, marginTop: 5, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.petrol },
});
