import { router } from 'expo-router';
import { useState } from 'react';

import { useStore } from '@/data/store';
import { addDays, formatDay, seasonOf } from '@/domain/dates';
import { OCCASIONS } from '@/domain/outfits';
import { planTrip, type PackingList } from '@/domain/packing';
import { placeName, today, useLocator } from '@/features/hooks';
import { fetchTripWeather } from '@/features/trip-weather';
import { searchCities } from '@/data/weather';
import { GarmentArt } from '@/ui/garment-art';
import { Icon } from '@/ui/icon';
import { Button, Empty, Input, List, Notice, Options, Row, Screen, Section, Type } from '@/ui/kit';
import { colors, space } from '@/ui/theme';

export default function TripScreen() {
  const { garments, wearLog } = useStore();
  const locate = useLocator();
  const [destination, setDestination] = useState('');
  const [offset, setOffset] = useState(1);
  const [days, setDays] = useState(3);
  const [occasionId, setOccasionId] = useState(OCCASIONS[0].id);
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<PackingList | null>(null);
  const [weatherNote, setWeatherNote] = useState('');
  const [packed, setPacked] = useState<string[]>([]);

  const prepare = async () => {
    setBusy(true);
    const startDay = addDays(today(), offset);
    let temperature: number | null = null;
    let rain = false;
    let note = 'Uso le temperature tipiche della stagione.';
    try {
      const [city] = destination.trim() ? await searchCities(destination.trim()) : [];
      const weather = city ? await fetchTripWeather(city, startDay, days) : null;
      if (city && weather) {
        ({ temperature, rain } = weather);
        note = `${city.name}, ${city.region}: circa ${Math.round(temperature)}° percepiti${rain ? ', con pioggia' : ''}.`;
      }
    } catch {
      note = 'Meteo non raggiungibile: uso le temperature tipiche della stagione.';
    }
    setWeatherNote(note);
    setList(planTrip({
      garments, wearLog, startDay, days, season: seasonOf(startDay), temperature, rain,
      occasion: OCCASIONS.find((item) => item.id === occasionId) ?? OCCASIONS[0],
    }));
    setPacked([]);
    setBusy(false);
  };

  const toggle = (key: string) => setPacked(packed.includes(key) ? packed.filter((item) => item !== key) : [...packed, key]);
  const mark = (key: string) => <Icon name="check" color={packed.includes(key) ? colors.moss : colors.mist} />;

  if (list) {
    const total = list.garmentIds.length + list.essentials.length;
    const byId = new Map(garments.map((garment) => [garment.id, garment]));
    return (
      <Screen title="Valigia" subtitle={`${packed.length} cose su ${total} dentro`} back footer={<Button kind="secondary" label="Cambia viaggio" onPress={() => setList(null)} />}>
        <Notice>{weatherNote}</Notice>
        {list.outfits.length === 0 ? <Empty title="Non bastano i capi disponibili" text="Per ogni giorno servono almeno un sopra, un sotto e delle scarpe puliti." /> : (
          <>
            <Section title="Capi da portare">
              <List>{list.garmentIds.map((id) => {
                const garment = byId.get(id);
                if (!garment) return null;
                const location = locate(garment);
                return <Row key={id} title={garment.name} detail={location ? `${location.slot.label}, ${placeName(location)}` : 'Senza posto'} leading={<GarmentArt garment={garment} style={{ width: 40, height: 48 }} />} trailing={mark(id)} onPress={() => toggle(id)} />;
              })}</List>
            </Section>
            <Section title="Non dimenticare">
              <List>{list.essentials.map((item) => <Row key={item} title={item} trailing={mark(item)} onPress={() => toggle(item)} />)}</List>
            </Section>
            <Section title="Un outfit al giorno">
              <List>{list.outfits.map((ids, index) => {
                const name = formatDay(addDays(today(), offset + index));
                return <Row key={name} title={name} detail={ids.map((id) => byId.get(id)?.name).filter(Boolean).join(', ')} onPress={() => router.push({ pathname: '/outfit/new', params: { ids: ids.join(','), name } })} />;
              })}</List>
            </Section>
          </>
        )}
      </Screen>
    );
  }

  return (
    <Screen title="Prepara la valigia" back footer={<Button label="Prepara" icon="suitcase" busy={busy} onPress={() => prepare()} />}>
      <Input label="Destinazione" value={destination} onChangeText={setDestination} placeholder="Lisbona" />
      <Options label="Quando parti" value={offset} onChange={setOffset} options={[0, 1, 2, 3, 4, 5, 6, 7, 10].map((value) => ({ value, label: value === 0 ? 'Oggi' : value === 1 ? 'Domani' : `Tra ${value} giorni` }))} />
      <Options label="Quanti giorni" value={days} onChange={setDays} options={[1, 2, 3, 4, 5, 7, 10].map((value) => ({ value, label: String(value) }))} />
      <Options label="Che viaggio è" value={occasionId} onChange={setOccasionId} options={OCCASIONS.map((item) => ({ value: item.id, label: item.label }))} />
      <Type variant="small" style={{ marginTop: space.s }}>Le previsioni coprono i prossimi 14 giorni.</Type>
    </Screen>
  );
}
