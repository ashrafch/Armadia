import type { ReactNode } from 'react';
import { View } from 'react-native';

import { radius, space } from './theme';
import { stageTone } from './tone';

/** Backdrop for clothes, in the hue that sets their colours off. */
export function Stage({ shades, height, children }: { shades: string[]; height?: number; children: ReactNode }) {
  return (
    <View style={{ height, alignItems: 'center', justifyContent: 'center', backgroundColor: stageTone(shades).wash, borderRadius: radius.l, padding: space.l, overflow: 'hidden' }}>
      {children}
    </View>
  );
}
