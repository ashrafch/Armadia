import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { newId, useStore } from '@/data/store';
import { seasonOf } from '@/domain/dates';
import { OCCASIONS, suggestOutfits } from '@/domain/outfits';
import { today, useForecast, useToday } from '@/features/hooks';
import { OutfitStudio } from '@/features/outfit-studio';
import { Button, goBack, Input, Screen } from '@/ui/kit';

export default function OutfitEditorScreen() {
  /** `id` edits an outfit, `include` starts from one garment, `ids` from a ready combination. */
  const params = useLocalSearchParams<{ id?: string; include?: string; ids?: string; name?: string }>();
  const { outfits, garments, wearLog, putOutfit } = useStore();
  const existing = outfits.find((outfit) => outfit.id === params.id);
  const date = useToday();
  const weather = useForecast().days.find((day) => day.date === date);
  const [selected, setSelected] = useState<string[]>(existing?.garmentIds ?? params.ids?.split(',') ?? (params.include ? [params.include] : []));
  const [name, setName] = useState(existing?.name ?? params.name ?? '');
  const [round, setRound] = useState(0);

  const complete = () => {
    const include = params.include && selected.includes(params.include) ? [params.include] : [];
    const ideas = suggestOutfits({
      garments, wearLog, today: today(), season: seasonOf(today()), temperature: weather?.temperature ?? null,
      rain: weather?.rain ?? false, occasion: OCCASIONS[0], include, limit: 8,
    });
    if (ideas.length > 0) setSelected(ideas[round % ideas.length].garmentIds);
    setRound(round + 1);
  };

  const save = async () => {
    const outfit = {
      id: existing?.id ?? newId(), name: name.trim() || `Outfit ${outfits.length + 1}`, garmentIds: selected,
      favorite: existing?.favorite ?? false,
      // The picture no longer matches once the garments change.
      renderImage: existing && existing.garmentIds.join() === selected.join() ? existing.renderImage : null,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    await putOutfit(outfit);
    if (existing) goBack();
    else router.replace(`/outfit/${outfit.id}`);
  };

  return (
    <Screen
      title={existing ? 'Modifica outfit' : 'Nuovo outfit'}
      back
      footer={<Button label="Salva outfit" icon="check" disabled={selected.length === 0} onPress={() => save()} />}
    >
      <Input label="Nome" value={name} onChangeText={setName} placeholder="Cena fuori" />
      <OutfitStudio selected={selected} onChange={setSelected} />
      <Button kind="secondary" icon="shuffle" label="Completa per me" onPress={complete} style={{ marginTop: 24 }} />
    </Screen>
  );
}
