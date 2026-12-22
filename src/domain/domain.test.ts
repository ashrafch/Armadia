import { describe, expect, it } from 'vitest';

import { GARMENT_INFO } from './catalog';
import { colorHarmony, colorName, isNeutral } from './color';
import { addDays, daysBetween, seasonOf, toDay } from './dates';
import { wardrobeInsights } from './insights';
import { OCCASIONS, suggestOutfits, warmthTarget, type OutfitRequest } from './outfits';
import { planTrip } from './packing';
import { estimateCapacity, FURNITURE_TEMPLATES, planStorage, usedCapacity, type PlanInput } from './storage';
import { garmentFixture as garment } from './testing';
import type { Furniture, Slot, SlotKind } from './types';

describe('dates', () => {
  it('works on local days across months and daylight saving', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(toDay(new Date(2026, 11, 3, 0, 5))).toBe('2026-12-03');
    expect(seasonOf('2026-12-22')).toBe('winter');
  });
});

describe('colour', () => {
  it('names colours in Italian', () => {
    expect(colorName('#FFFFFF')).toBe('Bianco');
    expect(colorName('#1B2540')).toBe('Blu navy');
    expect(colorName('#B51F2B')).toBe('Rosso');
  });
  it('knows neutrals and prefers them with accents', () => {
    expect(['#141414', '#F1E9D8', '#1C2740'].every(isNeutral)).toBe(true);
    expect(isNeutral('#C2242F')).toBe(false);
    expect(colorHarmony('#141414', '#C2242F')).toBeGreaterThan(colorHarmony('#2F8A4C', '#C2242F'));
  });
});

const wardrobe = [
  garment('white-shirt', 'shirt', { color: '#FAFAFA' }),
  garment('tee', 'tshirt', { color: '#141414' }),
  garment('red-tee', 'tshirt', { color: '#C2242F' }),
  garment('jeans', 'jeans', { color: '#4F6B8F' }),
  garment('trousers', 'trousers', { color: '#1C2740' }),
  garment('shorts', 'shorts', { color: '#D3BF9E' }),
  garment('sweater', 'sweater', { color: '#8C8F94' }),
  garment('blazer', 'blazer', { color: '#1C2740' }),
  garment('coat', 'coat', { color: '#B98B56' }),
  garment('raincoat', 'jacket', { color: '#6C7040', waterproof: true }),
  garment('sneakers', 'sneakers', { color: '#FAFAFA' }),
  garment('shoes', 'shoes', { color: '#6B4429' }),
  garment('pyjama', 'pajamas'),
];
const ask = (over: Partial<OutfitRequest> = {}) =>
  suggestOutfits({
    garments: wardrobe, wearLog: [], today: '2026-12-22', season: 'winter', temperature: 4, rain: false,
    occasion: OCCASIONS[0], ...over,
  });
const layers = (ids: string[]) =>
  ids.map((id) => GARMENT_INFO[wardrobe.find((item) => item.id === id)!.type].layer);

describe('suggestOutfits', () => {
  it('always dresses the whole body and never uses sleepwear', () => {
    const outfits = ask();
    expect(outfits.length).toBeGreaterThan(0);
    for (const { garmentIds } of outfits) {
      expect(layers(garmentIds)).toEqual(expect.arrayContaining(['base', 'bottom', 'feet']));
      expect(garmentIds).not.toContain('pyjama');
      expect(new Set(garmentIds).size).toBe(garmentIds.length);
    }
  });

  it('adds a coat in the cold and drops layers in the heat', () => {
    expect(layers(ask()[0].garmentIds)).toContain('outer');
    const summer = ask({ temperature: 32, season: 'summer' })[0].garmentIds;
    expect(layers(summer)).not.toContain('outer');
    expect(layers(summer)).not.toContain('mid');
    expect(warmthTarget(32)).toBeLessThan(warmthTarget(0));
  });

  it('dresses up for a ceremony', () => {
    const [best] = ask({ occasion: OCCASIONS[3], temperature: 16, season: 'spring' });
    expect(best.garmentIds).toEqual(expect.arrayContaining(['white-shirt', 'trousers', 'shoes']));
  });

  it('chooses the waterproof jacket in the rain', () => {
    expect(ask({ rain: true, temperature: 14, season: 'autumn' })[0].garmentIds).toContain('raincoat');
  });

  it('honours required garments and skips unavailable ones', () => {
    for (const { garmentIds } of ask({ include: ['red-tee'] })) expect(garmentIds).toContain('red-tee');
    const garments = wardrobe.map((item) => (item.id === 'jeans' ? { ...item, status: 'laundry' as const } : item));
    for (const { garmentIds } of ask({ garments })) expect(garmentIds).not.toContain('jeans');
  });

  it('returns nothing when an outfit cannot be completed', () => {
    expect(ask({ garments: [garment('only', 'tshirt')] })).toEqual([]);
  });
});

