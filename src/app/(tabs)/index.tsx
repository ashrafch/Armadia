import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { newId, useStore } from '@/data/store';
import { GARMENT_INFO } from '@/domain/catalog';
import { formatDay, seasonOf } from '@/domain/dates';
import { OCCASIONS, suggestOutfits } from '@/domain/outfits';
import { today, useForecast, useGarments, useLocator } from '@/features/hooks';
import { Rail } from '@/features/rail';
import { Button, Chip, ChipRow, Empty, Notice, Row, Screen, Section, Type } from '@/ui/kit';
import { Icon } from '@/ui/icon';
import { colors, space } from '@/ui/theme';

const NONE: string[] = [];

export default function TodayScreen() {
  const { garments, wearLog, plans, outfits, settings, wear, undoWear, putOutfit, setStatus } = useStore();
  const day = today();
  const { days, failed } = useForecast();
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
  const suggestion = suggestions[index % Math.max(1, suggestions.length)];
  const fixed = wornToday?.garmentIds ?? planned?.garmentIds;
  const shown = useGarments(fixed ?? suggestion?.garmentIds ?? NONE);
  const lost = shown.filter((garment) => !locate(garment)).length;

  const washable = shown
    .filter((garment) => garment.status === 'available' && ['base', 'mid', 'bottom', 'full'].includes(GARMENT_INFO[garment.type].layer))
    .map((garment) => garment.id);

  const heading = wornToday ? 'Oggi indossi' : planned ? planned.name : 'Per oggi';
  const subtitle = [
    formatDay(day),
    weather ? `percepiti ${Math.round(weather.min)}°/${Math.round(weather.max)}°${weather.rain ? ', pioggia' : ''}` : null,
  ].filter(Boolean).join(', ');

  if (garments.length === 0) {
    return (
      <Screen title="Il tuo armadio, in ordine" subtitle={formatDay(day)}>
        <Empty title="Comincia da un capo" text="Stendilo su un piano a tinta unita e fotografalo dall’alto. Armadia toglie lo sfondo, lo raddrizza e lo mette in archivio.">
          <View style={{ gap: space.s }}>
            <Button label="Fotografa un capo" icon="camera" onPress={() => router.push('/garment/new?source=camera')} />
            <Button kind="secondary" label="Scegli dalle foto" icon="photos" onPress={() => router.push('/garment/new?source=library')} />
          </View>
        </Empty>
        <Section title="Poi">
          <Row title="Fotografa armadi e cassetti" detail="Ti dice cosa mettere dove, per usare bene lo spazio" onPress={() => router.push('/furniture/new')} />
          <Row title="Crea il tuo modello" detail="Provi gli outfit sulla tua foto" onPress={() => router.push('/body')} />
        </Section>
      </Screen>
    );
  }

  const save = async () => {
    const id = newId();
    await putOutfit({
      id, name: `${occasion.label}, ${formatDay(day).toLowerCase()}`, garmentIds: shown.map((garment) => garment.id),
      favorite: false, renderImage: null, createdAt: new Date().toISOString(),
    });
    router.push(`/outfit/${id}`);
  };

  return (
    <Screen title={heading} subtitle={subtitle}>
      {!fixed ? (
        <View style={{ marginBottom: space.xl }}>
          <ChipRow>
            {OCCASIONS.map((item) => (
              <Chip key={item.id} label={item.label} selected={item.id === occasion.id} onPress={() => { setOccasion(item); setIndex(0); }} />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {shown.length > 0 ? (
        <Rail key={shown.map((garment) => garment.id).join()} garments={shown} locate={locate} onPress={(garment) => router.push(`/garment/${garment.id}`)} />
      ) : (
        <Empty title="Manca qualcosa per un outfit" text="Servono almeno un sopra, un sotto e un paio di scarpe disponibili. Aggiungi altri capi o segna come disponibili quelli puliti.">
          <Button label="Aggiungi un capo" icon="plus" onPress={() => router.push('/garment/new')} />
        </Empty>
      )}

      {shown.length > 0 ? (
        <View style={{ marginTop: space.xl, gap: space.s }}>
          {!fixed && suggestion ? <Type color={colors.textSoft} style={{ marginBottom: space.xs }}>{suggestion.reasons.join('. ')}.</Type> : null}
          {wornToday ? (
            <>
              <Button label="Metti in lavatrice" icon="washer" onPress={() => setStatus(washable, 'laundry')} disabled={washable.length === 0} />
              <Button kind="quiet" label="Annulla, non l’ho messo" onPress={() => undoWear(wornToday.id)} />
            </>
          ) : (
            <>
              <Button label="Lo indosso" icon="check" onPress={() => wear(day, shown.map((garment) => garment.id), planned?.id ?? null)} />
              <View style={{ flexDirection: 'row', gap: space.s }}>
                {!fixed && suggestions.length > 1 ? <Button style={{ flex: 1 }} kind="secondary" label="Un altro" icon="shuffle" onPress={() => setIndex(index + 1)} /> : null}
                <Button style={{ flex: 1 }} kind="secondary" label="Provalo" icon="person" onPress={() => (planned ? router.push(`/outfit/${planned.id}`) : save())} />
              </View>
            </>
          )}
        </View>
      ) : null}

      <View style={{ marginTop: space.xl }}>
        {!settings.city ? <Row leading={<Icon name="pin" color={colors.brassDark} />} title="Imposta la tua città" detail="Così gli outfit seguono il meteo" onPress={() => router.push('/city')} /> : null}
        {failed ? <Notice>Il meteo non è raggiungibile: uso le temperature tipiche della stagione.</Notice> : null}
        {lost > 0 ? <Row leading={<Icon name="drawers" color={colors.brassDark} />} title={lost === 1 ? 'Un capo è senza posto' : `${lost} capi sono senza posto`} detail="Organizza gli spazi per ritrovarli subito" onPress={() => router.push('/organize')} /> : null}
        <Row leading={<Icon name="sparkle" color={colors.brassDark} />} title="Chiedi allo stylist" detail="Un matrimonio, un colloquio, un weekend" onPress={() => router.push('/stylist')} />
        <Row leading={<Icon name="suitcase" color={colors.brassDark} />} title="Prepara la valigia" detail="Pochi capi, un outfit al giorno" onPress={() => router.push('/trip')} />
      </View>
    </Screen>
  );
}
