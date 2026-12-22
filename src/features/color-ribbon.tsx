import { StyleSheet, View } from 'react-native';

import { describeHarmony } from '@/domain/harmony';
import { colorName } from '@/domain/color';
import type { Garment } from '@/domain/types';
import { PressScale } from '@/ui/card';
import { colors, radius } from '@/ui/theme';

export interface Shade {
  name: string;
  hex: string;
  count: number;
}

/** Order along the ribbon: vivid colours by hue, then neutrals from light to dark. */
export function colorRank(hex: string): number {
  const [point] = describeHarmony([hex]).points;
  if (!point) return 0;
  if (!point.neutral) return point.hue;
  const light = [1, 3, 5].reduce((sum, at) => sum + Number.parseInt(hex.slice(at, at + 2), 16), 0);
  return 1000 - light;
}

/** Colours of the wardrobe by share, one entry per colour name. */
export function wardrobeShades(garments: Garment[]): Shade[] {
  const shades = new Map<string, Shade>();
  for (const garment of garments) {
    const name = colorName(garment.color);
    const shade = shades.get(name);
    if (shade) shade.count += 1;
    else shades.set(name, { name, hex: garment.color, count: 1 });
  }
  return [...shades.values()].sort((a, b) => colorRank(a.hex) - colorRank(b.hex));
}

interface Props {
  shades: Shade[];
  selected: string | null;
  onSelect: (name: string | null) => void;
}

/** The wardrobe as a strip of cloth: wide where a colour is common. Tapping a colour filters by it. */
export function ColorRibbon({ shades, selected, onSelect }: Props) {
  return (
    <View style={styles.ribbon}>
      {shades.map(({ name, hex, count }) => {
        const on = selected === name;
        return (
          <PressScale
            key={name}
            accessibilityLabel={`${name}, ${count === 1 ? '1 capo' : `${count} capi`}`}
            accessibilityState={{ selected: on }}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => onSelect(on ? null : name)}
            style={[styles.shade, { flexGrow: count, backgroundColor: hex, opacity: selected && !on ? 0.35 : 1 }, on && styles.on]}
          >
            {null}
          </PressScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  ribbon: { flexDirection: 'row', height: 44, borderRadius: radius.m, overflow: 'hidden', backgroundColor: colors.paper, gap: 2, padding: 4 },
  shade: { flexBasis: 0, minWidth: 14, borderRadius: radius.m - 4, borderWidth: 1, borderColor: 'rgba(41, 24, 44, 0.08)' },
  on: { borderWidth: 3, borderColor: colors.plum },
});
