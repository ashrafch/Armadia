import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useStore } from '@/data/store';
import { addDays, formatDay, weekdayShort } from '@/domain/dates';
import { useToday, useForecast } from '@/features/hooks';
import { OutfitTile } from '@/features/outfit-tile';
import { Card } from '@/ui/card';
import { Palette } from '@/ui/figures';
import { attempt } from '@/ui/dialogs';
import { Button, Empty, IconButton, List, Notice, Row, Screen, Segments, Type } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';

export default function LooksScreen() {
  const { outfits, plans, wearLog, garments, planDay } = useStore();
  /** Set when the user came here to choose what to wear on that day. */
  const { day: target } = useLocalSearchParams<{ day?: string }>();
  const [view, setView] = useState<'saved' | 'calendar'>('saved');
  const { days: forecast } = useForecast();
  const day = useToday();
  const sorted = [...outfits].sort((a, b) => Number(b.favorite) - Number(a.favorite));
  const picking = target && /^\d{4}-\d{2}-\d{2}$/.test(target) ? target : null;
  const stopPicking = () => router.setParams({ day: undefined });

  const choose = async (outfitId: string) => {
    if (!picking) return router.push(`/outfit/${outfitId}`);
    await planDay(picking, outfitId);
    stopPicking();
    setView('calendar');
  };

  return (
    <Screen title="Outfit" subtitle={outfits.length === 1 ? '1 salvato' : `${outfits.length} salvati`} action={<IconButton icon="plus" label="Crea un outfit" onPress={() => router.push('/outfit/new')} />}>
      {picking ? (
        <Card tone="plum" title={`Per ${formatDay(picking).toLowerCase()}`} detail={outfits.length > 0 ? 'Tocca l’outfit che vuoi mettere' : 'Prima crea un outfit'} style={{ marginBottom: space.l }}
          aside={<IconButton icon="close" label="Annulla la scelta" onPress={stopPicking} />} />
      ) : (
        <Segments value={view} onChange={setView} options={[{ value: 'saved', label: 'Salvati' }, { value: 'calendar', label: 'Calendario' }]} />
      )}
      {picking || view === 'saved' ? (
        outfits.length === 0 ? (
          <Empty title="Nessun outfit salvato" text="Componine uno con i tuoi capi e guardalo sul modello.">
            <Button label="Crea un outfit" icon="plus" onPress={() => router.push('/outfit/new')} />
          </Empty>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -6 }}>
            {sorted.map((outfit) => <OutfitTile key={outfit.id} outfit={outfit} onPress={() => attempt(choose(outfit.id))} />)}
          </View>
        )
      ) : (
        <>
          {outfits.length === 0 ? <Notice>Salva un outfit e potrai metterlo in calendario.</Notice> : null}
          <List>
            {Array.from({ length: 21 }, (_, index) => addDays(day, index - 7)).flatMap((date) => {
              const planned = outfits.find((outfit) => outfit.id === plans.find((plan) => plan.date === date)?.outfitId);
              const entry = wearLog.find((item) => item.date === date);
              if (date < day && !entry) return [];
              const worn = entry ? outfits.find((outfit) => outfit.id === entry.outfitId) : undefined;
              const shown = worn ?? (entry ? undefined : planned);
              const ids = entry?.garmentIds ?? planned?.garmentIds ?? [];
              const shades = ids.flatMap((id) => garments.find((garment) => garment.id === id)?.color ?? []);
              const weather = forecast.find((item) => item.date === date);
              const title = entry ? worn?.name ?? (ids.length === 1 ? '1 capo' : `${ids.length} capi`) : planned?.name ?? 'Scegli cosa mettere';
              const detail = [entry ? 'Indossato' : null, weather ? `${Math.round(weather.min)}°/${Math.round(weather.max)}°${weather.rain ? ', pioggia' : ''}` : null].filter(Boolean).join(', ');
              const open = shown ? () => router.push(`/outfit/${shown.id}`) : !entry ? () => { router.setParams({ day: date }); } : undefined;
              return [(
                <Row
                  key={date} title={title} detail={detail || undefined} onPress={open}
                  leading={(
                    <View style={[styles.date, date === day && { backgroundColor: colors.plum }]}>
                      <Type variant="label" maxFontSizeMultiplier={1.1} color={date === day ? colors.plumLight : colors.textSoft} style={{ fontSize: 12, lineHeight: 15 }}>{weekdayShort(date)}</Type>
                      <Type variant="strong" maxFontSizeMultiplier={1.1} color={date === day ? colors.paper : colors.text}>{Number(date.slice(8))}</Type>
                    </View>
                  )}
                  trailing={shades.length > 0 ? <Palette hexes={shades.slice(0, 5)} /> : undefined}
                />
              )];
            })}
          </List>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  date: { width: 48, height: 52, borderRadius: radius.s, backgroundColor: colors.cotton, alignItems: 'center', justifyContent: 'center' },
});
