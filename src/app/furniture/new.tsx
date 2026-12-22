import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, useWindowDimensions, View } from 'react-native';

import { AiError, analyzeFurniture, useAiReady } from '@/ai/client';
import { newId, useStore } from '@/data/store';
import { SLOT_LABELS } from '@/domain/catalog';
import { estimateCapacity, FURNITURE_TEMPLATES, type SlotDraft } from '@/domain/storage';
import { SLOT_KINDS, type Furniture, type Slot } from '@/domain/types';
import { SlotEditor } from '@/features/slot-editor';
import { storeFurniturePhoto } from '@/imaging/process';
import { pickPhotos } from '@/ui/dialogs';
import { Button, goBack, Input, Notice, Options, Row, Screen, Type } from '@/ui/kit';
import { colors, MAX_WIDTH, space } from '@/ui/theme';

type Draft = Omit<Furniture, 'widthCm' | 'heightCm'> & { widthCm: string; heightCm: string };

const centimetres = (text: string, fallback: number) => {
  const value = Number.parseFloat(text.replace(',', '.'));
  return Number.isFinite(value) && value >= 10 && value <= 1000 ? value : fallback;
};

export default function FurnitureEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { furniture, slots: savedSlots, putFurniture } = useStore();
  const existing = furniture.find((item) => item.id === id);
  const { width } = useWindowDimensions();
  const aiReady = useAiReady();

  const [draft, setDraft] = useState<Draft | null>(existing ? { ...existing, widthCm: String(existing.widthCm), heightCm: String(existing.heightCm) } : null);
  const [slots, setSlots] = useState<Slot[]>(existing ? savedSlots.filter((slot) => slot.furnitureId === existing.id) : []);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const adopt = (furnitureId: string, drafts: SlotDraft[]) =>
    drafts.map((item): Slot => ({ ...item, id: newId(), furnitureId, capacity: 0 }));

  const analyze = async (current: Draft) => {
    if (!current.image) return;
    setBusy(true);
    setError(null);
    try {
      const result = await analyzeFurniture(current.image);
      setDraft({ ...current, name: result.name, widthCm: String(result.widthCm), heightCm: String(result.heightCm) });
      setSlots(adopt(current.id, result.slots));
      if (result.slots.length === 0) setError('Non ho riconosciuto scomparti in questa foto. Parti da uno schema qui sotto.');
    } catch (reason) {
      setError(reason instanceof AiError ? reason.message : 'Non riesco ad analizzare la foto. Parti da uno schema qui sotto.');
    } finally {
      setBusy(false);
    }
  };

  const start = async (source: 'camera' | 'library') => {
    const [uri] = await pickPhotos(source);
    if (!uri) return;
    setBusy(true);
    try {
      const photo = await storeFurniturePhoto(uri);
      const next: Draft = draft
        ? { ...draft, ...photo }
        : { id: newId(), name: 'Armadio', room: '', widthCm: '100', heightCm: String(Math.round(100 / photo.imageAspect)), createdAt: new Date().toISOString(), ...photo };
      setDraft(next);
      if (aiReady && slots.length === 0) await analyze(next);
    } catch {
      setError('Non riesco ad aprire questa foto. Prova con un’altra.');
    } finally {
      setBusy(false);
    }
  };

  const applyTemplate = (templateId: string) => {
    const template = FURNITURE_TEMPLATES.find((item) => item.id === templateId);
    if (!template) return;
    const base: Draft = draft ?? {
      id: newId(), name: template.label, room: '', image: null, imageAspect: template.widthCm / template.heightCm,
      widthCm: '', heightCm: '', createdAt: new Date().toISOString(),
    };
    setDraft({ ...base, widthCm: String(template.widthCm), heightCm: String(template.heightCm) });
    setSlots(adopt(base.id, template.slots));
    setSelected(null);
  };

  if (busy) {
    return (
      <Screen title="Un attimo" back>
        <View style={{ alignItems: 'center', gap: space.l, paddingVertical: space.xxl * 2 }}>
          <ActivityIndicator size="large" color={colors.brass} />
          <Type variant="heading">{aiReady ? 'Cerco ripiani, aste e cassetti' : 'Preparo la foto'}</Type>
        </View>
      </Screen>
    );
  }

  if (!draft) {
    return (
      <Screen title="Nuovo mobile" back>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Type color={colors.textSoft} style={{ marginBottom: space.l }}>Apri ante e cassetti, mettiti di fronte e inquadra il mobile intero.</Type>
        <View style={{ gap: space.s, marginBottom: space.xl }}>
          <Button label="Scatta una foto" icon="camera" onPress={() => start('camera')} />
          <Button kind="secondary" label="Scegli dalle foto" icon="photos" onPress={() => start('library')} />
        </View>
        <Type variant="heading">Oppure parti da uno schema</Type>
        {FURNITURE_TEMPLATES.map((template) => (
          <Row key={template.id} title={template.label} detail={`${template.slots.length} scomparti`} onPress={() => applyTemplate(template.id)} />
        ))}
      </Screen>
    );
  }

  const current = slots.find((slot) => slot.id === selected);
  const update = (slot: Slot) => setSlots((all) => all.map((item) => (item.id === slot.id ? slot : item)));
  const addSlot = () => {
    const slot: Slot = { id: newId(), furnitureId: draft.id, label: `Ripiano ${slots.length + 1}`, kind: 'shelf', x: 0.2, y: 0.4, w: 0.6, h: 0.18, capacity: 0 };
    setSlots([...slots, slot]);
    setSelected(slot.id);
  };

  const widthCm = centimetres(draft.widthCm, 100);
  const heightCm = centimetres(draft.heightCm, 200);
  const save = async () => {
    // Without a photo the drawing takes the proportions of the real measurements.
    const imageAspect = draft.image ? draft.imageAspect : widthCm / heightCm;
    const item: Furniture = { ...draft, name: draft.name.trim() || 'Armadio', room: draft.room.trim(), widthCm, heightCm, imageAspect };
    await putFurniture(item, slots.map((slot) => ({
      ...slot, label: slot.label.trim() || SLOT_LABELS[slot.kind], capacity: estimateCapacity(slot.kind, slot.w * widthCm, slot.h * heightCm),
    })));
    if (existing) goBack();
    else router.replace(`/furniture/${item.id}`);
  };

  return (
    <Screen
      title={existing ? 'Modifica mobile' : 'Segna gli scomparti'}
      back
      footer={<Button label="Salva mobile" icon="check" disabled={slots.length === 0} onPress={() => save()} />}
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      <SlotEditor furniture={draft} slots={slots} selected={selected} onSelect={setSelected} onChange={update} height={440} maxWidth={Math.min(width, MAX_WIDTH) - space.l * 2} />
      <Type variant="small" style={{ marginVertical: space.m, textAlign: 'center' }}>
        {slots.length === 0 ? 'Aggiungi uno scomparto o parti da uno schema.' : current ? 'Trascina per spostarlo, tira gli angoli per ridimensionarlo.' : 'Tocca uno scomparto per modificarlo.'}
      </Type>

      {current ? (
        <>
          <Input label="Nome dello scomparto" value={current.label} onChangeText={(label) => update({ ...current, label })} />
          <Options label="Tipo" value={current.kind} options={SLOT_KINDS.map((kind) => ({ value: kind, label: SLOT_LABELS[kind] }))} onChange={(kind) => {
            const automatic = Object.values(SLOT_LABELS).some((label) => new RegExp(`^${label}( \\d+)?$`).test(current.label));
            update({ ...current, kind, label: automatic ? `${SLOT_LABELS[kind]} ${slots.indexOf(current) + 1}` : current.label });
          }} />
          <Button kind="danger" label="Elimina scomparto" icon="trash" onPress={() => { setSlots(slots.filter((slot) => slot.id !== current.id)); setSelected(null); }} />
        </>
      ) : null}
      <Button kind="secondary" label="Aggiungi scomparto" icon="plus" onPress={addSlot} style={{ marginBottom: space.l }} />
      {slots.length === 0 ? (
        <Options label="Schemi" value="" onChange={applyTemplate} options={FURNITURE_TEMPLATES.map((item) => ({ value: item.id, label: item.label }))} />
      ) : null}
      {draft.image && aiReady && slots.length === 0 ? <Button kind="quiet" icon="sparkle" label="Riconosci gli scomparti" onPress={() => analyze(draft)} /> : null}

      <Input label="Nome del mobile" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} />
      <Input label="Stanza" value={draft.room} onChangeText={(room) => setDraft({ ...draft, room })} placeholder="Camera da letto" />
      <View style={{ flexDirection: 'row', gap: space.m }}>
        <View style={{ flex: 1 }}><Input label="Larghezza in cm" value={draft.widthCm} keyboardType="number-pad" onChangeText={(value) => setDraft({ ...draft, widthCm: value })} /></View>
        <View style={{ flex: 1 }}><Input label="Altezza in cm" value={draft.heightCm} keyboardType="number-pad" onChangeText={(value) => setDraft({ ...draft, heightCm: value })} /></View>
      </View>
      <Type variant="small">Le misure servono a calcolare quanti capi ci stanno. Bastano a occhio.</Type>
      {existing ? <Button kind="quiet" icon="camera" label={draft.image ? 'Cambia foto' : 'Aggiungi una foto'} onPress={() => start('library')} /> : null}
    </Screen>
  );
}
