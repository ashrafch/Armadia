import { Image } from 'expo-image';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { hexToLab, rgbToHex, hexToRgb } from '@/domain/color';
import type { Garment, GarmentType } from '@/domain/types';
import { imageUri } from '@/imaging/files';

interface Glyph {
  w: number;
  h: number;
  /** Silhouette. */
  d: string;
  /** Seams drawn on top. */
  seams?: string;
}

const tee: Glyph = { w: 100, h: 92, d: 'M34 4 6 18 0 42l20 6v44h60V48l20-6-6-24L66 4c-4 9-28 9-32 0z', seams: 'M20 48V30M80 48V30M32 6c6 14 30 14 36 0' };
const longSleeve: Glyph = { w: 100, h: 96, d: 'M36 3 14 13 0 80l15 4 9-38v50h52V46l9 38 15-4L86 13 64 3c-4 7-24 7-28 0z', seams: 'M24 46V32M76 46V32M24 90h52M34 5c6 11 26 11 32 0' };
const shirt: Glyph = { ...longSleeve, d: 'M36 3 14 13 0 80l15 4 9-38v50h52V46l9 38 15-4L86 13 64 3 50 13z', seams: 'M24 46V32M76 46V32M36 3l4 17 10-7 10 7 4-17M50 13v83M53 30h.1M53 48h.1M53 66h.1M53 84h.1' };
const coat: Glyph = { w: 100, h: 138, d: 'M36 3 15 13 1 82l15 4 7-34-3 86h60l-3-86 7 34 15-4L85 13 64 3 50 14z', seams: 'M23 52V34M77 52V34M36 3l-3 22 17 26 17-26-3-22M50 51v87M28 90h12M60 90h12M55 62h.1M55 78h.1' };
const jacket: Glyph = { w: 100, h: 98, d: 'M37 3 14 13 0 80l16 4 7-36v50h54V48l7 36 16-4L86 13 63 3 50 9z', seams: 'M23 48V32M77 48V32M37 3v10l13 4 13-4V3M50 17v81M23 90h54M30 62l9 12M70 62l-9 12' };
const hoodie: Glyph = { ...longSleeve, seams: 'M24 46V32M76 46V32M24 88h52M33 5c2 24 32 24 34 0M46 22v14M54 22v14M34 84l6-20h20l6 20' };
const trousers: Glyph = { w: 62, h: 130, d: 'M8 0h46l8 130H40L31 38 22 130H0z', seams: 'M7 9h48M31 9v29M16 9c0 10-4 13-10 14M46 9c0 10 4 13 10 14' };
const shorts: Glyph = { w: 84, h: 66, d: 'M14 0h56l14 62-32 4-10-34-10 34-32-4z', seams: 'M12 9h60M42 9v23M4 54l31 4M80 54l-31 4' };
const skirt: Glyph = { w: 88, h: 84, d: 'M24 0h40l24 78c-26 8-62 8-88 0z', seams: 'M22 8h44M34 8 24 81M54 8l10 73' };
const dress: Glyph = { w: 84, h: 150, d: 'M24 0h8c2 14 18 14 20 0h8l6 30-9 26 27 88c-24 8-60 8-84 0l27-88-9-26z', seams: 'M27 56c10 4 20 4 30 0M36 60l-9 88M48 60l9 88' };
const top: Glyph = { w: 70, h: 82, d: 'M15 0h7c2 20 24 20 26 0h7l3 24 9 8v50H3V32l9-8z', seams: 'M3 74h64' };
const sneaker: Glyph = { w: 116, h: 60, d: 'M4 8c10 6 18 4 24-4l32 22c10 6 24 8 40 10 10 2 14 8 14 20H4C0 40 0 20 4 8z', seams: 'M3 46h111M40 14l-8 8M49 20l-8 8M58 26l-8 8' };
const boot: Glyph = { w: 96, h: 104, d: 'M8 0h40v56c6 10 18 12 32 16 10 3 14 12 14 32H6c-4-20 6-60 2-104z', seams: 'M7 94h86M8 12h40M48 40H36' };
const sandal: Glyph = { w: 116, h: 46, d: 'M4 30c14 2 22-2 30-12L44 2l14 4-6 14c18 4 24-6 34-12l14 8c-4 8-8 12-8 14 12 0 20 4 22 14H4z', seams: 'M4 38h110' };
const bag: Glyph = { w: 90, h: 100, d: 'M8 42h16V28a21 21 0 0 1 42 0v14h16l8 58H0zM32 42h26V28a13 13 0 0 0-26 0z', seams: 'M6 58h78M45 58v10' };
const hat: Glyph = { w: 96, h: 72, d: 'M14 54C12 16 28 0 48 0s36 16 34 54h6v18H8V54z', seams: 'M14 54h68M32 58v12M48 58v12M64 58v12' };
const scarf: Glyph = { w: 60, h: 120, d: 'M6 6c16 12 32 12 48 0 6 10 6 20 0 28l-6 6 2 74H30l-4-70C14 42 2 32 6 6z', seams: 'M26 44c10-2 18-4 26-10M36 108v6M42 108v6' };
const belt: Glyph = { w: 140, h: 16, d: 'M0 2h112V0h20v16h-20v-2H0z', seams: 'M112 2v12M118 5h8v6h-8zM100 8h.1M90 8h.1M80 8h.1' };
const tie: Glyph = { w: 26, h: 120, d: 'M6 0h14l-3 14 9 86-13 20L0 100l9-86z', seams: 'M9 14h8M7 34l12 8M5 54l16 10M3 76l20 12' };
const socks: Glyph = { w: 60, h: 90, d: 'M14 0h28v46c2 8 18 12 18 28 0 12-10 16-20 16C24 90 8 66 14 48z', seams: 'M14 10h28' };
const briefs: Glyph = { w: 84, h: 56, d: 'M2 0h80l2 22C66 26 58 40 54 56H30C26 40 18 26 0 22z', seams: 'M2 9h80' };

