import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useStore } from '@/data/store';
import { GARMENT_INFO, SEASON_LABELS } from '@/domain/catalog';
import { colorName } from '@/domain/color';
import { SEASONS, type Garment, type Season } from '@/domain/types';
import { GarmentTile } from '@/features/garment-tile';
import { useLocator } from '@/features/hooks';
import { Button, Chip, ChipRow, Empty, IconButton, Input, Screen } from '@/ui/kit';
import { space } from '@/ui/theme';

const GROUPS: { id: string; label: string; test: (garment: Garment) => boolean }[] = [
  { id: 'all', label: 'Tutti', test: () => true },
  { id: 'top', label: 'Sopra', test: (g) => ['base', 'mid'].includes(GARMENT_INFO[g.type].layer) },
  { id: 'bottom', label: 'Sotto', test: (g) => GARMENT_INFO[g.type].layer === 'bottom' },
  { id: 'full', label: 'Vestiti', test: (g) => GARMENT_INFO[g.type].layer === 'full' },
  { id: 'outer', label: 'Capispalla', test: (g) => GARMENT_INFO[g.type].layer === 'outer' },
  { id: 'feet', label: 'Scarpe', test: (g) => GARMENT_INFO[g.type].layer === 'feet' },
  { id: 'accessory', label: 'Accessori', test: (g) => GARMENT_INFO[g.type].layer === 'accessory' },
  { id: 'private', label: 'Intimo e casa', test: (g) => GARMENT_INFO[g.type].layer === 'private' },
  { id: 'favorite', label: 'Preferiti', test: (g) => g.favorite },
  { id: 'laundry', label: 'Da lavare', test: (g) => g.status === 'laundry' },
];

export default function WardrobeScreen() {
  const garments = useStore((state) => state.garments);
  const setStatus = useStore((state) => state.setStatus);
  const locate = useLocator();
  const [group, setGroup] = useState('all');
  const [season, setSeason] = useState<Season | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);

  const shown = useMemo(() => {
    const test = GROUPS.find((item) => item.id === group)?.test ?? (() => true);
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return garments.filter((garment) => {
      if (!test(garment) || (season && !garment.seasons.includes(season))) return false;
      const text = [garment.name, garment.brand, garment.fabric, garment.notes, GARMENT_INFO[garment.type].label, colorName(garment.color)].join(' ').toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [garments, group, season, query]);

  if (garments.length === 0) {
    return (
      <Screen title="Capi">
        <Empty title="Nessun capo, per ora" text="Fotografane uno alla volta, oppure scegli più foto insieme dalla galleria.">
          <Button label="Aggiungi il primo capo" icon="plus" onPress={() => router.push('/garment/new')} />
        </Empty>
      </Screen>
    );
  }

  return (
    <Screen
      title="Capi"
      subtitle={garments.length === 1 ? '1 capo' : `${garments.length} capi`}
      action={(
        <View style={{ flexDirection: 'row', gap: space.xs }}>
          <IconButton icon={searching ? 'close' : 'search'} label={searching ? 'Chiudi ricerca' : 'Cerca'} onPress={() => { setSearching(!searching); setQuery(''); }} />
          <IconButton tone="solid" icon="plus" label="Aggiungi un capo" onPress={() => router.push('/garment/new')} />
        </View>
      )}
    >
      {searching ? <Input label="Cerca per nome, colore o marca" value={query} onChangeText={setQuery} autoFocus /> : null}
      <View style={{ gap: space.s, marginBottom: space.m }}>
        <ChipRow>
          {GROUPS.filter((item) => item.id === 'all' || garments.some(item.test)).map((item) => (
            <Chip key={item.id} label={item.label} selected={group === item.id} onPress={() => setGroup(item.id)} />
          ))}
        </ChipRow>
        <ChipRow>
          {SEASONS.map((item) => (
            <Chip key={item} label={SEASON_LABELS[item]} selected={season === item} onPress={() => setSeason(season === item ? null : item)} />
          ))}
        </ChipRow>
      </View>
      {group === 'laundry' && shown.length > 0 ? (
        <Button kind="secondary" icon="check" label="Bucato fatto: sono tutti puliti" onPress={() => setStatus(shown.map((garment) => garment.id), 'available')} style={{ marginBottom: space.m }} />
      ) : null}
      {shown.length === 0 ? (
        <Empty title="Nessun capo con questi filtri" text="Prova a toglierne uno.">
          <Button kind="secondary" label="Mostra tutti" onPress={() => { setGroup('all'); setSeason(null); setQuery(''); }} />
        </Empty>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, rowGap: space.m }}>
          {shown.map((garment) => (
            <GarmentTile key={garment.id} garment={garment} width="33.33%" caption={locate(garment)?.slot.label ?? 'Senza posto'} onPress={() => router.push(`/garment/${garment.id}`)} />
          ))}
        </View>
      )}
    </Screen>
  );
}
