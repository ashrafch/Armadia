import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useStore } from '@/data/store';
import { addDays, formatDay } from '@/domain/dates';
import { today, useForecast } from '@/features/hooks';
import { OutfitTile } from '@/features/outfit-tile';
import { Button, Chip, ChipRow, Empty, IconButton, Row, Screen } from '@/ui/kit';
import { space } from '@/ui/theme';

export default function LooksScreen() {
  const { outfits, plans, wearLog } = useStore();
  const [view, setView] = useState<'saved' | 'calendar'>('saved');
  const { days: forecast } = useForecast();
  const day = today();
  const sorted = [...outfits].sort((a, b) => Number(b.favorite) - Number(a.favorite));

  return (
    <Screen title="Outfit" action={<IconButton tone="solid" icon="plus" label="Crea un outfit" onPress={() => router.push('/outfit/new')} />}>
      <View style={{ marginBottom: space.l }}>
        <ChipRow>
          <Chip label="Salvati" selected={view === 'saved'} onPress={() => setView('saved')} />
          <Chip label="Calendario" selected={view === 'calendar'} onPress={() => setView('calendar')} />
        </ChipRow>
      </View>
      {view === 'saved' ? (
        outfits.length === 0 ? (
          <Empty title="Nessun outfit salvato" text="Componine uno con i tuoi capi e guardalo sul modello.">
            <Button label="Crea un outfit" icon="plus" onPress={() => router.push('/outfit/new')} />
          </Empty>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, rowGap: space.l }}>
            {sorted.map((outfit) => <OutfitTile key={outfit.id} outfit={outfit} onPress={() => router.push(`/outfit/${outfit.id}`)} />)}
          </View>
        )
      ) : (
        Array.from({ length: 21 }, (_, index) => addDays(day, index - 7)).map((date) => {
          const planned = outfits.find((outfit) => outfit.id === plans.find((plan) => plan.date === date)?.outfitId);
          const entry = wearLog.find((item) => item.date === date);
          if (date < day && !entry) return null;
          const wornName = entry ? outfits.find((outfit) => outfit.id === entry.outfitId)?.name ?? `${entry.garmentIds.length} capi` : null;
          const weather = forecast.find((item) => item.date === date);
          const detail = [
            wornName ? `Indossato: ${wornName}` : planned?.name ?? 'Niente in programma',
            weather ? `${Math.round(weather.min)}°/${Math.round(weather.max)}°${weather.rain ? ', pioggia' : ''}` : null,
          ].filter(Boolean).join('. ');
          const target = planned ?? outfits.find((outfit) => outfit.id === entry?.outfitId);
          return <Row key={date} title={date === day ? 'Oggi' : formatDay(date)} detail={detail} onPress={target ? () => router.push(`/outfit/${target.id}`) : undefined} />;
        })
      )}
    </Screen>
  );
}