const GLYPHS: Record<GarmentType, Glyph> = {
  tshirt: tee, polo: tee, sportswear: tee, blouse: shirt, shirt, top, sweater: longSleeve, hoodie,
  cardigan: shirt, blazer: jacket, jacket, coat, trousers, jeans: trousers, shorts, skirt, dress, sneakers: sneaker,
  shoes: sneaker, boots: boot, sandals: sandal, bag, belt, scarf, hat, tie, pajamas: shirt, underwear: briefs, socks,
  swimwear: briefs,
};

export const glyphAspect = (type: GarmentType): number => GLYPHS[type].w / GLYPHS[type].h;

/** Aspect ratio of whatever represents the garment, photo or drawing. */
export const artAspect = (garment: Pick<Garment, 'image' | 'imageAspect' | 'type'>): number =>
  garment.image ? garment.imageAspect : glyphAspect(garment.type);

function seamColor(hex: string): string {
  const shift = hexToLab(hex).l > 45 ? -38 : 52;
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(r + shift, g + shift, b + shift);
}

interface GlyphProps {
  type: GarmentType;
  color: string;
}

/** Drawing used until the garment has a photo. */
export function GarmentGlyph({ type, color }: GlyphProps) {
  const glyph = GLYPHS[type];
  const line = seamColor(color);
  return (
    <Svg width="100%" height="100%" viewBox={`-1.5 -1.5 ${glyph.w + 3} ${glyph.h + 3}`}>
      <Path d={glyph.d} fill={color} fillRule="evenodd" stroke={line} strokeWidth={1.2} strokeLinejoin="round" />
      {glyph.seams ? (
        <Path d={glyph.seams} fill="none" stroke={line} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      ) : null}
    </Svg>
  );
}

interface ArtProps {
  garment: Pick<Garment, 'image' | 'type' | 'color' | 'name'>;
  style?: StyleProp<ViewStyle>;
  /** `top` hangs the picture from its upper edge, `bottom` rests it on the floor. */
  align?: 'center' | 'top' | 'bottom';
}

export function GarmentArt({ garment, style, align = 'center' }: ArtProps) {
  return (
    <View style={style} accessible accessibilityRole="image" accessibilityLabel={garment.name}>
      {garment.image ? (
        <Image
          source={{ uri: imageUri(garment.image) }}
          style={{ width: '100%', height: '100%' }}
          contentFit="contain"
          contentPosition={align}
          transition={150}
        />
      ) : (
        <GarmentGlyph type={garment.type} color={garment.color} />
      )}
    </View>
  );
}
