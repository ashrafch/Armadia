import { z } from 'zod';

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
const PRIVATE_TYPES = ['sportswear', 'pajamas', 'underwear', 'socks', 'swimwear'] as const;
const WEARABLE_TYPES = GARMENT_TYPES.filter(
  (type): type is Exclude<(typeof GARMENT_TYPES)[number], (typeof PRIVATE_TYPES)[number]> =>
    !(PRIVATE_TYPES as readonly string[]).includes(type),
);

export const imageSchema = z.object({
  mediaType: z.enum(['image/png', 'image/jpeg']),
  data: z.base64().min(100).max(8_000_000),
});
export type ImagePayload = z.infer<typeof imageSchema>;

export const analyzeRequest = z.object({ image: imageSchema });
export const bodyStudioRequest = z.object({ image: imageSchema });
export const garmentStudioRequest = z.object({
  image: imageSchema,
  type: z.enum(GARMENT_TYPES),
  background: z.string().regex(/^#[0-9A-F]{6}$/i),
});
export const tryOnRequest = z.object({
  body: imageSchema,
  garments: z.array(z.object({ type: z.enum(WEARABLE_TYPES), name: z.string().max(80), image: imageSchema })).min(1).max(8),
});
export const stylistRequest = z.object({
  question: z.string().min(3).max(600),
  context: z.string().max(200),
  garments: z.array(z.object({
    id: z.string().max(64), name: z.string().max(80), type: z.enum(GARMENT_TYPES), color: z.string().max(9),
    pattern: z.enum(PATTERNS), warmth: z.number(), formality: z.number(), seasons: z.array(z.enum(SEASONS)),
  })).min(1).max(600),
});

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

export const furnitureAnalysis = z.object({
  name: z.string().describe('Nome breve in italiano, per esempio "Armadio a due ante"'),
  widthCm: z.number().describe('Estimated real width of the area shown in the photo, in centimetres'),
  heightCm: z.number().describe('Estimated real height of the area shown in the photo, in centimetres'),
  slots: z.array(z.object({
    label: z.string().describe('Nome breve e univoco in italiano, per esempio "Cassetto 2" o "Ripiano alto"'),
    kind: z.enum(SLOT_KINDS),
    x: z.number().describe('Left edge as a fraction of the image width, 0 to 1'),
    y: z.number().describe('Top edge as a fraction of the image height, 0 to 1'),
    w: z.number().describe('Width as a fraction of the image width'),
    h: z.number().describe('Height as a fraction of the image height'),
  })),
});

export const stylistAnswer = z.object({
  message: z.string().describe('Risposta diretta in italiano, al massimo tre frasi'),
  outfits: z.array(z.object({
    title: z.string(),
    garmentIds: z.array(z.string()),
    why: z.string().describe('Una frase in italiano sul perché funziona'),
  })),
});
export type GarmentAnalysis = z.infer<typeof garmentAnalysis>;
export type FurnitureAnalysis = z.infer<typeof furnitureAnalysis>;
export type StylistAnswer = z.infer<typeof stylistAnswer>;
