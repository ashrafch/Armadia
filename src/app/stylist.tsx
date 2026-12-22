import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AiError, askStylist, useAiReady, type StylistAnswer } from '@/ai/client';
import { useStore } from '@/data/store';
import { GARMENT_INFO } from '@/domain/catalog';
import { formatDay } from '@/domain/dates';
import { today, useForecast } from '@/features/hooks';
import { GarmentArt } from '@/ui/garment-art';
import { Button, Chip, ChipRow, Empty, Input, Notice, Screen, Section, Type } from '@/ui/kit';
import { colors, space } from '@/ui/theme';

const IDEAS = ['Colloquio di lavoro', 'Matrimonio di pomeriggio', 'Primo appuntamento', 'Weekend in montagna'];

export default function StylistScreen() {
  const garments = useStore((state) => state.garments);
  const weather = useForecast().days.find((day) => day.date === today());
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
      {answer ? <Type>{answer.message}</Type> : null}
      {answer?.outfits.map((outfit) => (
        <Section key={outfit.title} title={outfit.title}>
          <View style={{ flexDirection: 'row', gap: space.m, marginBottom: space.m }}>
            {outfit.garmentIds.map((id) => garments.find((garment) => garment.id === id)).map((garment) => garment ? <GarmentArt key={garment.id} garment={garment} style={{ flex: 1, height: 110 }} /> : null)}
          </View>
          <Type color={colors.textSoft}>{outfit.why}</Type>
          <Button kind="secondary" label="Provalo" icon="person" style={{ marginTop: space.m }} onPress={() => router.push({ pathname: '/outfit/new', params: { ids: outfit.garmentIds.join(','), name: outfit.title } })} />
        </Section>
      ))}
    </Screen>
  );
}
