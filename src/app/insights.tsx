import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { useStore } from '@/data/store';
import { GARMENT_INFO } from '@/domain/catalog';
import { wardrobeInsights } from '@/domain/insights';
import type { Garment } from '@/domain/types';
import { today } from '@/features/hooks';
import { GarmentArt } from '@/ui/garment-art';
import { Empty, Row, Screen, Section, Type } from '@/ui/kit';
import { colors, space } from '@/ui/theme';

const euro = (value: number) => `${value.toFixed(2).replace('.', ',')} €`;

export default function InsightsScreen() {
  const garments = useStore((state) => state.garments);
  const wearLog = useStore((state) => state.wearLog);
  const data = useMemo(() => wardrobeInsights(garments, wearLog, today()), [garments, wearLog]);
  if (garments.length === 0) return <Screen title="Come usi l’armadio" back><Empty title="Ancora niente da raccontare" text="Aggiungi capi e segna cosa indossi: qui vedrai cosa usi davvero." /></Screen>;

  const item = (garment: Garment, detail: string) => (
    <Row key={garment.id} title={garment.name} detail={detail} leading={<GarmentArt garment={garment} style={{ width: 40, height: 48 }} />} onPress={() => router.push(`/garment/${garment.id}`)} />
  );
  const largest = data.byType[0]?.count ?? 1;

  return (
    <Screen title="Come usi l’armadio" back>
      <Type>
        {wearLog.length === 0
          ? `Hai ${data.total} capi. Segna ogni giorno cosa indossi per scoprire quali usi davvero.`
          : `Negli ultimi tre mesi hai messo ${Math.round(data.activeShare * 100)} capi su 100.`}
        {data.value > 0 ? ` Il tuo armadio vale ${euro(data.value)}.` : ''}
      </Type>
      <Section title="Cosa possiedi">
        {data.byType.map(({ type, count }) => (
          <View key={type} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, marginBottom: space.s }}>
            <Type variant="small" style={{ width: 120 }}>{GARMENT_INFO[type].plural}</Type>
            <View style={{ flex: 1 }}><View style={{ width: `${(count / largest) * 100}%`, height: 14, borderRadius: 4, backgroundColor: colors.plumSoft }} /></View>
            <Type variant="strong" style={{ width: 32, textAlign: 'right' }}>{count}</Type>
          </View>
        ))}
      </Section>
      {data.mostWorn.length > 0 ? <Section title="I più messi">{data.mostWorn.map(({ garment, count }) => item(garment, count === 1 ? '1 volta' : `${count} volte`))}</Section> : null}
      {data.bestValue.length > 0 ? <Section title="Soldi spesi bene">{data.bestValue.map(({ garment, costPerWear }) => item(garment, `${euro(costPerWear)} per uso`))}</Section> : null}
      {data.forgotten.length > 0 ? <Section title="Dimenticati da tre mesi">{data.forgotten.map((garment) => item(garment, 'Rimettilo in gioco, vendilo o donalo'))}</Section> : null}
    </Screen>
  );
}
