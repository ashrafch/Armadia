import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AiError, analyzeGarment, studioGarment, useAiReady } from '@/ai/client';
import { newId, useStore } from '@/data/store';
import { GARMENT_INFO } from '@/domain/catalog';
import type { Garment } from '@/domain/types';
import { GarmentForm, suggestedName } from '@/features/garment-form';
import { deleteImage } from '@/imaging/files';
import { processGarmentPhoto } from '@/imaging/process';
import { pickPhotos } from '@/ui/dialogs';
import { GarmentArt, glyphAspect } from '@/ui/garment-art';
import { Button, goBack, Notice, Screen, Type } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';

function blankGarment(): Garment {
  const info = GARMENT_INFO.tshirt;
  return {
    id: newId(), name: suggestedName('tshirt', '#FAFAFA'), type: 'tshirt', color: '#FAFAFA', secondaryColor: null, pattern: 'solid', fabric: '',
    brand: '', size: '', warmth: info.warmth, formality: info.formality, seasons: info.seasons, waterproof: false,
    favorite: false, status: 'available', price: null, notes: '', originalImage: null, image: null,
    imageAspect: glyphAspect('tshirt'), slotId: null, fit: null, createdAt: new Date().toISOString(),
  };
}

export default function NewGarmentScreen() {
  const { source } = useLocalSearchParams<{ source?: 'camera' | 'library' }>();
  const putGarment = useStore((state) => state.putGarment);
  const aiReady = useAiReady();
  const [queue, setQueue] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [draft, setDraft] = useState<Garment | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  const processNext = async (photos: string[]) => {
    const [uri, ...rest] = photos;
    setQueue(rest);
    setNotice(null);
    setDraft(null);
    setBusy('Tolgo lo sfondo e raddrizzo il capo');
    try {
      const result = await processGarmentPhoto(uri);
      const { clean, ...picture } = result;
      let garment: Garment = { ...blankGarment(), ...picture };
      garment.name = suggestedName(garment.type, garment.color);
      if (!clean) setNotice({ tone: 'info', text: 'Lo sfondo è troppo simile al capo o troppo pieno, quindi ho lasciato la foto com’è. Per un ritaglio pulito, rifalla su un piano a tinta unita.' });
      if (aiReady) {
        setBusy('Riconosco tipo, colore e tessuto');
        try {
          garment = { ...garment, ...(await analyzeGarment(picture.image)) };
        } catch (error) {
          setNotice({ tone: 'info', text: `${error instanceof AiError ? error.message : 'Riconoscimento non riuscito.'} Completa tu i dati qui sotto.` });
        }
      }
      setDraft(garment);
    } catch (error) {
      console.error('Garment photo failed', error);
      setNotice({ tone: 'error', text: 'Non riesco a elaborare questa foto. Scattane un’altra con il capo intero e ben visibile.' });
    } finally {
      setBusy(null);
    }
  };

  const choose = async (from: 'camera' | 'library') => {
    const photos = await pickPhotos(from, true);
    if (photos.length === 0) return;
    setTotal(photos.length);
    await processNext(photos);
  };

  const started = useRef(false);
  useEffect(() => {
    if (!source || started.current) return;
    started.current = true;
    void choose(source);
    // Runs once: the source only says which picker to open first.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  const studio = async () => {
    if (!draft?.originalImage) return;
    setBusy('Creo la foto da studio');
    setNotice(null);
    try {
      const uri = await studioGarment(draft, draft.originalImage);
      const { clean, image, imageAspect, originalImage: raw } = await processGarmentPhoto(uri);
      deleteImage(raw);
      if (!clean) throw new AiError('La foto da studio non è venuta pulita. Riprova.');
      if (draft.image !== draft.originalImage) deleteImage(draft.image);
      setDraft({ ...draft, image, imageAspect });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof AiError ? error.message : 'La foto da studio non è riuscita. Riprova.' });
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!draft) return;
    await putGarment({ ...draft, name: draft.name.trim() || suggestedName(draft.type, draft.color) });
    if (queue.length > 0) await processNext(queue);
    else goBack();
  };

  const position = total > 1 ? `Foto ${total - queue.length} di ${total}` : undefined;
  return (
    <Screen
      title="Nuovo capo"
      subtitle={position}
      back
      footer={draft && !busy ? <Button label={queue.length > 0 ? 'Salva e passa al prossimo' : 'Salva capo'} icon="check" onPress={() => save()} /> : undefined}
    >
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      {busy ? (
        <View style={{ alignItems: 'center', gap: space.l, paddingVertical: space.xxl * 2 }}>
          <ActivityIndicator size="large" color={colors.brass} />
          <Type variant="heading" style={{ textAlign: 'center' }}>{busy}</Type>
        </View>
      ) : draft ? (
        <>
          <View style={{ backgroundColor: colors.paper, borderRadius: radius.l, padding: space.xl, height: 320, marginBottom: space.l }}>
            <GarmentArt garment={draft} style={{ flex: 1 }} />
          </View>
          {draft.originalImage && aiReady ? <Button kind="secondary" icon="sparkle" label="Rendila una foto da studio" onPress={() => studio()} style={{ marginBottom: space.xl }} /> : null}
          <GarmentForm value={draft} onChange={setDraft} />
        </>
      ) : (
        <View style={{ gap: space.s }}>
          <Type color={colors.textSoft} style={{ marginBottom: space.l }}>
            Stendi il capo su un piano a tinta unita, di un colore diverso dal suo, e fotografalo dall’alto con luce naturale. Allaccia i bottoni e liscia le pieghe.
          </Type>
          <Button label="Scatta una foto" icon="camera" onPress={() => choose('camera')} />
          <Button kind="secondary" label="Scegli dalle foto, anche più di una" icon="photos" onPress={() => choose('library')} />
          <Button kind="quiet" label="Aggiungi senza foto" onPress={() => { setNotice(null); setDraft(blankGarment()); }} />
        </View>
      )}
    </Screen>
  );
}
