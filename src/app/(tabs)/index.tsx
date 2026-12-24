import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { newId, useStore } from '@/data/store';
import { GARMENT_INFO } from '@/domain/catalog';
import { addDays, daysBetween, formatDay, seasonOf } from '@/domain/dates';
import { describeHarmony } from '@/domain/harmony';
import { OCCASIONS, suggestOutfits } from '@/domain/outfits';
import type { Garment } from '@/domain/types';
import { greeting, useToday, useForecast, useLocator } from '@/features/hooks';
import { OutfitDeck, type Look } from '@/features/outfit-deck';
import { HarmonyCard, WeatherCard, WeekCard, WhereCard } from '@/features/today-cards';
import { Card, Pair } from '@/ui/card';
import { GarmentArt } from '@/ui/garment-art';
import { Button, Chip, ChipRow, Empty, IconButton, Screen, Type } from '@/ui/kit';
import { colors, space } from '@/ui/theme';

const WASHABLE = ['base', 'mid', 'bottom', 'full'];

export default function TodayScreen() {
  const { garments, wearLog, plans, outfits, settings, wear, undoWear, putOutfit, setStatus } = useStore();
  const day = useToday();
  const { days, stale } = useForecast();
  const weather = days.find((item) => item.date === day);
  const locate = useLocator();
  const [occasion, setOccasion] = useState(OCCASIONS[0]);
  const [index, setIndex] = useState(0);

  const suggestions = useMemo(
    () => suggestOutfits({
      garments, wearLog: wearLog.filter((entry) => entry.date !== day), today: day, season: seasonOf(day),
      temperature: weather?.temperature ?? null, rain: weather?.rain ?? false, occasion, limit: 6,
    }),
    [garments, wearLog, day, weather, occasion],
  );
  const planned = outfits.find((outfit) => outfit.id === plans.find((plan) => plan.date === day)?.outfitId);
  const wornToday = wearLog.find((entry) => entry.date === day);
  // What was worn or planned comes first; suggestions fill the days without a plan.
  const fixed = wornToday?.garmentIds ?? planned?.garmentIds;

  const looks = useMemo(() => {
    const byId = new Map(garments.map((garment) => [garment.id, garment]));
    return (fixed ? [fixed] : suggestions.map((suggestion) => suggestion.garmentIds)).map((ids) => {
      const worn = ids.flatMap((id) => byId.get(id) ?? []);
      return { id: ids.join(), garments: worn, harmony: describeHarmony(worn.map((garment) => garment.color)) };
    }).filter((look) => look.garments.length > 0);
  }, [fixed, garments, suggestions]);
  const look = looks[Math.min(index, looks.length - 1)];
  const reasons = fixed ? [] : suggestions[Math.min(index, suggestions.length - 1)]?.reasons ?? [];

  const profile = <IconButton icon="person" label="Profilo e impostazioni" onPress={() => router.push('/profile')} />;

  if (garments.length === 0) {
    return (
      <Screen title={greeting()} subtitle="Mettiamo in ordine il tuo armadio" action={profile}>
        <View style={{ gap: space.m }}>
          <Card tone="dark" title="Comincia da un capo" detail="Stendilo su un piano a tinta unita e fotografalo dall’alto. Tolgo lo sfondo, lo raddrizzo e lo metto in archivio.">
            <View style={{ height: 150, flexDirection: 'row', justifyContent: 'center', gap: space.l, marginVertical: space.xl }}>
              {EXAMPLES.map((garment) => <GarmentArt key={garment.name} garment={garment} style={{ width: 86 }} />)}
            </View>
            <View style={{ gap: space.s }}>
              <Button kind="light" label="Fotografa un capo" icon="camera" onPress={() => router.push('/garment/new?source=camera')} />
              <Button kind="ghost" label="Scegli dalle foto" icon="photos" onPress={() => router.push('/garment/new?source=library')} />
            </View>
          </Card>
          <Pair>
            <Card tone="petrol" icon="drawers" title="Il tuo armadio" detail="Fotografalo: ti dico cosa mettere dove" onPress={() => router.push('/furniture/new')} />
            <Card tone="plum" icon="person" title="Il tuo modello" detail="Provi gli outfit sulla tua foto" onPress={() => router.push('/body')} />
          </Pair>
        </View>
      </Screen>
    );
  }

  const lost = look?.garments.filter((garment) => !locate(garment)).length ?? 0;
  const washable = (look?.garments ?? [])
    .filter((garment) => garment.status === 'available' && WASHABLE.includes(GARMENT_INFO[garment.type].layer))
    .map((garment) => garment.id);
  const laundry = garments.filter((garment) => garment.status === 'laundry').length;
  const forgotten = pickForgotten(garments, wearLog, day);

  const save = async (shown: Look['garments']) => {
    const id = newId();
    await putOutfit({
      id, name: `${occasion.label}, ${formatDay(day).toLowerCase()}`, garmentIds: shown.map((garment) => garment.id),
      favorite: false, renderImage: null, createdAt: new Date().toISOString(),
    });
    router.push(`/outfit/${id}`);
  };

  return (
    <Screen title={wornToday ? 'Oggi indossi' : planned ? planned.name : greeting()} subtitle={formatDay(day)} action={profile}>
      {!fixed ? (
        <View style={{ marginBottom: space.l }}>
          <ChipRow>
            {OCCASIONS.map((item) => (
              <Chip key={item.id} label={item.label} selected={item.id === occasion.id} onPress={() => { setOccasion(item); setIndex(0); }} />
            ))}
          </ChipRow>
        </View>
      ) : null}

      <View style={{ gap: space.m }}>
        {look ? (
          <>
            <OutfitDeck
              key={`${occasion.id}:${fixed?.join() ?? ''}`}
              looks={looks.map((item) => ({ ...item, harmony: item.harmony.label }))}
              onChange={setIndex} locate={locate} onPress={(garment) => router.push(`/garment/${garment.id}`)}
            />
            {wornToday ? (
              <View>
                <Button label={washable.length > 0 ? 'Metti in lavatrice' : 'Già in lavatrice'} icon="washer" onPress={() => setStatus(washable, 'laundry')} disabled={washable.length === 0} />
                <Button kind="quiet" label="Annulla, non l’ho messo" onPress={() => undoWear(wornToday.id)} />
              </View>
            ) : (
              <View style={{ flexDirection: 'row', gap: space.s, marginVertical: space.xs }}>
                <Button style={{ flex: 1.618 }} label="Lo indosso" icon="check" onPress={() => wear(day, look.garments.map((garment) => garment.id), planned?.id ?? null)} />
                <Button style={{ flex: 1 }} kind="secondary" label="Provalo" onPress={() => (planned ? router.push(`/outfit/${planned.id}`) : save(look.garments))} />
              </View>
            )}
            {reasons.length > 0 ? <Type color={colors.textSoft} style={{ textAlign: 'center', marginBottom: space.s }}>{reasons.join('. ')}.</Type> : null}
            <WhereCard garments={look.garments} locate={locate} />
            {lost > 0 ? <Card tone="petrol" title={lost === 1 ? 'Un capo è senza posto' : `${lost} capi sono senza posto`} detail="Organizza gli spazi e la prossima volta ti dico dove aprire" onPress={() => router.push('/organize')} /> : null}
            <Pair golden>
              <HarmonyCard harmony={look.harmony} />
              <WeatherCard stale={stale} weather={weather} city={settings.city?.name ?? null} />
            </Pair>
          </>
        ) : (
          <Empty title="Manca qualcosa per un outfit" text="Servono almeno un sopra e un sotto, oppure un vestito, disponibili. Aggiungi altri capi o segna come disponibili quelli puliti.">
            <Button label="Aggiungi un capo" icon="plus" onPress={() => router.push('/garment/new')} />
          </Empty>
        )}
        <WeekCard />
        <Pair>
          <Card tone="dark" icon="sparkle" title="Chiedi allo stylist" detail="Un matrimonio, un colloquio" onPress={() => router.push('/stylist')} style={{ minHeight: 156 }} />
          <Card tone="brass" icon="suitcase" title="Fai la valigia" detail="Pochi capi, tanti outfit" onPress={() => router.push('/trip')} style={{ minHeight: 156 }} />
        </Pair>
        {laundry > 0 ? <Card tone="plum" title={laundry === 1 ? 'Un capo da lavare' : `${laundry} capi da lavare`} detail="Segna quando il bucato è fatto" onPress={() => router.push('/wardrobe?group=laundry')} /> : null}
        {forgotten ? (
          <Card title="Rimettilo in gioco" detail={`${forgotten.name} non esce dall’armadio da un po’`} onPress={() => router.push(`/outfit/new?include=${forgotten.id}`)}
            aside={<GarmentArt garment={forgotten} style={{ width: 64, height: 76 }} />} />
        ) : null}
      </View>
    </Screen>
  );
}

const EXAMPLES = [
  { name: 'Camicia', type: 'shirt', color: '#E7C8CB', image: null },
  { name: 'Vestito', type: 'dress', color: '#C99A3B', image: null },
  { name: 'Giacca', type: 'jacket', color: '#2F7F86', image: null },
] as const;

/** One garment a day, always the same during the day, among those unused for a month. */
function pickForgotten(garments: Garment[], log: { date: string; garmentIds: string[] }[], day: string): Garment | undefined {
  const recent = new Set(log.filter((entry) => entry.date >= addDays(day, -30)).flatMap((entry) => entry.garmentIds));
  const idle = garments.filter((garment) =>
    garment.status === 'available' && garment.seasons.includes(seasonOf(day)) && GARMENT_INFO[garment.type].layer !== 'private'
    && !recent.has(garment.id) && garment.createdAt.slice(0, 10) < addDays(day, -30));
  return idle[daysBetween('2026-01-01', day) % Math.max(1, idle.length)];
}
