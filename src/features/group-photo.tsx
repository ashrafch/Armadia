import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { DetectedGarment } from '@/ai/client';
import { Icon } from '@/ui/icon';
import { Button, Type } from '@/ui/kit';
import { colors, radius, space } from '@/ui/theme';

/** Cuts one garment out of a group photo, with some air around it for the background removal. */
async function cropGarment(uri: string, box: DetectedGarment['box']): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  const full = await context.renderAsync();
  const air = 0.05;
  const left = Math.max(0, box.x - box.w * air);
  const top = Math.max(0, box.y - box.h * air);
  const right = Math.min(1, box.x + box.w * (1 + air));
  const bottom = Math.min(1, box.y + box.h * (1 + air));
  context.crop({
    originX: Math.floor(left * full.width), originY: Math.floor(top * full.height),
    width: Math.floor((right - left) * full.width), height: Math.floor((bottom - top) * full.height),
  });
  const cropped = await context.renderAsync();
  const saved = await cropped.saveAsync({ format: SaveFormat.PNG });
  full.release();
  cropped.release();
  context.release();
  return saved.uri;
}

interface Props {
  uri: string;
  aspect: number;
  found: DetectedGarment[];
  onConfirm: (photos: string[]) => Promise<void>;
}

/** Shows what was recognised in one photo; the user leaves out what they do not want. */
export function GroupPhoto({ uri, aspect, found, onConfirm }: Props) {
  const [skipped, setSkipped] = useState<number[]>([]);
  const chosen = found.filter((_, index) => !skipped.includes(index));
  const toggle = (index: number) => setSkipped(skipped.includes(index) ? skipped.filter((item) => item !== index) : [...skipped, index]);

  const confirm = async () => {
    const photos: string[] = [];
    // One at a time: full-size photos would fill the memory of the phone.
    for (const garment of chosen) photos.push(await cropGarment(uri, garment.box));
    await onConfirm(photos);
  };

  return (
    <>
      <Type color={colors.textSoft} style={{ marginBottom: space.l }}>Tocca i capi che non vuoi aggiungere. Gli altri li sistemo uno alla volta.</Type>
      <View style={[styles.photo, { aspectRatio: aspect }]}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="fill" />
        {found.map(({ name, box }, index) => {
          const on = !skipped.includes(index);
          return (
            <Pressable
              key={index} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={name} onPress={() => toggle(index)}
              style={[styles.box, { left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }, !on && styles.off]}
            >
              <View style={[styles.mark, !on && { backgroundColor: colors.paper }]}>{on ? <Icon name="check" size={14} color={colors.paper} /> : null}</View>
            </Pressable>
          );
        })}
      </View>
      <Button
        icon="check" disabled={chosen.length === 0} style={{ marginTop: space.l }} onPress={confirm}
        label={chosen.length === 1 ? 'Aggiungi 1 capo' : `Aggiungi ${chosen.length} capi`}
      />
    </>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', borderRadius: radius.l, overflow: 'hidden', backgroundColor: colors.mist },
  box: { position: 'absolute', borderWidth: 2, borderColor: colors.paper, borderRadius: radius.s, backgroundColor: 'rgba(60, 29, 65, 0.18)' },
  off: { borderStyle: 'dashed', backgroundColor: 'rgba(255, 255, 255, 0.55)' },
  mark: { position: 'absolute', top: 6, left: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.paper, backgroundColor: colors.plum, alignItems: 'center', justifyContent: 'center' },
});
