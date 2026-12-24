import { z } from 'zod';

import { MAX_SIDE, MIN_SIDE, measure } from './picture.ts';

/** Shapes exchanged with the app. `src/ai/client.ts` mirrors them: change both together. */

export const GARMENT_TYPES = [
  'tshirt', 'shirt', 'polo', 'blouse', 'top', 'sweater', 'hoodie', 'cardigan', 'blazer', 'jacket', 'coat',
  'trousers', 'jeans', 'shorts', 'skirt', 'dress', 'sneakers', 'shoes', 'boots', 'sandals',
  'bag', 'belt', 'scarf', 'hat', 'tie', 'sportswear', 'pajamas', 'underwear', 'socks', 'swimwear',
] as const;
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export const PATTERNS = ['solid', 'striped', 'checked', 'floral', 'graphic', 'other'] as const;
export const SLOT_KINDS = ['rail', 'shelf', 'drawer', 'box', 'shoes', 'hooks'] as const;

/** Never dressed on a person's photo. */
export const PRIVATE_TYPES = ['sportswear', 'pajamas', 'underwear', 'socks', 'swimwear'] as const;
const WEARABLE_TYPES = GARMENT_TYPES.filter(
  (type): type is Exclude<(typeof GARMENT_TYPES)[number], (typeof PRIVATE_TYPES)[number]> =>
    !(PRIVATE_TYPES as readonly string[]).includes(type),
);

export interface ImagePayload {
  mediaType: 'image/png' | 'image/jpeg';
  data: string;
}
/** An uploaded picture whose real type and size were checked. */
export interface Picture extends ImagePayload {
  width: number;
  height: number;
}

export const imageSchema = z.object({
  mediaType: z.enum(['image/png', 'image/jpeg']),
  data: z.base64().max(8_000_000),
}).transform((image, context): Picture => {
  const real = measure(image.data);
  const fits = real?.mediaType === image.mediaType
    && Math.min(real.width, real.height) >= MIN_SIDE && Math.max(real.width, real.height) <= MAX_SIDE;
  if (!fits) {
    context.addIssue({ code: 'custom', message: 'Not a picture of the declared type and an accepted size' });
    return z.NEVER;
  }
  return { ...image, width: real.width, height: real.height };
});

export const analyzeRequest = z.object({ image: imageSchema });
export const bodyStudioRequest = z.object({ image: imageSchema });
export const garmentStudioRequest = z.object({
  image: imageSchema,
  type: z.enum(GARMENT_TYPES),
  background: z.string().regex(/^#[0-9A-F]{6}$/i),
});
export const tryOnRequest = z.object({
  body: imageSchema,
  garments: z.array(z.object({ type: z.enum(WEARABLE_TYPES), image: imageSchema })).min(1).max(8),
});
export const stylistRequest = z.object({
  question: z.string().min(3).max(600),
  context: z.string().max(200),
  garments: z.array(z.object({
    id: z.string().max(64), name: z.string().max(80), type: z.enum(GARMENT_TYPES), color: z.string().max(9),
    pattern: z.enum(PATTERNS), warmth: z.number(), formality: z.number(), seasons: z.array(z.enum(SEASONS)),
  })).min(1).max(600),
});

export type StylistRequest = z.infer<typeof stylistRequest>;

/** What Claude fills in. Boxes are in pixels, which it locates far better than fractions. */
const pixelBox = {
  x1: z.number().describe('Left edge in pixels'),
  y1: z.number().describe('Top edge in pixels'),
  x2: z.number().describe('Right edge in pixels'),
  y2: z.number().describe('Bottom edge in pixels'),
};

export const garmentAnalysis = z.object({
  name: z.string().describe('Nome breve in italiano, tipo e colore, per esempio "Camicia azzurra a righe"'),
  type: z.enum(GARMENT_TYPES),
  color: z.string().describe('Dominant fabric colour as #RRGGBB'),
  secondaryColor: z.string().nullable().describe('Second colour as #RRGGBB, or null'),
  pattern: z.enum(PATTERNS),
  fabric: z.string().describe('Tessuto probabile in italiano, vuoto se non si capisce'),
  brand: z.string().describe('Brand only when a logo or label is readable, otherwise empty'),
  warmth: z.number().describe('Integer from 1 (very light) to 5 (deep winter)'),
  formality: z.number().describe('Integer from 1 (home, sport) to 5 (ceremony)'),
  seasons: z.array(z.enum(SEASONS)),
  waterproof: z.boolean(),
});

export const detectedGarments = z.object({
  garments: z.array(z.object({
    type: z.enum(GARMENT_TYPES),
    name: z.string().describe('Nome breve in italiano, tipo e colore, per esempio "Jeans blu scuro"'),
    ...pixelBox,
  })),
});

export const furnitureAnalysis = z.object({
  name: z.string().describe('Nome breve in italiano, per esempio "Armadio a due ante"'),
  widthCm: z.number().describe('Estimated real width of the area shown in the photo, in centimetres'),
  heightCm: z.number().describe('Estimated real height of the area shown in the photo, in centimetres'),
  slots: z.array(z.object({
    label: z.string().describe('Nome breve e univoco in italiano, per esempio "Cassetto 2" o "Ripiano alto"'),
    kind: z.enum(SLOT_KINDS),
    ...pixelBox,
  })),
});

export const stylistDraft = z.object({
  message: z.string().describe('Risposta diretta in italiano, al massimo tre frasi'),
  outfits: z.array(z.object({
    title: z.string().describe('Titolo breve in italiano'),
    garments: z.array(z.number()).describe('Numbers of the garments, first column of the wardrobe'),
    why: z.string().describe('Una frase in italiano sul perché funziona'),
  })),
});

/** What the app receives. Boxes are fractions 0..1 of the picture. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type GarmentAnalysis = z.infer<typeof garmentAnalysis>;
export interface DetectedGarment {
  type: (typeof GARMENT_TYPES)[number];
  name: string;
  box: Box;
}
export interface FurnitureAnalysis {
  name: string;
  widthCm: number;
  heightCm: number;
  slots: ({ label: string; kind: (typeof SLOT_KINDS)[number] } & Box)[];
}
export interface StylistAnswer {
  message: string;
  outfits: { title: string; garmentIds: string[]; why: string }[];
}
