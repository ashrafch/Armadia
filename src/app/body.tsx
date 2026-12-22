import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AiError, studioBody, useAiReady } from '@/ai/client';
import { useStore } from '@/data/store';
import type { BodyModel } from '@/domain/types';
import { deleteImage } from '@/imaging/files';
import { processBodyPhoto } from '@/imaging/process';
import { confirm, pickPhotos } from '@/ui/dialogs';
import { DressedModel } from '@/ui/dressed-model';
import { Button, Notice, Screen, Type } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';

export default function BodyScreen() {
  const body = useStore((state) => state.settings.body);
  const setSetting = useStore((state) => state.setSetting);
  const aiReady = useAiReady();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const replaceBody = async (next: BodyModel | null) => {
    await setSetting('body', next);
    if (body && body.image !== next?.image) deleteImage(body.image);
    if (body && body.originalImage !== next?.originalImage) deleteImage(body.originalImage);
  };

  const choose = async (source: 'camera' | 'library') => {
    const [uri] = await pickPhotos(source);
    if (!uri) return;
    setBusy('Ritaglio la figura e trovo spalle, vita e fianchi');
    setNotice(null);
    try {
      const result = await processBodyPhoto(uri);
      await replaceBody(result.body);
      if (!result.clean) setNotice('Lo sfondo non si stacca bene. Per vestirti meglio, rifai la foto davanti a una parete libera.');
    } catch (error) {
      console.error('Body photo failed', error);
      setNotice('Non riesco a elaborare questa foto. Riprova con una foto a figura intera.');
    } finally {
      setBusy(null);
    }
  };

  const studio = async () => {
    if (!body) return;
    setBusy('Ti metto in posa e sistemo la luce');
    setNotice(null);
    try {
      const { body: next, clean } = await processBodyPhoto(await studioBody(body.originalImage));
      deleteImage(next.originalImage);
      if (!clean) {
        deleteImage(next.image);
        throw new AiError('La posa non è venuta pulita. Riprova.');
      }
      await replaceBody({ ...next, originalImage: body.originalImage });
    } catch (error) {
      setNotice(error instanceof AiError ? error.message : 'Non sono riuscito a sistemare la posa. Riprova.');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (await confirm('Elimina il tuo modello', 'Le tue foto vengono cancellate dal telefono. Gli outfit tornano sul manichino.', 'Elimina')) await replaceBody(null);
  };

  return (
    <Screen title="Il tuo modello" back>
      {notice ? <Notice>{notice}</Notice> : null}
      {busy ? (
        <View style={{ alignItems: 'center', gap: space.l, paddingVertical: space.xxl * 2 }}>
          <ActivityIndicator size="large" color={colors.brass} />
          <Type variant="heading" style={{ textAlign: 'center' }}>{busy}</Type>
        </View>
      ) : (
        <>
          <View style={{ alignItems: 'center', backgroundColor: colors.paper, borderRadius: radius.l, paddingVertical: space.l }}>
            <DressedModel body={body} garments={[]} height={420} />
          </View>
          <Type color={colors.textSoft} style={{ marginVertical: space.l }}>
            Mettiti davanti a una parete libera, in piedi e di fronte, con le braccia un po’ staccate dal corpo e vestiti aderenti. Inquadra dalla testa ai piedi. Armadia toglie lo sfondo, ti raddrizza e ti centra: le tue proporzioni restano le tue.
          </Type>
          <View style={{ gap: space.s }}>
            <Button label="Scatta una foto" icon="camera" onPress={() => choose('camera')} />
            <Button kind="secondary" label="Scegli dalle foto" icon="photos" onPress={() => choose('library')} />
            {body && aiReady ? <Button kind="secondary" label="Sistema posa e luce" icon="sparkle" onPress={() => studio()} /> : null}
            {body ? <Button kind="danger" label="Elimina il modello" icon="trash" onPress={() => remove()} /> : null}
          </View>
        </>
      )}
    </Screen>
  );
}
