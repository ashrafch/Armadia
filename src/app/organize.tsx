import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { useStore } from '@/data/store';
import { addDays, seasonOf } from '@/domain/dates';
import { wearCounts } from '@/domain/insights';
import { planStorage, type StoragePlan } from '@/domain/storage';
import { Card } from '@/ui/card';
import { FurnitureView } from '@/features/furniture-view';
import { GarmentTile } from '@/features/garment-tile';
import { today } from '@/features/hooks';
import { Button, Empty, goBack, List, Notice, Options, Row, Screen, Section, Type } from '@/ui/kit';
import { colors, MAX_WIDTH, space } from '@/ui/theme';

/** First the proposal, then one compartment at a time while the user puts clothes away. */
export default function OrganizeScreen() {
  const { garments, furniture, slots, wearLog, assignSlots } = useStore();
  const { width } = useWindowDimensions();
  const placed = garments.some((garment) => garment.slotId);
  const [keepPlaced, setKeepPlaced] = useState(placed);
  const [running, setRunning] = useState<StoragePlan | null>(null);
  const [step, setStep] = useState(0);

  const plan = useMemo(() => {
    const day = today();
    return planStorage({
      garments: garments.filter((garment) => garment.status !== 'lent'), furniture, slots, season: seasonOf(day),
      wearCounts: wearCounts(wearLog, addDays(day, -90)), keepPlaced,
    });
  }, [garments, furniture, slots, wearLog, keepPlaced]);

  if (slots.length === 0 || garments.length === 0) {
    return (
      <Screen title="Organizza" back>
        <Empty title={slots.length === 0 ? 'Serve almeno un mobile' : 'Servono dei capi'} text={slots.length === 0 ? 'Fotografa un armadio o una cassettiera, poi Armadia distribuisce i capi.' : 'Aggiungi i vestiti da sistemare, poi Armadia li distribuisce.'}>
          <Button label={slots.length === 0 ? 'Aggiungi un mobile' : 'Aggiungi un capo'} icon="plus" onPress={() => router.replace(slots.length === 0 ? '/furniture/new' : '/garment/new')} />
        </Empty>
      </Screen>
    );
  }

  const byId = new Map(garments.map((garment) => [garment.id, garment]));
  const stage = Math.min(width, MAX_WIDTH) - space.l * 2;
  // Only what actually moves is worth the user's time.
  const moves = (source: StoragePlan) => source.groups
    .map((group) => ({ ...group, garmentIds: group.garmentIds.filter((id) => byId.get(id)?.slotId !== group.slotId) }))
    .filter((group) => group.garmentIds.length > 0);

  if (running) {
    const groups = running.groups;
    const group = groups[step];
    if (!group) {
      return (
        <Screen inner title="Tutto a posto" footer={<Button label="Fine" icon="check" onPress={goBack} />}>
          <Type color={colors.textSoft}>Da ora ogni outfit ti dice in quale scomparto trovare i capi. Se ne sposti uno, aggiornalo dalla sua scheda.</Type>
        </Screen>
      );
    }
    const slot = slots.find((item) => item.id === group.slotId);
    const item = furniture.find((other) => other.id === group.furnitureId);
    if (!slot || !item) return null;
    const done = async () => {
      await assignSlots(group.garmentIds.map((garmentId) => ({ garmentId, slotId: slot.id })));
      setStep(step + 1);
    };
    return (
      <Screen
        inner
        title={slot.label}
        subtitle={`${item.name}, passaggio ${step + 1} di ${groups.length}`}
        footer={(
          <>
            <Button label="Fatto, sono dentro" icon="check" onPress={() => done()} />
            <View style={{ flexDirection: 'row' }}>
              <Button style={{ flex: 1 }} kind="quiet" label="Salta" onPress={() => setStep(step + 1)} />
              <Button style={{ flex: 1 }} kind="quiet" label="Interrompi" onPress={() => setRunning(null)} />
            </View>
          </>
        )}
      >
        <FurnitureView furniture={item} slots={slots.filter((other) => other.furnitureId === item.id)} highlighted={[slot.id]} showLabels={false} height={260} maxWidth={stage} />
        <Section title={group.garmentIds.length === 1 ? 'Metti dentro 1 capo' : `Metti dentro ${group.garmentIds.length} capi, in quest’ordine`}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -6 }}>
            {group.garmentIds.map((id, index) => {
              const garment = byId.get(id);
              return garment ? <GarmentTile key={id} garment={garment} caption={`${index + 1}º`} width="33.33%" onPress={() => router.push(`/garment/${id}`)} /> : null;
            })}
          </View>
        </Section>
        <Section title="Come fare">
          <Card tone="petrol">{group.instructions.map((tip, index) => <Type key={tip} style={{ marginTop: index > 0 ? space.m : 0 }}>{tip}</Type>)}</Card>
        </Section>
      </Screen>
    );
  }

  const groups = moves(plan);
  const count = groups.reduce((sum, group) => sum + group.garmentIds.length, 0);
  return (
    <Screen
      title="Organizza"
      subtitle="Tiene conto di stagione, uso, peso e spazio"
      back
      footer={count > 0 ? <Button label={count === 1 ? 'Inizia a sistemare 1 capo' : `Inizia a sistemare ${count} capi`} onPress={() => { setStep(0); setRunning({ ...plan, groups }); }} /> : undefined}
    >
      {placed ? (
        <Options label="Cosa sistemare" value={keepPlaced ? 'new' : 'all'} onChange={(value) => setKeepPlaced(value === 'new')}
          options={[{ value: 'new', label: 'Solo i capi senza posto' }, { value: 'all', label: 'Rifai tutto l’armadio' }]} />
      ) : null}
      {count === 0 && plan.unplaced.length === 0 ? <Notice tone="success">Ogni capo è già nel posto giusto.</Notice> : null}
      {groups.map((group) => {
        const slot = slots.find((item) => item.id === group.slotId);
        const item = furniture.find((other) => other.id === group.furnitureId);
        return (
          <Section key={group.slotId} title={slot?.label ?? ''} action={<Type variant="small">{item?.name}</Type>}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -6 }}>
              {group.garmentIds.map((id) => {
                const garment = byId.get(id);
                return garment ? <GarmentTile key={id} garment={garment} width="33.33%" onPress={() => router.push(`/garment/${id}`)} /> : null;
              })}
            </View>
          </Section>
        );
      })}
      {plan.unplaced.length > 0 ? (
        <Section title="Restano fuori">
          <List>{plan.unplaced.map(({ garmentId, reason }) => <Row key={garmentId} title={byId.get(garmentId)?.name ?? ''} detail={reason} onPress={() => router.push(`/garment/${garmentId}`)} />)}</List>
          <Button kind="secondary" label="Aggiungi un mobile" icon="plus" onPress={() => router.push('/furniture/new')} style={{ marginTop: space.l }} />
        </Section>
      ) : null}
    </Screen>
  );
}
