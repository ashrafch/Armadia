import { router } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';

import { useStore } from '@/data/store';
import { usedCapacity } from '@/domain/storage';
import { FurnitureView } from '@/features/furniture-view';
import { Button, Empty, IconButton, Row, Screen, Type } from '@/ui/kit';
import { Icon } from '@/ui/icon';
import { colors, MAX_WIDTH, space } from '@/ui/theme';

export default function SpacesScreen() {
  const { furniture, slots, garments } = useStore();
  const { width } = useWindowDimensions();
  const homeless = garments.filter((garment) => !garment.slotId).length;

  if (furniture.length === 0) {
    return (
      <Screen title="Spazi">
        <Empty title="Fotografa un armadio o una cassettiera" text="Aprilo e inquadralo tutto, da davanti. Segni gli scomparti e Armadia decide cosa mettere dove, come piegarlo e poi ti dice dove ritrovarlo.">
          <Button label="Aggiungi un mobile" icon="plus" onPress={() => router.push('/furniture/new')} />
        </Empty>
      </Screen>
    );
  }

  return (
    <Screen title="Spazi" action={<IconButton tone="solid" icon="plus" label="Aggiungi un mobile" onPress={() => router.push('/furniture/new')} />}>
      <Row
        leading={<Icon name="sparkle" color={colors.brassDark} />}
        title="Organizza i capi"
        detail={homeless === 0 ? 'Tutto ha un posto. Puoi rifare l’ordine quando vuoi' : homeless === 1 ? 'Un capo aspetta un posto' : `${homeless} capi aspettano un posto`}
        onPress={() => router.push('/organize')}
      />
      <View style={{ gap: space.xxl, marginTop: space.xl }}>
        {furniture.map((item) => {
          const own = slots.filter((slot) => slot.furnitureId === item.id);
          const inside = garments.filter((garment) => own.some((slot) => slot.id === garment.slotId));
          const capacity = own.reduce((sum, slot) => sum + slot.capacity, 0);
          const share = capacity > 0 ? Math.round((usedCapacity(inside) / capacity) * 100) : 0;
          return (
            <View key={item.id}>
              <Row title={item.name} detail={[item.room, inside.length === 1 ? '1 capo' : `${inside.length} capi`, `pieno al ${share}%`].filter(Boolean).join(', ')} onPress={() => router.push(`/furniture/${item.id}`)} />
              <View style={{ marginTop: space.m }}>
                <FurnitureView furniture={item} slots={own} height={280} maxWidth={Math.min(width, MAX_WIDTH) - space.l * 2} onPressSlot={(slotId) => router.push(`/furniture/${item.id}?slot=${slotId}`)} />
              </View>
            </View>
          );
        })}
      </View>
      <Type variant="small" style={{ marginTop: space.xl }}>Tocca uno scomparto per vedere cosa contiene.</Type>
    </Screen>
  );
}
