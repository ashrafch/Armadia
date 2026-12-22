import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAiReady } from '@/ai/client';
import { Card, Pair } from '@/ui/card';
import { goBack, IconButton, Type } from '@/ui/kit';
import { colors, MAX_WIDTH, radius, space } from '@/ui/theme';

/** Everything the user can add, one tap away from any tab. */
export default function AddSheet() {
  const { bottom } = useSafeAreaInsets();
  const aiReady = useAiReady();
  const still = useReducedMotion();
  const open = (href: Href) => router.replace(href);
  return (
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Chiudi" onPress={goBack} />
      <Animated.View entering={still ? undefined : SlideInDown.duration(260)} style={[styles.sheet, { paddingBottom: bottom + space.l }]}>
        <View style={styles.head}>
          <Type variant="heading" style={{ flex: 1 }}>Cosa aggiungi?</Type>
          <IconButton icon="close" label="Chiudi" onPress={goBack} />
        </View>
        <Pair>
          <Card tone="brass" icon="camera" title="Fotografa un capo" detail="Lo ritaglio e lo raddrizzo" onPress={() => open('/garment/new?source=camera')} style={styles.tile} />
          <Card tone="brass" icon="photos" title="Dalle tue foto" detail="Anche più di una" onPress={() => open('/garment/new?source=library')} style={styles.tile} />
        </Pair>
        {aiReady ? <Card tone="dark" title="Tanti capi in una foto sola" detail="L’AI li trova e li separa" onPress={() => open('/garment/new?source=group')} /> : null}
        <Pair>
          <Card tone="petrol" icon="drawers" title="Un mobile" detail="Armadio o cassettiera" onPress={() => open('/furniture/new')} style={styles.tile} />
          <Card tone="plum" icon="outfit" title="Un outfit" detail="Componilo sul modello" onPress={() => open('/outfit/new')} style={styles.tile} />
        </Pair>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(41, 24, 44, 0.45)' },
  sheet: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', backgroundColor: colors.cotton, borderTopLeftRadius: radius.l + space.m, borderTopRightRadius: radius.l + space.m, padding: space.l, gap: space.m },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.s, marginBottom: space.xs },
  tile: { minHeight: 148 },
});