const closet: Furniture = {
  id: 'closet', name: 'Armadio', room: '', image: null, imageAspect: 0.5, widthCm: 100, heightCm: 220, createdAt: '',
};
const slot = (id: string, kind: SlotKind, y: number, h: number, capacity: number): Slot => ({
  id, kind, y, h, capacity, x: 0, w: 1, furnitureId: 'closet', label: id,
});
const slots = [
  slot('box', 'box', 0, 0.15, 12), slot('rail', 'rail', 0.15, 0.6, 20),
  slot('drawer-high', 'drawer', 0.76, 0.1, 10), slot('drawer-low', 'drawer', 0.88, 0.1, 10),
];
const plan = (over: Partial<PlanInput> = {}) =>
  planStorage({ garments: wardrobe, furniture: [closet], slots, season: 'winter', wearCounts: {}, keepPlaced: false, ...over });
const slotOf = (result: ReturnType<typeof plan>, id: string) =>
  result.groups.find((group) => group.garmentIds.includes(id))?.slotId;

describe('planStorage', () => {
  it('accounts for every garment exactly once and never overfills', () => {
    const result = plan();
    const all = [...result.groups.flatMap((g) => g.garmentIds), ...result.unplaced.map((u) => u.garmentId)];
    expect(all.sort()).toEqual(wardrobe.map((item) => item.id).sort());
    for (const group of result.groups) {
      const items = group.garmentIds.map((id) => wardrobe.find((item) => item.id === id)!);
      expect(usedCapacity(items)).toBeLessThanOrEqual(slots.find((s) => s.id === group.slotId)!.capacity);
      expect(group.instructions.length).toBeGreaterThan(0);
    }
  });

  it('hangs what must hang and stores off-season clothes away', () => {
    const result = plan();
    for (const id of ['coat', 'blazer', 'white-shirt']) expect(slotOf(result, id)).toBe('rail');
    expect(slotOf(result, 'shorts')).toBe('box');
  });

  it('gives the handier drawer to the garment worn most', () => {
    const garments = [garment('daily', 'tshirt'), garment('rare', 'pajamas')];
    const tight = [slot('high', 'drawer', 0.4, 0.1, 1.5), slot('low', 'drawer', 0.88, 0.1, 1.5)];
    expect(slotOf(plan({ garments, slots: tight, wearCounts: { daily: 9 } }), 'daily')).toBe('high');
  });

  it('keeps placed garments still when asked', () => {
    const garments = [garment('a', 'tshirt', { slotId: 'box' }), garment('b', 'tshirt')];
    expect(slotOf(plan({ garments, keepPlaced: true }), 'a')).toBe('box');
  });

  it('explains what does not fit', () => {
    const result = plan({ garments: [garment('dress', 'dress')], slots: [slots[2]] });
    expect(result.unplaced).toEqual([{ garmentId: 'dress', reason: 'Serve asta' }]);
    const full = plan({ garments: [garment('x', 'coat'), garment('y', 'coat')], slots: [slot('r', 'rail', 0, 1, 3)] });
    expect(full.unplaced[0].reason).toBe('Gli spazi adatti sono pieni');
  });

  it('plans a large wardrobe quickly', () => {
    const types = ['tshirt', 'shirt', 'sweater', 'jeans', 'coat', 'sneakers', 'socks', 'shorts'] as const;
    const garments = Array.from({ length: 400 }, (_, i) => garment(`g${i}`, types[i % types.length]));
    const many = Array.from({ length: 12 }, (_, i) =>
      slot(`s${i}`, (['drawer', 'shelf', 'rail', 'box', 'shoes', 'hooks'] as const)[i % 6], (i % 6) / 6, 0.16, 40));
    const wearCounts = Object.fromEntries(garments.map((item, i) => [item.id, i % 9]));
    const start = performance.now();
    plan({ garments, slots: many, wearCounts });
    expect(performance.now() - start).toBeLessThan(1500);
  });

  it('estimates believable capacities and valid templates', () => {
    expect(estimateCapacity('rail', 100, 120)).toBe(40);
    expect(estimateCapacity('drawer', 80, 20)).toBe(40);
    expect(estimateCapacity('shoes', 70, 30)).toBeGreaterThanOrEqual(3);
    for (const { slots: drafts } of FURNITURE_TEMPLATES) {
      for (const d of drafts) {
        expect(d.x + d.w).toBeLessThanOrEqual(1);
        expect(d.y + d.h).toBeLessThanOrEqual(1.0001);
      }
    }
  });
});

describe('planTrip', () => {
  it('packs an outfit per day reusing garments', () => {
    const trip = planTrip({
      garments: wardrobe, wearLog: [], startDay: '2026-12-26', days: 4, season: 'winter', temperature: 5, rain: true,
      occasion: OCCASIONS[0],
    });
    expect(trip.outfits).toHaveLength(4);
    expect(trip.garmentIds.length).toBeLessThan(trip.outfits.flat().length);
    expect(trip.essentials).toContain('Ombrello');
  });
});

describe('wardrobeInsights', () => {
  it('computes cost per wear and forgotten garments', () => {
    const garments = [garment('a', 'tshirt', { price: 30 }), garment('b', 'jeans', { price: 80 })];
    const log = ['2026-12-01', '2026-12-10', '2026-12-20'].map((date) => ({ id: date, date, garmentIds: ['a'], outfitId: null }));
    const insights = wardrobeInsights(garments, log, '2026-12-22');
    expect(insights.value).toBe(110);
    expect(insights.activeShare).toBe(0.5);
    expect(insights.bestValue[0].costPerWear).toBe(10);
    expect(insights.forgotten.map((item) => item.id)).toEqual(['b']);
  });
});
