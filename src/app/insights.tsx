import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { useStore } from '@/data/store';
import { GARMENT_INFO } from '@/domain/catalog';
import { wardrobeGaps } from '@/domain/gaps';
import { describeHarmony } from '@/domain/harmony';
import { wardrobeInsights } from '@/domain/insights';
import type { Garment } from '@/domain/types';
import { wardrobeShades } from '@/features/color-ribbon';
import { today } from '@/features/hooks';
import { Card, Pair } from '@/ui/card';
import { HarmonyWheel, Ring } from '@/ui/figures';
import { GarmentArt } from '@/ui/garment-art';
import { Empty, List, Row, Screen, Section, Type } from '@/ui/kit';
import { colors, space } from '@/ui/theme';

const euro = (value: number) => value.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });

export default function InsightsScreen() {
  const garments = useStore((state) => state.garments);
  const wearLog = useStore((state) => state.wearLog);
  const data = useMemo(() => wardrobeInsights(garments, wearLog, today()), [garments, wearLog]);
  const gaps = useMemo(() => wardrobeGaps(garments), [garments]);
  const shades = useMemo(() => wardrobeShades(garments), [garments]);
  if (garments.length === 0) return <Screen title="Come usi l’armadio" back><Empty title="Ancora niente da raccontare" text="Aggiungi capi e segna cosa indossi: qui vedrai cosa usi davvero." /></Screen>;

  const item = (garment: Garment, detail: string) => (
    <Row key={garment.id} title={garment.name} detail={detail} leading={<GarmentArt garment={garment} style={{ width: 44, height: 52 }} />} onPress={() => router.push(`/garment/${garment.id}`)} />
  );
  const largest = data.byType[0]?.count ?? 1;
  const main = [...shades].sort((a, b) => b.count - a.count).slice(0, 8);

  return (
    <Screen title="Come usi l’armadio" back>
      <View style={{ gap: space.m }}>
        <Pair>
          <Card tone="plum" title="Lo usi" detail={wearLog.length === 0 ? 'Segna cosa indossi per scoprirlo' : 'capi messi negli ultimi tre mesi'}>
            <View style={{ alignItems: 'center', marginTop: 'auto', paddingTop: space.l }}><Ring value={data.activeShare} size={116} color={colors.plum} label="Capi messi negli ultimi tre mesi" /></View>
          </Card>
          <Card title="I tuoi colori" detail={`Soprattutto ${main.slice(0, 2).map((shade) => shade.name.toLowerCase()).join(' e ')}`}>
            <View style={{ alignItems: 'center', marginTop: 'auto', paddingTop: space.l }}><HarmonyWheel shape={false} harmony={describeHarmony(main.map((shade) => shade.hex))} size={116} /></View>
          </Card>
        </Pair>
        {data.value > 0 ? <Card tone="brass" title={euro(data.value)} detail="Quanto vale il tuo armadio, dai prezzi che hai inserito" /> : null}
      </View>
      {gaps.length > 0 ? (
        <Section title="Cosa ti manca davvero">
          <View style={{ gap: space.m }}>
            {gaps.map((gap) => (
              <Card key={gap.id} title={gap.title} detail={gap.reason}
                aside={gap.color ? <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: gap.color, borderWidth: 1, borderColor: colors.mist }} /> : null}>
                <Type variant="label" color={colors.petrolDark} style={{ marginTop: space.m }}>{gap.unlocks === 1 ? '1 outfit in più' : `${gap.unlocks} outfit in più`}</Type>
              </Card>
            ))}
          </View>
        </Section>
      ) : null}
      <Section title="Cosa possiedi">
        <Card>
          {data.byType.map(({ type, count }) => (
            <View key={type} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: 6 }}>
              <Type variant="small" numberOfLines={1} style={{ width: 104 }}>{GARMENT_INFO[type].plural}</Type>
              <View style={{ flex: 1 }}><View style={{ width: `${(count / largest) * 100}%`, height: 12, borderRadius: 6, backgroundColor: colors.plumSoft }} /></View>
              <Type variant="strong" style={{ minWidth: 28, textAlign: 'right' }}>{count}</Type>
            </View>
          ))}
        </Card>
      </Section>
      {data.mostWorn.length > 0 ? <Section title="I più messi"><List>{data.mostWorn.map(({ garment, count }) => item(garment, count === 1 ? '1 volta' : `${count} volte`))}</List></Section> : null}
      {data.bestValue.length > 0 ? <Section title="Soldi spesi bene"><List>{data.bestValue.map(({ garment, costPerWear }) => item(garment, `${euro(costPerWear)} per uso`))}</List></Section> : null}
      {data.forgotten.length > 0 ? <Section title="Dimenticati da tre mesi"><List>{data.forgotten.map((garment) => item(garment, 'Rimettilo in gioco, vendilo o donalo'))}</List></Section> : null}
    </Screen>
  );
}
