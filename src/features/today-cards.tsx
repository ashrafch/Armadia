import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useStore } from '@/data/store';
import type { DayForecast } from '@/data/weather';
import { addDays, formatDay, weekdayShort } from '@/domain/dates';
import type { Harmony } from '@/domain/harmony';
import type { Garment } from '@/domain/types';
import { Card, PressScale } from '@/ui/card';
import { HarmonyWheel } from '@/ui/figures';
import { Icon } from '@/ui/icon';
import { Type } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';

import { FurnitureView } from './furniture-view';
import { placeName, useToday, type Location } from './hooks';

/** A picture of each piece of furniture with the compartments to open, in the order to visit them. */
export function WhereCard({ garments, locate }: { garments: Garment[]; locate: (garment: Garment) => Location | null }) {
  const slots = useStore((state) => state.slots);
  const stops = new Map<string, { location: Location; opened: Map<string, { label: string; names: string[] }> }>();
  for (const garment of garments) {
    const location = locate(garment);
    if (!location) continue;
    const stop = stops.get(location.furniture.id) ?? { location, opened: new Map() };
    const slot = stop.opened.get(location.slot.id) ?? { label: location.slot.label, names: [] };
    slot.names.push(garment.name);
    stop.opened.set(location.slot.id, slot);
    stops.set(location.furniture.id, stop);
  }
  if (stops.size === 0) return null;
  return (
    <Card tone="petrol" title="Dove trovarli">
      <View style={{ gap: space.xl, marginTop: space.l }}>
        {[...stops.values()].map(({ location, opened }) => (
          <View key={location.furniture.id} style={{ flexDirection: 'row', gap: space.l }}>
            <PressScale accessibilityLabel={`Apri ${location.furniture.name}`} onPress={() => router.push(`/furniture/${location.furniture.id}`)}>
              <FurnitureView furniture={location.furniture} slots={slots.filter((slot) => slot.furnitureId === location.furniture.id)} highlighted={[...opened.keys()]} showLabels={false} compact height={168} maxWidth={130} />
            </PressScale>
            <View style={{ flex: 1, gap: space.m }}>
              <Type variant="label" color={colors.petrolDark}>{placeName(location)}</Type>
              {[...opened.entries()].map(([id, { label, names }]) => (
                <View key={id}>
                  <Type variant="strong">{label}</Type>
                  <Type variant="small">{names.join(', ')}</Type>
                </View>
              ))}
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

export function HarmonyCard({ harmony }: { harmony: Harmony }) {
  return (
    <Card title={harmony.label}>
      <View style={{ alignItems: 'center', marginVertical: space.m }}><HarmonyWheel harmony={harmony} size={128} /></View>
      <Type variant="small">{harmony.explanation}</Type>
    </Card>
  );
}

export function WeatherCard({ weather, stale, city }: { weather?: DayForecast; stale: boolean; city: string | null }) {
  if (!city) return <Card tone="brass" icon="pin" title="Che tempo fa?" detail="Scegli la tua città" onPress={() => router.push('/city')} />;
  if (!weather) return <Card tone="brass" icon="pin" title={city} detail="Meteo non raggiungibile: uso le temperature di stagione" onPress={() => router.push('/city')} />;
  return (
    <Card tone={weather.rain ? 'petrol' : 'brass'} onPress={() => router.push('/city')}>
      <Icon name={weather.rain ? 'rain' : 'sun'} size={28} color={weather.rain ? colors.petrolDark : colors.brassDark} />
      <Type variant="heading" style={{ marginTop: 'auto', paddingTop: space.l }}>{Math.round(weather.max)}°</Type>
      <Type variant="small">minima {Math.round(weather.min)}°</Type>
      <Type variant="small" numberOfLines={1}>{weather.rain ? 'pioggia' : 'asciutto'}, {city}</Type>
      {stale ? <Type variant="small">ultimo dato, sei offline</Type> : null}
    </Card>
  );
}

/** The next seven days; a filled day has an outfit, shown by its colours. */
export function WeekCard() {
  const { plans, outfits, garments, wearLog } = useStore();
  const byId = new Map(garments.map((garment) => [garment.id, garment]));
  const day = useToday();
  return (
    <Card title="La settimana" detail="Tocca un giorno per scegliere cosa mettere">
      <View style={styles.week}>
        {Array.from({ length: 7 }, (_, offset) => addDays(day, offset)).map((date) => {
          const planned = outfits.find((outfit) => outfit.id === plans.find((plan) => plan.date === date)?.outfitId);
          const ids = planned?.garmentIds ?? (date === day ? wearLog.find((entry) => entry.date === day)?.garmentIds : undefined);
          const shades = (ids ?? []).flatMap((id) => byId.get(id)?.color ?? []).slice(0, 4);
          return (
            <PressScale
              key={date}
              accessibilityLabel={`${formatDay(date)}: ${planned?.name ?? (shades.length > 0 ? 'outfit indossato' : 'niente in programma')}`}
              onPress={() => router.push(planned ? `/outfit/${planned.id}` : `/looks?day=${date}`)}
              style={[styles.day, date === day && { backgroundColor: colors.plumWash }]}
            >
              <Type variant="label" maxFontSizeMultiplier={1.15} color={colors.textSoft} style={{ fontSize: 12 }}>{weekdayShort(date)}</Type>
              <Type variant="strong" maxFontSizeMultiplier={1.15}>{Number(date.slice(8))}</Type>
              <View style={[styles.shades, shades.length === 0 && styles.empty]}>
                {shades.map((shade, index) => <View key={index} style={{ flex: 1, backgroundColor: shade }} />)}
              </View>
            </PressScale>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row', marginTop: space.l, marginHorizontal: -space.xs },
  day: { flex: 1, alignItems: 'center', paddingVertical: space.s, borderRadius: radius.s },
  shades: { width: 22, height: 34, borderRadius: 7, overflow: 'hidden', marginTop: 6, borderWidth: 1, borderColor: colors.mist },
  empty: { borderStyle: 'dashed', borderColor: colors.plumSoft },
});
