import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AiError, askStylist, useAiReady, type StylistAnswer } from '@/ai/client';
import { useStore } from '@/data/store';
import { GARMENT_INFO } from '@/domain/catalog';
import { formatDay } from '@/domain/dates';
import { today, useForecast, useToday } from '@/features/hooks';
import { Card } from '@/ui/card';
import { Palette } from '@/ui/figures';
import { GarmentArt } from '@/ui/garment-art';
import { Button, Chip, ChipRow, Empty, Input, Notice, Screen, Type } from '@/ui/kit';
import { space } from '@/ui/theme';
import { stageTone } from '@/ui/tone';

const IDEAS = ['Colloquio di lavoro', 'Matrimonio di pomeriggio', 'Primo appuntamento', 'Weekend in montagna'];

export default function StylistScreen() {
  const garments = useStore((state) => state.garments);
  const date = useToday();
  const weather = useForecast().days.find((day) => day.date === date);
  const ready = useAiReady();
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<StylistAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!ready) {
    return (
      <Screen title="Stylist" back>
        <Empty title="Lo stylist usa l’AI" text="Collega un server Armadia per chiedere consigli a parole tue. Gli outfit di Oggi funzionano anche senza.">
          <Button label="Collega le funzioni AI" onPress={() => router.push('/ai')} />
        </Empty>
      </Screen>
    );
  }

  const ask = async () => {
    setBusy(true);
    setError(null);
    try {
      const context = [formatDay(today()), weather ? `${Math.round(weather.min)}°/${Math.round(weather.max)}° percepiti${weather.rain ? ', pioggia' : ''}` : ''].filter(Boolean).join(', ');
      const usable = garments.filter((garment) => garment.status === 'available' && GARMENT_INFO[garment.type].layer !== 'private');
      setAnswer(await askStylist(question.trim(), usable, context));
    } catch (reason) {
      setError(reason instanceof AiError ? reason.message : 'Lo stylist non ha risposto. Riprova.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Stylist" back footer={<Button label="Chiedi" icon="sparkle" busy={busy} disabled={question.trim().length < 3} onPress={() => ask()} />}>
      <Input label="Per cosa ti vesti?" value={question} onChangeText={setQuestion} multiline placeholder="Cena con i colleghi, vorrei usare il blazer blu" />
      <ChipRow>{IDEAS.map((idea) => <Chip key={idea} label={idea} onPress={() => setQuestion(idea)} />)}</ChipRow>
      <View style={{ height: space.l }} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {answer ? <Card tone="plum"><Type>{answer.message}</Type></Card> : null}
      <View style={{ gap: space.m, marginTop: space.m }}>
        {answer?.outfits.map((outfit) => {
          const worn = outfit.garmentIds.flatMap((id) => garments.find((garment) => garment.id === id) ?? []);
          return (
            <Card key={outfit.title} title={outfit.title} aside={<Palette hexes={worn.map((garment) => garment.color)} />} background={stageTone(worn.map((garment) => garment.color)).wash}>
              <View style={{ flexDirection: 'row', gap: space.m, marginVertical: space.l }}>
                {worn.map((garment) => <GarmentArt key={garment.id} garment={garment} style={{ flex: 1, height: 116 }} />)}
              </View>
              <Type>{outfit.why}</Type>
              <Button label="Provalo" icon="person" style={{ marginTop: space.l }} onPress={() => router.push({ pathname: '/outfit/new', params: { ids: outfit.garmentIds.join(','), name: outfit.title } })} />
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}
