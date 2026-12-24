import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import { useStore } from '@/data/store';
import { FORMALITY_LABELS, GARMENT_INFO, SEASON_LABELS, STATUS_LABELS, WARMTH_LABELS } from '@/domain/catalog';
import { colorName } from '@/domain/color';
import { formatDay } from '@/domain/dates';
import { describeHarmony, suggestColors } from '@/domain/harmony';
import { GARMENT_STATUSES, type Garment } from '@/domain/types';
import { FurnitureView } from '@/features/furniture-view';
import { GarmentForm } from '@/features/garment-form';
import { GarmentTile } from '@/features/garment-tile';
import { placeName, useLocator } from '@/features/hooks';
import { Card } from '@/ui/card';
import { attempt, confirm } from '@/ui/dialogs';
import { GarmentArt } from '@/ui/garment-art';
import { Button, Empty, goBack, IconButton, Options, Screen, Section, Type } from '@/ui/kit';
import { Stage } from '@/ui/stage';
import { colors, MAX_WIDTH, space } from '@/ui/theme';

export default function GarmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { garments, slots, wearLog, outfits, putGarment, removeGarment, assignSlots } = useStore();
  const garment = garments.find((item) => item.id === id);
  const locate = useLocator();
  const { width } = useWindowDimensions();
  const [draft, setDraft] = useState<Garment | null>(null);
  const [moving, setMoving] = useState(false);

  if (!garment) {
    return <Screen title="Capo" back><Empty title="Questo capo non c’è più" text="Potresti averlo eliminato da un’altra schermata." /></Screen>;
  }

  if (draft) {
    return (
      <Screen
        title="Modifica capo"
        inner
        footer={(
          <>
            <Button label="Salva modifiche" icon="check" onPress={() => putGarment(draft).then(() => setDraft(null))} />
            <Button kind="quiet" label="Annulla" onPress={() => setDraft(null)} />
          </>
        )}
      >
        <GarmentForm value={draft} onChange={setDraft} />
      </Screen>
    );
  }

  const location = locate(garment);
  const worn = wearLog.filter((entry) => entry.garmentIds.includes(garment.id));
  const used = outfits.filter((outfit) => outfit.garmentIds.includes(garment.id)).length;
  const partners = matching(garment, garments);
  const facts: [string, string][] = [
    ['Colore', colorName(garment.color)],
    ['Stagioni', garment.seasons.length === 4 ? 'Tutto l’anno' : garment.seasons.map((season) => SEASON_LABELS[season]).join(', ') || 'Non indicate'],
    ['Calore', WARMTH_LABELS[garment.warmth - 1]],
    ['Stile', FORMALITY_LABELS[garment.formality - 1]],
    ['Marca', garment.brand], ['Taglia', garment.size], ['Tessuto', garment.fabric],
    ['Indossato', worn.length === 0 ? 'Mai' : `${worn.length} ${worn.length === 1 ? 'volta' : 'volte'}, l’ultima ${formatDay(worn[0].date).toLowerCase()}`],
    ['Costo per uso', garment.price && worn.length ? `${(garment.price / worn.length).toFixed(2).replace('.', ',')} €` : ''],
    ['Note', garment.notes],
  ];

  const remove = async () => {
    const message = used > 0 ? `Elimino anche ${used === 1 ? 'l’outfit che lo contiene' : `i ${used} outfit che lo contengono`}. Non si può annullare.` : 'Non si può annullare.';
    if (!(await confirm(`Elimina ${garment.name}`, message, 'Elimina'))) return;
    goBack();
    await removeGarment(garment.id);
  };

  return (
    <Screen
      title={garment.name}
      back
      action={<IconButton icon="heart" active={garment.favorite} label={garment.favorite ? 'Togli dai preferiti' : 'Aggiungi ai preferiti'} onPress={() => putGarment({ ...garment, favorite: !garment.favorite })} />}
    >
      <Stage shades={[garment.color]} height={360}>
        <GarmentArt garment={garment} style={{ width: '100%', height: '100%' }} />
      </Stage>
      <View style={{ flexDirection: 'row', gap: space.s, marginTop: space.m }}>
        <Button style={{ flex: 1.618 }} label="Crea un outfit" icon="outfit" onPress={() => router.push(`/outfit/new?include=${garment.id}`)} />
        <Button style={{ flex: 1 }} kind="secondary" label="Modifica" onPress={() => setDraft(garment)} />
      </View>

      <Section title="Dove si trova" action={slots.length > 0 ? <Button kind="quiet" label={moving ? 'Fatto' : 'Sposta'} onPress={() => setMoving(!moving)} /> : null}>
        {location ? (
          <Card tone="petrol" title={location.slot.label} detail={placeName(location)}>
            <View style={{ height: space.l }} />
            <FurnitureView
              furniture={location.furniture}
              slots={slots.filter((slot) => slot.furnitureId === location.furniture.id)}
              highlighted={[location.slot.id]}
              showLabels={false}
              height={300}
              maxWidth={Math.min(width, MAX_WIDTH) - space.l * 4}
            />
          </Card>
        ) : slots.length === 0 ? (
          <Card tone="petrol" title="Fotografa il primo armadio" detail="Così Armadia può dirti dove metterlo" onPress={() => router.push('/furniture/new')} />
        ) : !moving ? (
          <Card tone="petrol" title="Trova un posto" detail="Armadia sceglie quello più adatto" onPress={() => router.push('/organize')} />
        ) : null}
        {moving ? (
          <View style={{ marginTop: space.l }}>
            <SlotChooser garment={garment} onChoose={(slotId) => { attempt(assignSlots([{ garmentId: garment.id, slotId }])); setMoving(false); }} />
          </View>
        ) : null}
      </Section>

      {partners.length > 0 ? (
        <Section title="Sta bene con">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, marginBottom: space.m }}>
            {suggestColors([garment.color], 4).map((hex) => (
              <View key={hex} style={{ alignItems: 'center', flex: 1 }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: hex, borderWidth: 3, borderColor: colors.paper }} />
                <Type variant="small" numberOfLines={1} style={{ fontSize: 12, marginTop: 4 }}>{colorName(hex).toLowerCase()}</Type>
              </View>
            ))}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.l }} contentContainerStyle={{ paddingHorizontal: space.l - 6 }}>
            {partners.map((other) => <GarmentTile key={other.id} garment={other} width={124} onPress={() => router.push(`/outfit/new?ids=${garment.id},${other.id}`)} />)}
          </ScrollView>
        </Section>
      ) : null}

      <Section title="Stato">
        <Options label="Cambialo quando lo lavi o lo presti" value={garment.status} onChange={(status) => attempt(putGarment({ ...garment, status }))}
          options={GARMENT_STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] }))} />
      </Section>

      <Section title="Dettagli">
        <Card>
          {facts.filter(([, value]) => value).map(([label, value]) => (
            <View key={label} style={{ flexDirection: 'row', paddingVertical: 7, gap: space.m }}>
              <Type variant="small" style={{ width: 104, lineHeight: 24 }}>{label}</Type>
              <Type style={{ flex: 1 }}>{value}</Type>
            </View>
          ))}
        </Card>
      </Section>

      <View style={{ marginTop: space.xl, gap: space.s }}>
        <Button kind="danger" label="Elimina capo" icon="trash" onPress={() => remove()} />
      </View>
    </Screen>
  );
}

/** Clothes from other layers whose colour suits this one best, one per type first. */
function matching(garment: Garment, all: Garment[]): Garment[] {
  const { layer } = GARMENT_INFO[garment.type];
  if (layer === 'private') return [];
  return all
    .filter((other) => other.id !== garment.id && other.status === 'available' && ![layer, 'private'].includes(GARMENT_INFO[other.type].layer))
    .map((other) => ({ other, score: describeHarmony([garment.color, other.color]).score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ other }) => other);
}

function SlotChooser({ garment, onChoose }: { garment: Garment; onChoose: (slotId: string | null) => void }) {
  const { furniture, slots } = useStore();
  return (
    <>
      {furniture.map((item) => (
        <Options key={item.id} label={item.name} value={garment.slotId ?? ''} onChange={onChoose}
          options={slots.filter((slot) => slot.furnitureId === item.id).map((slot) => ({ value: slot.id, label: slot.label }))} />
      ))}
      {garment.slotId ? <Button kind="quiet" label="Togli dal suo posto" onPress={() => onChoose(null)} /> : null}
    </>
  );
}
