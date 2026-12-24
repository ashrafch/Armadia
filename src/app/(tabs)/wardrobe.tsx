import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStore } from '@/data/store';
import { GARMENT_INFO, SEASON_LABELS } from '@/domain/catalog';
import { colorName } from '@/domain/color';
import { SEASONS, type Garment, type Season } from '@/domain/types';
import { ColorRibbon, colorRank, wardrobeShades } from '@/features/color-ribbon';
import { GarmentTile } from '@/features/garment-tile';
import { useLocator } from '@/features/hooks';
import { Button, Chip, ChipRow, Empty, Header, IconButton, Input, Screen, StatusShade } from '@/ui/kit';
import { colors, MAX_WIDTH, space, TAB_BAR } from '@/ui/theme';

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
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ group?: string }>();
  const [chosen, setChosen] = useState<{ group: string; from?: string } | null>(null);
  // A link such as "3 capi da lavare" opens on its group until the user picks another one.
  const group = chosen && chosen.from === params.group ? chosen.group : params.group ?? 'all';
  const setGroup = (next: string) => setChosen({ group: next, from: params.group });
  const [shade, setShade] = useState<string | null>(null);
  const shades = useMemo(() => wardrobeShades(garments), [garments]);
  const [season, setSeason] = useState<Season | null>(null);
  const [byColor, setByColor] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);

  const shown = useMemo(() => {
    const test = GROUPS.find((item) => item.id === group)?.test ?? (() => true);
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = garments.filter((garment) => {
      if (shade && colorName(garment.color) !== shade) return false;
      if (!test(garment) || (season && !garment.seasons.includes(season))) return false;
      const text = [garment.name, garment.brand, garment.fabric, garment.notes, GARMENT_INFO[garment.type].label, colorName(garment.color)].join(' ').toLowerCase();
      return words.every((word) => text.includes(word));
    });
    return byColor ? found.sort((a, b) => colorRank(a.color) - colorRank(b.color)) : found;
  }, [garments, group, season, query, shade, byColor]);

  if (garments.length === 0) {
    return (
      <Screen title="Capi">
        <Empty title="Nessun capo, per ora" text="Fotografane uno alla volta, oppure scegli più foto insieme dalla galleria.">
          <Button label="Aggiungi il primo capo" icon="plus" onPress={() => router.push('/garment/new')} />
        </Empty>
      </Screen>
    );
  }

  const filters = (
    <>
      <Header
        title="Capi"
        subtitle={shown.length === garments.length ? (garments.length === 1 ? '1 capo' : `${garments.length} capi`) : `${shown.length} su ${garments.length}`}
        action={<IconButton icon={searching ? 'close' : 'search'} label={searching ? 'Chiudi ricerca' : 'Cerca'} onPress={() => { setSearching(!searching); setQuery(''); }} />}
      />
      {searching ? <Input label="Cerca per nome, colore o marca" value={query} onChangeText={setQuery} autoFocus /> : null}
      <View style={{ gap: space.m, marginBottom: space.l }}>
        {shades.length > 1 ? <ColorRibbon shades={shades} selected={shade} onSelect={setShade} /> : null}
        <ChipRow>
          {GROUPS.filter((item) => item.id === 'all' || garments.some(item.test)).map((item) => (
            <Chip key={item.id} label={item.label} selected={group === item.id} onPress={() => setGroup(item.id)} />
          ))}
        </ChipRow>
        <ChipRow>
          <Chip label="Per colore" selected={byColor} onPress={() => setByColor(!byColor)} />
          {SEASONS.map((item) => (
            <Chip key={item} label={SEASON_LABELS[item]} selected={season === item} onPress={() => setSeason(season === item ? null : item)} />
          ))}
        </ChipRow>
      </View>
      {group === 'laundry' && shown.length > 0 ? (
        <Button kind="secondary" icon="check" label="Bucato fatto: sono tutti puliti" onPress={() => setStatus(shown.map((garment) => garment.id), 'available')} style={{ marginBottom: space.m }} />
      ) : null}
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={shown}
        keyExtractor={(garment) => garment.id}
        numColumns={2}
        style={{ backgroundColor: colors.cotton }}
        contentContainerStyle={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space.l, paddingTop: insets.top + space.l, paddingBottom: insets.bottom + TAB_BAR + space.l }}
        columnWrapperStyle={{ marginHorizontal: -6, marginBottom: space.s }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={8}
        ListHeaderComponent={filters}
        ListEmptyComponent={(
          <Empty title="Nessun capo con questi filtri" text="Prova a toglierne uno.">
            <Button kind="secondary" label="Mostra tutti" onPress={() => { setGroup('all'); setSeason(null); setShade(null); setQuery(''); }} />
          </Empty>
        )}
        renderItem={({ item }) => (
          <GarmentTile garment={item} width="50%" caption={locate(item)?.slot.label ?? 'Senza posto'} onPress={() => router.push(`/garment/${item.id}`)} />
        )}
      />
      <StatusShade />
    </View>
  );
}
