import { GARMENT_INFO } from './catalog';
import { COLOR_SWATCHES } from './color';
import type { Garment, GarmentType } from './types';

/** Builds a garment with the defaults of its type. Used by tests only. */
export function garmentFixture(id: string, type: GarmentType, over: Partial<Garment> = {}): Garment {
  const info = GARMENT_INFO[type];
  return {
    id, type, name: info.label, color: '#141414', secondaryColor: null, pattern: 'solid', fabric: '', brand: '',
    size: '', warmth: info.warmth, formality: info.formality, seasons: info.seasons, waterproof: false,
    favorite: false, status: 'available', price: null, notes: '', originalImage: null, image: null, imageAspect: 1,
    slotId: null, fit: null, createdAt: '2026-01-01T10:00:00.000Z', ...over,
  };
}

const MIX: [GarmentType, number][] = [
  ['tshirt', 13], ['shirt', 7], ['polo', 2], ['blouse', 2], ['sweater', 6], ['hoodie', 4], ['cardigan', 2], ['blazer', 2],
  ['jacket', 3], ['coat', 2], ['trousers', 4], ['jeans', 4], ['shorts', 3], ['skirt', 2], ['dress', 2], ['sneakers', 3],
  ['shoes', 2], ['boots', 1], ['sandals', 1], ['scarf', 1], ['hat', 1],
];

/** A believable mix of garments: 67 for each unit of `scale`, always the same ones. */
export function wardrobeFixture(scale: number): Garment[] {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return MIX.flatMap(([type, count]) => Array.from({ length: Math.round(count * scale) }, (_, i) => {
    // Half of any wardrobe is black, grey, white, beige or brown.
    const color = COLOR_SWATCHES[Math.floor(random() * (random() < 0.5 ? 9 : COLOR_SWATCHES.length))].hex;
    return garmentFixture(`${type}-${i}`, type, { color, pattern: random() < 0.2 ? 'striped' : 'solid', waterproof: type === 'jacket' && i === 0 });
  }));
}
