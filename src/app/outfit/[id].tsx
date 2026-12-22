import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { AiError, tryOn, useAiReady } from '@/ai/client';
import { useStore } from '@/data/store';
import { GARMENT_INFO } from '@/domain/catalog';
import { addDays, formatDay, weekdayShort } from '@/domain/dates';
import { placeName, today, useGarments, useLocator } from '@/features/hooks';
import { deleteImage, imageUri, storeUri } from '@/imaging/files';
import { confirm } from '@/ui/dialogs';
import { DressedModel } from '@/ui/dressed-model';
import { GarmentArt } from '@/ui/garment-art';
import { Button, Chip, ChipRow, Empty, goBack, IconButton, Notice, Row, Screen, Section } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';

const NONE: string[] = [];

export default function OutfitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { outfits, plans, settings, wearLog, putOutfit, removeOutfit, planDay, wear } = useStore();
  const outfit = outfits.find((item) => item.id === id);
  const garments = useGarments(outfit?.garmentIds ?? NONE);
  const locate = useLocator();
  const aiReady = useAiReady();
  const { height } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRender, setShowRender] = useState(true);
  if (!outfit) return <Screen title="Outfit" back><Empty title="Questo outfit non c’è più" text="Si elimina da solo quando togli uno dei suoi capi." /></Screen>;

  const day = today();
  const stage = Math.max(360, Math.min(560, height * 0.58));
  const worn = wearLog.some((entry) => entry.date === day && entry.outfitId === outfit.id);
  // Sleepwear, underwear and swimwear never reach the image generator.
  const wearable = garments.filter((garment) => garment.image && GARMENT_INFO[garment.type].layer !== 'private');

  const render = async () => {
    if (!settings.body) return;
    setBusy(true);
    setError(null);
    try {
      const image = await storeUri(await tryOn(settings.body.image, wearable), 'png');
      deleteImage(outfit.renderImage);
      await putOutfit({ ...outfit, renderImage: image });
      setShowRender(true);
    } catch (reason) {
      setError(reason instanceof AiError ? reason.message : 'La prova realistica non è riuscita. Riprova.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!(await confirm(`Elimina ${outfit.name}`, 'I capi restano nell’armadio.', 'Elimina'))) return;
    goBack();
    await removeOutfit(outfit.id);
  };

  return (
    <Screen
      title={outfit.name}
      back
      action={<IconButton icon="heart" active={outfit.favorite} label={outfit.favorite ? 'Togli dai preferiti' : 'Aggiungi ai preferiti'} onPress={() => putOutfit({ ...outfit, favorite: !outfit.favorite })} />}
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      <View style={{ alignItems: 'center', backgroundColor: colors.paper, borderRadius: radius.l, paddingVertical: space.l, overflow: 'hidden' }}>
        {outfit.renderImage && showRender
          ? <Image source={{ uri: imageUri(outfit.renderImage) }} style={{ width: '100%', height: stage }} contentFit="contain" accessibilityLabel="Prova realistica dell’outfit" />
          : <DressedModel body={settings.body} garments={garments} height={stage} />}
      </View>
      <View style={{ gap: space.s, marginTop: space.l }}>
        {outfit.renderImage ? <Button kind="quiet" label={showRender ? 'Mostra i capi sovrapposti' : 'Mostra la prova realistica'} onPress={() => setShowRender(!showRender)} /> : null}
        {!settings.body ? <Button kind="secondary" icon="person" label="Provalo sulla tua foto" onPress={() => router.push('/body')} /> : null}
        {settings.body && aiReady && wearable.length > 0 ? <Button kind="secondary" icon="sparkle" busy={busy} label={busy ? 'Ti sto vestendo, serve circa un minuto' : 'Prova realistica'} onPress={() => render()} /> : null}
        <Button icon="check" label={worn ? 'Indossato oggi' : 'Lo indosso oggi'} disabled={worn} onPress={() => wear(day, outfit.garmentIds, outfit.id)} />
      </View>

      <Section title="Dove trovare i capi">
        {garments.map((garment) => {
          const location = locate(garment);
          return (
            <Row key={garment.id} title={garment.name} detail={location ? `${location.slot.label}, ${placeName(location)}` : 'Senza posto'}
              leading={<GarmentArt garment={garment} style={{ width: 44, height: 52 }} />} onPress={() => router.push(`/garment/${garment.id}`)} />
          );
        })}
      </Section>

      <Section title="Mettilo in calendario">
        <ChipRow>
          {Array.from({ length: 14 }, (_, offset) => addDays(day, offset)).map((date) => {
            const planned = plans.find((plan) => plan.date === date)?.outfitId === outfit.id;
            const label = date === day ? 'Oggi' : `${weekdayShort(date)} ${Number(date.slice(8))}`;
            return <Chip key={date} label={label} selected={planned} onPress={() => planDay(date, planned ? null : outfit.id)} />;
          })}
        </ChipRow>
        {plans.filter((plan) => plan.outfitId === outfit.id && plan.date >= day).map((plan) => <Row key={plan.date} title={formatDay(plan.date)} />)}
      </Section>

      <View style={{ marginTop: space.xl, gap: space.s }}>
        <Button kind="secondary" label="Modifica" icon="edit" onPress={() => router.push(`/outfit/new?id=${outfit.id}`)} />
        <Button kind="danger" label="Elimina outfit" icon="trash" onPress={() => remove()} />
      </View>
    </Screen>
  );
}
