import { GARMENT_INFO } from './catalog';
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
